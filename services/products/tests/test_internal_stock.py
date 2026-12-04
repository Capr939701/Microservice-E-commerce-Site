import importlib
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

SERVICE_DIR = Path(__file__).resolve().parents[1]
INTERNAL_KEY = "test-internal-key"


def _load_products_modules(db_path: Path):
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    os.environ["JWT_SECRET"] = "test-jwt-secret-that-is-at-least-32-bytes"
    os.environ["INTERNAL_API_KEY"] = INTERNAL_KEY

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
def products_client(tmp_path: Path):
    database, main = _load_products_modules(tmp_path / "products.db")
    with TestClient(main.app) as client:
        yield client
    database.engine.dispose()


def test_internal_stock_requires_key(products_client):
    resp = products_client.post("/internal/stock/reserve", json={"items": [{"product_id": 1, "qty": 1}]})
    assert resp.status_code == 403

    bad = products_client.post(
        "/internal/stock/reserve",
        json={"items": [{"product_id": 1, "qty": 1}]},
        headers={"X-Internal-Key": "wrong"},
    )
    assert bad.status_code == 403


def test_internal_stock_reserve_is_all_or_nothing_and_release_restores(products_client):
    headers = {"X-Internal-Key": INTERNAL_KEY}
    p1_before = products_client.get("/products/1").json()["stock"]
    p2_before = products_client.get("/products/2").json()["stock"]

    # Request valid qty for product 1, excessive qty for product 2 -> entire batch must roll back
    conflict = products_client.post(
        "/internal/stock/reserve",
        json={"items": [{"product_id": 1, "qty": 2}, {"product_id": 2, "qty": p2_before + 5}]},
        headers=headers,
    )
    assert conflict.status_code == 409
    assert products_client.get("/products/1").json()["stock"] == p1_before
    assert products_client.get("/products/2").json()["stock"] == p2_before

    # Valid batch reserve then release
    ok = products_client.post(
        "/internal/stock/reserve",
        json={"items": [{"product_id": 1, "qty": 3}, {"product_id": 2, "qty": 2}]},
        headers=headers,
    )
    assert ok.status_code == 200
    assert products_client.get("/products/1").json()["stock"] == p1_before - 3
    assert products_client.get("/products/2").json()["stock"] == p2_before - 2

    rel = products_client.post(
        "/internal/stock/release",
        json={"items": [{"product_id": 1, "qty": 3}, {"product_id": 2, "qty": 2}]},
        headers=headers,
    )
    assert rel.status_code == 200
    assert products_client.get("/products/1").json()["stock"] == p1_before
    assert products_client.get("/products/2").json()["stock"] == p2_before
