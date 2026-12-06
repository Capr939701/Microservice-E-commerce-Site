import importlib
import json
import logging
import os
import sys
from pathlib import Path

import httpx
import jwt
from fastapi.testclient import TestClient

ORDER_DIR = Path(__file__).resolve().parents[1]
CART_DIR = ORDER_DIR.parent / "cart"
JWT_SECRET = "test-jwt-secret-that-is-at-least-32-bytes"
INTERNAL_KEY = "test-internal-key"


def _load_service(service_dir: Path, db_path: Path):
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    os.environ["JWT_SECRET"] = JWT_SECRET
    os.environ["INTERNAL_API_KEY"] = INTERNAL_KEY
    os.environ["CART_URL"] = "http://cart.test"
    os.environ["PRODUCTS_URL"] = "http://products.test"
    os.environ["CB_FAILURE_THRESHOLD"] = "5"
    os.environ["CB_RECOVERY_TIMEOUT"] = "15"

    for name in list(sys.modules):
        if name == "app" or name.startswith("app."):
            del sys.modules[name]
    service_str = str(service_dir)
    if service_str in sys.path:
        sys.path.remove(service_str)
    sys.path.insert(0, service_str)

    database = importlib.import_module("app.database")
    clients = importlib.import_module("app.clients")
    main = importlib.import_module("app.main")
    return database, clients, main


def _resp(method: str, url: str, status_code: int, payload: dict) -> httpx.Response:
    return httpx.Response(status_code, json=payload, request=httpx.Request(method, url))


def test_circuit_breaker_transitions_with_fake_clock(tmp_path: Path):
    database, clients, _main = _load_service(CART_DIR, tmp_path / "cb.db")
    try:
        now = [100.0]
        cb = clients.CircuitBreaker(failure_threshold=5, recovery_timeout=15.0, clock=lambda: now[0])

        assert cb.state == "closed"
        for _ in range(4):
            assert cb.allow_request() is True
            cb.record_failure()
            assert cb.state == "closed"

        # 5th consecutive failure opens the breaker
        assert cb.allow_request() is True
        cb.record_failure()
        assert cb.state == "open"
        assert cb.allow_request() is False

        # Before 15s it stays open
        now[0] += 14.9
        assert cb.state == "open"
        assert cb.allow_request() is False

        # At 15s it moves to half-open and allows exactly one trial call
        now[0] += 0.2
        assert cb.state == "half-open"
        assert cb.allow_request() is True
        assert cb.allow_request() is False  # second concurrent trial rejected

        # Failed trial re-opens
        cb.record_failure()
        assert cb.state == "open"
        assert cb.allow_request() is False

        # After another 15s, successful trial closes the breaker
        now[0] += 15.0
        assert cb.state == "half-open"
        assert cb.allow_request() is True
        cb.record_success()
        assert cb.state == "closed"
        assert cb.allow_request() is True
    finally:
        database.engine.dispose()


def test_open_breaker_short_circuits_and_404_does_not_trip(tmp_path: Path, monkeypatch):
    database, clients, main = _load_service(CART_DIR, tmp_path / "cart_cb.db")
    now = [0.0]
    clients.products_breaker = clients.CircuitBreaker(
        failure_threshold=5, recovery_timeout=15.0, clock=lambda: now[0]
    )

    network_calls = 0

    def fake_404(method, url, timeout=None, headers=None, **kwargs):
        nonlocal network_calls
        network_calls += 1
        return _resp(method, url, 404, {"detail": "Not found"})

    monkeypatch.setattr(httpx, "request", fake_404)
    with TestClient(main.app) as client:
        token = jwt.encode({"sub": "1", "role": "user"}, JWT_SECRET, algorithm="HS256")
        auth = {"Authorization": f"Bearer {token}"}

        # 6 x 404 responses must NOT trip the breaker
        for _ in range(6):
            r = client.post("/cart/items", json={"product_id": 999, "qty": 1}, headers=auth)
            assert r.status_code == 404
        assert clients.products_breaker.state == "closed"

        # Now simulate 5 consecutive connection failures
        network_calls = 0

        def fake_down(method, url, timeout=None, headers=None, **kwargs):
            nonlocal network_calls
            network_calls += 1
            raise httpx.ConnectError("down")

        monkeypatch.setattr(httpx, "request", fake_down)
        for _ in range(5):
            r = client.post("/cart/items", json={"product_id": 1, "qty": 1}, headers=auth)
            assert r.status_code == 503
            assert "Product catalogue is temporarily unavailable" in r.json()["detail"]

        assert network_calls == 10  # 5 calls * (1 initial + 1 retry)
        assert clients.products_breaker.state == "open"

        # /health stays 200 and reports dependency breaker state
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["dependencies"] == {"products": "open"}

        # Open breaker must fail immediately with 503 and ZERO network calls
        calls_before = network_calls
        short = client.post("/cart/items", json={"product_id": 1, "qty": 1}, headers=auth)
        assert short.status_code == 503
        assert "Product catalogue is temporarily unavailable" in short.json()["detail"]
        assert network_calls == calls_before

    database.engine.dispose()


def test_metrics_uses_route_templates_and_request_id_propagates_with_json_logs(
    tmp_path: Path, monkeypatch, caplog
):
    database, _clients, main = _load_service(ORDER_DIR, tmp_path / "order_obs.db")
    seen_headers = []

    def fake_request(method, url, timeout=None, headers=None, **kwargs):
        seen_headers.append((url, dict(headers or {})))
        if method == "GET" and url == "http://cart.test/cart":
            return _resp(method, url, 200, {"items": [], "item_count": 0, "total": 0.0})
        raise AssertionError(f"Unexpected call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    logger = logging.getLogger("ecommerce.order")
    records = []

    class CaptureHandler(logging.Handler):
        def emit(self, record):
            records.append(logger.handlers[0].format(record))

    cap = CaptureHandler()
    logger.addHandler(cap)

    try:
        with TestClient(main.app) as client:
            token = jwt.encode({"sub": "1", "role": "user"}, JWT_SECRET, algorithm="HS256")
            r_order = client.get(
                "/orders/42",
                headers={"Authorization": f"Bearer {token}", "X-Request-ID": "trace-xyz-42"},
            )
            assert r_order.status_code == 404
            assert r_order.headers["X-Request-ID"] == "trace-xyz-42"

            # Verify X-Request-ID propagates to Cart on POST /orders
            r_post = client.post(
                "/orders",
                headers={"Authorization": f"Bearer {token}", "X-Request-ID": "trace-post-99"},
            )
            assert r_post.status_code == 400
            assert seen_headers[0][1]["X-Request-ID"] == "trace-post-99"

            metrics_resp = client.get("/metrics")
            assert metrics_resp.status_code == 200
            text = metrics_resp.text
            assert "http_requests_total" in text
            assert "http_request_duration_seconds_bucket" in text
            assert "http_requests_in_progress" in text
            assert 'route="/orders/{order_id}"' in text
            assert "/orders/42" not in text  # route template used, not raw path

        parsed_logs = [json.loads(line) for line in records]
        assert any(entry.get("request_id") == "trace-xyz-42" for entry in parsed_logs)
        assert any(entry.get("request_id") == "trace-post-99" for entry in parsed_logs)
    finally:
        logger.removeHandler(cap)
        database.engine.dispose()
