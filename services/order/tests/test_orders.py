import importlib
import os
import sys
from pathlib import Path

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient

SERVICE_DIR = Path(__file__).resolve().parents[1]
JWT_SECRET = "test-jwt-secret-that-is-at-least-32-bytes"
INTERNAL_KEY = "test-internal-key"


def _resp(method: str, url: str, status_code: int, payload: dict) -> httpx.Response:
    return httpx.Response(status_code, json=payload, request=httpx.Request(method, url))


def _load_order_modules(db_path: Path):
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    os.environ["JWT_SECRET"] = JWT_SECRET
    os.environ["INTERNAL_API_KEY"] = INTERNAL_KEY
    os.environ["CART_URL"] = "http://cart.test"
    os.environ["PRODUCTS_URL"] = "http://products.test"
    os.environ["CART_RETRIES"] = "1"
    os.environ["PRODUCTS_RETRIES"] = "1"

    for name in list(sys.modules):
        if name == "app" or name.startswith("app."):
            del sys.modules[name]
    service_str = str(SERVICE_DIR)
    if service_str in sys.path:
        sys.path.remove(service_str)
    sys.path.insert(0, service_str)

    database = importlib.import_module("app.database")
    models = importlib.import_module("app.models")
    clients = importlib.import_module("app.clients")
    main = importlib.import_module("app.main")
    return database, models, clients, main


def _make_token(user_id: int, role: str = "user") -> str:
    return jwt.encode({"sub": str(user_id), "role": role}, JWT_SECRET, algorithm="HS256")


@pytest.fixture()
def order_env(tmp_path: Path):
    db_path = tmp_path / "orders.db"
    database, models, clients, main = _load_order_modules(db_path)
    with TestClient(main.app) as client:
        yield client, database, models, clients, main
    database.engine.dispose()


def test_create_order_happy_path_uses_live_price_and_confirm_is_idempotent(order_env, monkeypatch):
    client, database, models, _clients, _main = order_env
    calls = []

    def fake_request(method, url, timeout=None, **kwargs):
        calls.append((method, url, kwargs))
        if method == "GET" and url == "http://cart.test/cart":
            assert kwargs["headers"]["Authorization"] == f"Bearer {_make_token(1)}"
            return _resp(
                method,
                url,
                200,
                {
                    "items": [
                        {"product_id": 1, "name": "Mouse", "unit_price": 500.0, "qty": 2, "line_total": 1000.0}
                    ],
                    "item_count": 2,
                    "total": 1000.0,
                },
            )
        if method == "GET" and url == "http://products.test/products/1":
            return _resp(method, url, 200, {"id": 1, "name": "Mouse", "price": 799.0, "stock": 10})
        if method == "POST" and url == "http://products.test/internal/stock/reserve":
            assert kwargs["headers"]["X-Internal-Key"] == INTERNAL_KEY
            assert kwargs["json"] == {"items": [{"product_id": 1, "qty": 2}]}
            return _resp(method, url, 200, {"reserved": [{"product_id": 1, "qty": 2, "stock": 8}]})
        if method == "DELETE" and url == "http://cart.test/internal/cart/1":
            assert kwargs["headers"]["X-Internal-Key"] == INTERNAL_KEY
            return _resp(method, url, 200, {"items": [], "item_count": 0, "total": 0.0})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)

    user1_headers = {"Authorization": f"Bearer {_make_token(1)}"}
    user2_headers = {"Authorization": f"Bearer {_make_token(2)}"}
    admin_headers = {"Authorization": f"Bearer {_make_token(99, role='admin')}"}

    resp = client.post("/orders", headers=user1_headers)
    assert resp.status_code == 201
    assert "X-Served-By" in resp.headers
    data = resp.json()
    assert data["status"] == "PENDING"
    assert data["user_id"] == 1
    assert data["total"] == 1598.0  # re-fetched live price 799 * 2, not stale cart 500 * 2
    assert data["items"][0]["unit_price"] == 799.0

    order_id = data["id"]

    # Own orders & isolation
    assert len(client.get("/orders", headers=user1_headers).json()) == 1
    assert client.get(f"/orders/{order_id}", headers=user1_headers).status_code == 200
    assert client.get(f"/orders/{order_id}", headers=user2_headers).status_code == 404

    # Admin access
    assert client.get("/admin/orders", headers=user1_headers).status_code == 403
    assert len(client.get("/admin/orders", headers=admin_headers).json()) == 1

    # Internal get + confirm auth + idempotency
    assert client.get(f"/internal/orders/{order_id}").status_code == 403
    ig = client.get(f"/internal/orders/{order_id}", headers={"X-Internal-Key": INTERNAL_KEY})
    assert ig.status_code == 200
    assert ig.json()["total"] == 1598.0

    assert client.post(f"/internal/orders/{order_id}/confirm").status_code == 403
    c1 = client.post(f"/internal/orders/{order_id}/confirm", headers={"X-Internal-Key": INTERNAL_KEY})
    assert c1.status_code == 200
    assert c1.json()["status"] == "CONFIRMED"

    c2 = client.post(f"/internal/orders/{order_id}/confirm", headers={"X-Internal-Key": INTERNAL_KEY})
    assert c2.status_code == 200
    assert c2.json()["status"] == "CONFIRMED"
    assert sum(1 for m, u, _ in calls if m == "DELETE" and u == "http://cart.test/internal/cart/1") == 1


def test_create_order_empty_cart_returns_400(order_env, monkeypatch):
    client, database, models, _clients, _main = order_env

    def fake_request(method, url, timeout=None, **kwargs):
        if method == "GET" and url == "http://cart.test/cart":
            return _resp(method, url, 200, {"items": [], "item_count": 0, "total": 0.0})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    resp = client.post("/orders", headers={"Authorization": f"Bearer {_make_token(1)}"})
    assert resp.status_code == 400
    with database.SessionLocal() as db:
        assert db.query(models.Order).count() == 0


def test_create_order_insufficient_stock_returns_409(order_env, monkeypatch):
    client, database, models, _clients, _main = order_env

    def fake_request(method, url, timeout=None, **kwargs):
        if method == "GET" and url == "http://cart.test/cart":
            return _resp(
                method,
                url,
                200,
                {
                    "items": [{"product_id": 1, "name": "Mouse", "unit_price": 799.0, "qty": 5, "line_total": 3995.0}],
                    "item_count": 5,
                    "total": 3995.0,
                },
            )
        if method == "GET" and url == "http://products.test/products/1":
            return _resp(method, url, 200, {"id": 1, "name": "Mouse", "price": 799.0, "stock": 2})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    resp = client.post("/orders", headers={"Authorization": f"Bearer {_make_token(1)}"})
    assert resp.status_code == 409
    with database.SessionLocal() as db:
        assert db.query(models.Order).count() == 0


def test_create_order_products_down_retries_once_and_returns_503(order_env, monkeypatch):
    client, database, models, _clients, _main = order_env
    product_attempts = 0

    def fake_request(method, url, timeout=None, **kwargs):
        nonlocal product_attempts
        if method == "GET" and url == "http://cart.test/cart":
            return _resp(
                method,
                url,
                200,
                {
                    "items": [{"product_id": 1, "name": "Mouse", "unit_price": 799.0, "qty": 1, "line_total": 799.0}],
                    "item_count": 1,
                    "total": 799.0,
                },
            )
        if method == "GET" and url == "http://products.test/products/1":
            product_attempts += 1
            raise httpx.ConnectError("Products unreachable")
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    resp = client.post("/orders", headers={"Authorization": f"Bearer {_make_token(1)}"})
    assert resp.status_code == 503
    assert product_attempts == 2  # initial attempt + 1 retry
    with database.SessionLocal() as db:
        assert db.query(models.Order).count() == 0


def test_fail_order_is_idempotent_and_does_not_double_release_stock(order_env, monkeypatch):
    client, _database, _models, _clients, _main = order_env
    release_calls = 0

    def fake_request(method, url, timeout=None, **kwargs):
        nonlocal release_calls
        if method == "GET" and url == "http://cart.test/cart":
            return _resp(
                method,
                url,
                200,
                {
                    "items": [{"product_id": 1, "name": "Mouse", "unit_price": 799.0, "qty": 2, "line_total": 1598.0}],
                    "item_count": 2,
                    "total": 1598.0,
                },
            )
        if method == "GET" and url == "http://products.test/products/1":
            return _resp(method, url, 200, {"id": 1, "name": "Mouse", "price": 799.0, "stock": 10})
        if method == "POST" and url == "http://products.test/internal/stock/reserve":
            return _resp(method, url, 200, {"reserved": [{"product_id": 1, "qty": 2, "stock": 8}]})
        if method == "POST" and url == "http://products.test/internal/stock/release":
            release_calls += 1
            return _resp(method, url, 200, {"released": [{"product_id": 1, "qty": 2, "stock": 10}]})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    created = client.post("/orders", headers={"Authorization": f"Bearer {_make_token(1)}"}).json()
    order_id = created["id"]

    f1 = client.post(f"/internal/orders/{order_id}/fail", headers={"X-Internal-Key": INTERNAL_KEY})
    assert f1.status_code == 200
    assert f1.json()["status"] == "FAILED"

    f2 = client.post(f"/internal/orders/{order_id}/fail", headers={"X-Internal-Key": INTERNAL_KEY})
    assert f2.status_code == 200
    assert f2.json()["status"] == "FAILED"
    assert release_calls == 1


def test_create_order_cart_down_returns_503(order_env, monkeypatch):
    client, database, models, _clients, _main = order_env
    cart_attempts = 0

    def fake_request(method, url, timeout=None, **kwargs):
        nonlocal cart_attempts
        if method == "GET" and url == "http://cart.test/cart":
            cart_attempts += 1
            raise httpx.TimeoutException("Cart timed out")
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    resp = client.post("/orders", headers={"Authorization": f"Bearer {_make_token(1)}"})
    assert resp.status_code == 503
    assert cart_attempts == 2
    with database.SessionLocal() as db:
        assert db.query(models.Order).count() == 0


def test_create_order_compensates_stock_if_order_save_fails(order_env, monkeypatch):
    client, _database, _models, clients, _main = order_env
    released = []

    def fake_request(method, url, timeout=None, **kwargs):
        if method == "GET" and url == "http://cart.test/cart":
            return _resp(
                method,
                url,
                200,
                {
                    "items": [{"product_id": 1, "name": "Mouse", "unit_price": 799.0, "qty": 2, "line_total": 1598.0}],
                    "item_count": 2,
                    "total": 1598.0,
                },
            )
        if method == "GET" and url == "http://products.test/products/1":
            return _resp(method, url, 200, {"id": 1, "name": "Mouse", "price": 799.0, "stock": 10})
        if method == "POST" and url == "http://products.test/internal/stock/reserve":
            return _resp(method, url, 200, {"reserved": [{"product_id": 1, "qty": 2, "stock": 8}]})
        if method == "POST" and url == "http://products.test/internal/stock/release":
            released.append(kwargs["json"])
            return _resp(method, url, 200, {"released": [{"product_id": 1, "qty": 2, "stock": 10}]})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)

    from sqlalchemy.orm import Session

    def failing_commit(self):
        raise RuntimeError("Simulated DB commit failure")

    monkeypatch.setattr(Session, "commit", failing_commit)

    with pytest.raises(RuntimeError, match="Simulated DB commit failure"):
        client.post("/orders", headers={"Authorization": f"Bearer {_make_token(1)}"})
    assert released == [{"items": [{"product_id": 1, "qty": 2}]}]

