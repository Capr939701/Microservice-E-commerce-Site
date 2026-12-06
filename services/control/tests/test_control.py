import importlib
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import jwt
import pytest
from fastapi.testclient import TestClient

SERVICE_DIR = Path(__file__).resolve().parents[1]
JWT_SECRET = "test-jwt-secret-that-is-at-least-32-bytes"


class FakeContainer:
    def __init__(self, service: str, status: str = "running", health: str = "healthy"):
        self.labels = {
            "com.docker.compose.service": service,
            "com.docker.compose.project": "ecommerce-microservices",
        }
        self.status = status
        self.attrs = {
            "State": {
                "StartedAt": "2026-12-04T17:00:00.000000000Z",
                "Health": {"Status": health},
            }
        }
        self.actions = []

    def stop(self, timeout=5):
        self.actions.append("stop")
        self.status = "exited"
        self.attrs["State"]["Health"]["Status"] = "none"

    def start(self):
        self.actions.append("start")
        self.status = "running"
        self.attrs["State"]["Health"]["Status"] = "healthy"

    def restart(self, timeout=5):
        self.actions.append("restart")
        self.status = "running"

    def reload(self):
        pass


class FakeDockerClient:
    def __init__(self, containers):
        self._containers = containers
        self.containers = SimpleNamespace(
            list=self._list,
            get=self._get,
        )

    def _list(self, all=True, filters=None):
        label = (filters or {}).get("label", "")
        if "=" in label:
            k, v = label.split("=", 1)
            return [c for c in self._containers if c.labels.get(k) == v]
        return [c for c in self._containers if label in c.labels]

    def _get(self, _name):
        raise KeyError("not in container")


def _load_control():
    os.environ["JWT_SECRET"] = JWT_SECRET
    os.environ["COMPOSE_PROJECT"] = "ecommerce-microservices"

    for name in list(sys.modules):
        if name == "app" or name.startswith("app."):
            del sys.modules[name]
    service_str = str(SERVICE_DIR)
    if service_str in sys.path:
        sys.path.remove(service_str)
    sys.path.insert(0, service_str)

    docker_ctl = importlib.import_module("app.docker_ctl")
    main = importlib.import_module("app.main")
    return docker_ctl, main


def _token(role: str, email: str = "user@shop.com") -> str:
    return jwt.encode({"sub": "1", "email": email, "role": role}, JWT_SECRET, algorithm="HS256")


@pytest.fixture()
def control_env():
    docker_ctl, main = _load_control()
    docker_ctl._action_log.clear()
    containers = [
        FakeContainer("auth"),
        FakeContainer("products"),
        FakeContainer("cart"),
        FakeContainer("order"),
        FakeContainer("payment"),
        FakeContainer("postgres"),
        FakeContainer("gateway"),
        FakeContainer("control"),
        FakeContainer("frontend"),
    ]
    fake_client = FakeDockerClient(containers)
    main.app.dependency_overrides[docker_ctl.get_docker_client] = lambda: fake_client
    with TestClient(main.app) as client:
        yield client, containers
    main.app.dependency_overrides.clear()


def test_user_token_rejected_on_all_control_endpoints(control_env):
    client, _containers = control_env
    user_headers = {"Authorization": f"Bearer {_token('user')}"}

    assert client.get("/control/services").status_code == 401
    assert client.get("/control/services", headers=user_headers).status_code == 403
    assert client.post("/control/services/products/stop", headers=user_headers).status_code == 403
    assert client.get("/control/log", headers=user_headers).status_code == 403


def test_whitelist_enforced_for_admin(control_env):
    client, containers = control_env
    admin_headers = {"Authorization": f"Bearer {_token('admin', 'admin@shop.com')}"}

    for forbidden in ("postgres", "gateway", "control", "frontend", "pgadmin"):
        for action in ("stop", "start", "restart"):
            resp = client.post(f"/control/services/{forbidden}/{action}", headers=admin_headers)
            assert resp.status_code == 403

    postgres_container = next(c for c in containers if c.labels["com.docker.compose.service"] == "postgres")
    assert postgres_container.actions == []


def test_admin_can_list_control_and_view_action_log(control_env):
    client, containers = control_env
    admin_headers = {"Authorization": f"Bearer {_token('admin', 'admin@shop.com')}"}

    listed = client.get("/control/services", headers=admin_headers)
    assert listed.status_code == 200
    names = [s["name"] for s in listed.json()]
    assert names == ["auth", "products", "cart", "order", "payment"]

    stop_resp = client.post("/control/services/products/stop", headers=admin_headers)
    assert stop_resp.status_code == 200
    assert stop_resp.json()["state"] == "exited"

    start_resp = client.post("/control/services/products/start", headers=admin_headers)
    assert start_resp.status_code == 200
    assert start_resp.json()["state"] == "running"

    log_resp = client.get("/control/log", headers=admin_headers)
    assert log_resp.status_code == 200
    entries = log_resp.json()
    assert len(entries) == 2
    assert entries[0]["who"] == "admin@shop.com"
    assert entries[0]["what"] == "start products"
    assert entries[1]["what"] == "stop products"
