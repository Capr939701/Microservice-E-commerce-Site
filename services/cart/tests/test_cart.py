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


def _load_cart(db_path: Path):
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    os.environ["JWT_SECRET"] = JWT_SECRET
    os.environ["INTERNAL_API_KEY"] = INTERNAL_KEY
    os.environ["PRODUCTS_URL"] = "http://products.test"

    for name in list(sys.modules):
        if name == "app" or name.startswith("app."):
            del sys.modules[name]
    service_str = str(SERVICE_DIR)
    if service_str in sys.path:
        sys.path.remove(service_str)
    sys.path.insert(0, service_str)

    database = importlib.import_module("app.database")
    main = importlib.import_module("app.main")
    return database, main


@pytest.fixture()
def cart_client(tmp_path: Path):
    database, main = _load_cart(tmp_path / "cart.db")
    with TestClient(main.app) as client:
        yield client
    database.engine.dispose()


def _user_headers(user_id: int = 1) -> dict[str, str]:
    token = jwt.encode({"sub": str(user_id), "role": "user"}, JWT_SECRET, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


def test_cart_crud_and_graceful_degradation(cart_client, monkeypatch):
    def fake_ok(method, url, timeout=None, headers=None, **kwargs):
        if method == "GET" and url == "http://products.test/products/1":
            return _resp(method, url, 200, {"id": 1, "name": "Mouse", "price": 799.0, "stock": 10})
        raise AssertionError(f"Unexpected call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_ok)
    headers = _user_headers(1)

    added = cart_client.post("/cart/items", json={"product_id": 1, "qty": 2}, headers=headers)
    assert added.status_code == 201
    assert added.json()["total"] == 1598.0

    # Products goes down: adding returns 503, viewing still works
    def fake_down(method, url, timeout=None, headers=None, **kwargs):
        raise httpx.ConnectError("Products down")

    monkeypatch.setattr(httpx, "request", fake_down)
    add_fail = cart_client.post("/cart/items", json={"product_id": 1, "qty": 1}, headers=headers)
    assert add_fail.status_code == 503

    view = cart_client.get("/cart", headers=headers)
    assert view.status_code == 200
    assert view.json()["item_count"] == 2

    # Internal clear works with X-Internal-Key
    assert cart_client.delete("/internal/cart/1").status_code == 403
    cleared = cart_client.delete("/internal/cart/1", headers={"X-Internal-Key": INTERNAL_KEY})
    assert cleared.status_code == 200
    assert cleared.json()["item_count"] == 0
