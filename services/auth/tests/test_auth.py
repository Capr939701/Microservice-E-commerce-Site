import importlib
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

SERVICE_DIR = Path(__file__).resolve().parents[1]
JWT_SECRET = "test-jwt-secret-that-is-at-least-32-bytes"


def _load_auth(db_path: Path):
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    os.environ["JWT_SECRET"] = JWT_SECRET
    os.environ["ADMIN_EMAIL"] = "admin@shop.com"
    os.environ["ADMIN_PASSWORD"] = "Admin@12345"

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
def auth_client(tmp_path: Path):
    database, main = _load_auth(tmp_path / "auth.db")
    with TestClient(main.app) as client:
        yield client
    database.engine.dispose()


def test_register_login_me_and_seeded_admin(auth_client):
    health = auth_client.get("/health")
    assert health.status_code == 200
    assert health.json()["service"] == "auth"

    reg = auth_client.post(
        "/auth/register",
        json={"email": "user@shop.com", "password": "Password@123"},
    )
    assert reg.status_code == 201
    assert reg.json()["role"] == "user"

    dup = auth_client.post(
        "/auth/register",
        json={"email": "user@shop.com", "password": "Password@123"},
    )
    assert dup.status_code == 409

    login = auth_client.post(
        "/auth/login",
        json={"email": "user@shop.com", "password": "Password@123"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    me = auth_client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "user@shop.com"

    admin_login = auth_client.post(
        "/auth/login",
        json={"email": "admin@shop.com", "password": "Admin@12345"},
    )
    assert admin_login.status_code == 200
    assert admin_login.json()["role"] == "admin"
