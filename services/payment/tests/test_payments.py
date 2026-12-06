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
MOCK_SECRET = "test-mock-payment-secret-32-bytes"


def _resp(method: str, url: str, status_code: int, payload: dict) -> httpx.Response:
    return httpx.Response(status_code, json=payload, request=httpx.Request(method, url))


def _load_payment_modules(db_path: Path):
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    os.environ["JWT_SECRET"] = JWT_SECRET
    os.environ["INTERNAL_API_KEY"] = INTERNAL_KEY
    os.environ["PAYMENT_PROVIDER"] = "mock"
    os.environ["MOCK_PAYMENT_SECRET"] = MOCK_SECRET
    os.environ["ORDER_URL"] = "http://order.test"
    os.environ["ORDER_RETRIES"] = "1"

    for name in list(sys.modules):
        if name == "app" or name.startswith("app."):
            del sys.modules[name]
    service_str = str(SERVICE_DIR)
    if service_str in sys.path:
        sys.path.remove(service_str)
    sys.path.insert(0, service_str)

    config = importlib.import_module("app.config")
    database = importlib.import_module("app.database")
    models = importlib.import_module("app.models")
    providers = importlib.import_module("app.providers")
    main = importlib.import_module("app.main")
    return config, database, models, providers, main


def _make_token(user_id: int, role: str = "user") -> str:
    return jwt.encode({"sub": str(user_id), "role": role}, JWT_SECRET, algorithm="HS256")


@pytest.fixture()
def payment_env(tmp_path: Path):
    config, database, models, providers, main = _load_payment_modules(tmp_path / "payments.db")
    with TestClient(main.app) as client:
        yield client, config, database, models, providers
    database.engine.dispose()


def test_valid_signature_and_double_verify_idempotency(payment_env, monkeypatch):
    client, _config, _database, _models, _providers = payment_env
    confirm_calls = 0

    def fake_request(method, url, timeout=None, headers=None, **kwargs):
        nonlocal confirm_calls
        assert headers["X-Internal-Key"] == INTERNAL_KEY
        if method == "GET" and url == "http://order.test/internal/orders/10":
            return _resp(method, url, 200, {"id": 10, "user_id": 1, "total": 1598.0, "status": "PENDING"})
        if method == "POST" and url == "http://order.test/internal/orders/10/confirm":
            confirm_calls += 1
            return _resp(method, url, 200, {"id": 10, "user_id": 1, "total": 1598.0, "status": "CONFIRMED"})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    user1 = {"Authorization": f"Bearer {_make_token(1)}"}

    # Create payment (and confirm idempotency on second create)
    p1 = client.post("/payments/create", json={"order_id": 10}, headers=user1)
    assert p1.status_code == 200
    body = p1.json()
    assert body["provider"] == "mock"
    assert body["amount"] == 159800
    assert body["provider_order_id"].startswith("mock_order_")

    p2 = client.post("/payments/create", json={"order_id": 10}, headers=user1)
    assert p2.status_code == 200
    assert p2.json()["payment_id"] == body["payment_id"]
    assert p2.json()["provider_order_id"] == body["provider_order_id"]

    # Simulate success (secret is never returned)
    sim = client.post(
        "/payments/mock/simulate",
        json={"payment_id": body["payment_id"], "outcome": "success"},
        headers=user1,
    )
    assert sim.status_code == 200
    sim_data = sim.json()
    assert MOCK_SECRET not in sim.text

    # Verify twice -> second call must not hit Order confirm again
    v1 = client.post(
        "/payments/verify",
        json={
            "provider_order_id": sim_data["provider_order_id"],
            "provider_payment_id": sim_data["provider_payment_id"],
            "signature": sim_data["signature"],
        },
        headers=user1,
    )
    assert v1.status_code == 200
    assert v1.json()["status"] == "PAID"

    v2 = client.post(
        "/payments/verify",
        json={
            "provider_order_id": sim_data["provider_order_id"],
            "provider_payment_id": sim_data["provider_payment_id"],
            "signature": sim_data["signature"],
        },
        headers=user1,
    )
    assert v2.status_code == 200
    assert v2.json()["status"] == "PAID"
    assert confirm_calls == 1


def test_invalid_signature_and_tampered_order_id_fail_order(payment_env, monkeypatch):
    client, _config, _database, _models, providers = payment_env
    fail_calls = 0

    def fake_request(method, url, timeout=None, headers=None, **kwargs):
        nonlocal fail_calls
        if method == "GET" and url == "http://order.test/internal/orders/11":
            return _resp(method, url, 200, {"id": 11, "user_id": 1, "total": 500.0, "status": "PENDING"})
        if method == "POST" and url == "http://order.test/internal/orders/11/fail":
            fail_calls += 1
            return _resp(method, url, 200, {"id": 11, "user_id": 1, "total": 500.0, "status": "FAILED"})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    user1 = {"Authorization": f"Bearer {_make_token(1)}"}
    created = client.post("/payments/create", json={"order_id": 11}, headers=user1).json()

    # Unknown / tampered provider_order_id returns 404
    bad_order = client.post(
        "/payments/verify",
        json={
            "provider_order_id": "mock_order_tampered",
            "provider_payment_id": "mock_pay_123",
            "signature": "anything",
        },
        headers=user1,
    )
    assert bad_order.status_code == 404

    # Signature signed for a different order id fails HMAC verification -> marks FAILED & fails order
    forged_sig = providers.MockProvider(MOCK_SECRET).sign("mock_order_other", "mock_pay_123")
    v_fail = client.post(
        "/payments/verify",
        json={
            "provider_order_id": created["provider_order_id"],
            "provider_payment_id": "mock_pay_123",
            "signature": forged_sig,
        },
        headers=user1,
    )
    assert v_fail.status_code == 200
    assert v_fail.json()["status"] == "FAILED"
    assert fail_calls == 1

    # Simulate failure outcome on a separate check / double verify stays idempotent
    v_fail_again = client.post(
        "/payments/verify",
        json={
            "provider_order_id": created["provider_order_id"],
            "provider_payment_id": "mock_pay_123",
            "signature": forged_sig,
        },
        headers=user1,
    )
    assert v_fail_again.status_code == 200
    assert v_fail_again.json()["status"] == "FAILED"
    assert fail_calls == 1


def test_simulate_failure_marks_failed(payment_env, monkeypatch):
    client, _config, _database, _models, _providers = payment_env
    fail_calls = 0

    def fake_request(method, url, timeout=None, headers=None, **kwargs):
        nonlocal fail_calls
        if method == "GET" and url == "http://order.test/internal/orders/12":
            return _resp(method, url, 200, {"id": 12, "user_id": 1, "total": 200.0, "status": "PENDING"})
        if method == "POST" and url == "http://order.test/internal/orders/12/fail":
            fail_calls += 1
            return _resp(method, url, 200, {"id": 12, "user_id": 1, "total": 200.0, "status": "FAILED"})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    user1 = {"Authorization": f"Bearer {_make_token(1)}"}
    created = client.post("/payments/create", json={"order_id": 12}, headers=user1).json()
    sim = client.post(
        "/payments/mock/simulate",
        json={"payment_id": created["payment_id"], "outcome": "failure"},
        headers=user1,
    ).json()

    v = client.post(
        "/payments/verify",
        json={
            "provider_order_id": sim["provider_order_id"],
            "provider_payment_id": sim["provider_payment_id"],
            "signature": sim["signature"],
        },
        headers=user1,
    )
    assert v.status_code == 200
    assert v.json()["status"] == "FAILED"
    assert fail_calls == 1


def test_another_users_payment_and_order_not_pending(payment_env, monkeypatch):
    client, _config, _database, _models, _providers = payment_env

    def fake_request(method, url, timeout=None, headers=None, **kwargs):
        if method == "GET" and url == "http://order.test/internal/orders/20":
            return _resp(method, url, 200, {"id": 20, "user_id": 1, "total": 100.0, "status": "PENDING"})
        if method == "GET" and url == "http://order.test/internal/orders/21":
            return _resp(method, url, 200, {"id": 21, "user_id": 1, "total": 100.0, "status": "CONFIRMED"})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    user1 = {"Authorization": f"Bearer {_make_token(1)}"}
    user2 = {"Authorization": f"Bearer {_make_token(2)}"}

    # User 2 cannot create payment for User 1's order
    assert client.post("/payments/create", json={"order_id": 20}, headers=user2).status_code == 404

    # Non-PENDING order -> 409
    assert client.post("/payments/create", json={"order_id": 21}, headers=user1).status_code == 409

    created = client.post("/payments/create", json={"order_id": 20}, headers=user1).json()
    # User 2 cannot simulate or verify User 1's payment
    assert (
        client.post(
            "/payments/mock/simulate",
            json={"payment_id": created["payment_id"], "outcome": "success"},
            headers=user2,
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/payments/verify",
            json={
                "provider_order_id": created["provider_order_id"],
                "provider_payment_id": "mock_pay_x",
                "signature": "sig",
            },
            headers=user2,
        ).status_code
        == 404
    )


def test_simulate_disabled_and_razorpay_provider_flow(payment_env, monkeypatch):
    import hashlib
    import hmac

    client, config, _database, _models, providers = payment_env
    monkeypatch.setattr(config, "PAYMENT_PROVIDER", "razorpay")
    monkeypatch.setattr(config, "RAZORPAY_KEY_ID", "rzp_test_unit_key")
    monkeypatch.setattr(config, "RAZORPAY_KEY_SECRET", "unit_razorpay_secret_value")

    user1 = {"Authorization": f"Bearer {_make_token(1)}"}
    resp = client.post(
        "/payments/mock/simulate",
        json={"payment_id": 1, "outcome": "success"},
        headers=user1,
    )
    assert resp.status_code == 404

    with pytest.raises(RuntimeError):
        providers.RazorpayProvider("", "")

    def fake_post(url, auth=None, json=None, timeout=None):
        assert url == "https://api.razorpay.com/v1/orders"
        assert auth == ("rzp_test_unit_key", "unit_razorpay_secret_value")
        assert json == {"amount": 79900, "currency": "INR", "receipt": "order_40"}
        return _resp("POST", url, 200, {"id": "order_rzp_unit_123"})

    def fake_request(method, url, timeout=None, headers=None, **kwargs):
        if method == "GET" and url == "http://order.test/internal/orders/40":
            return _resp(method, url, 200, {"id": 40, "user_id": 1, "total": 799.0, "status": "PENDING"})
        if method == "POST" and url == "http://order.test/internal/orders/40/confirm":
            return _resp(method, url, 200, {"id": 40, "user_id": 1, "total": 799.0, "status": "CONFIRMED"})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "post", fake_post)
    monkeypatch.setattr(httpx, "request", fake_request)

    created = client.post("/payments/create", json={"order_id": 40}, headers=user1)
    assert created.status_code == 200
    body = created.json()
    assert body["provider"] == "razorpay"
    assert body["provider_order_id"] == "order_rzp_unit_123"
    assert body["public_key"] == "rzp_test_unit_key"
    assert "unit_razorpay_secret_value" not in created.text

    good_sig = hmac.new(
        b"unit_razorpay_secret_value",
        b"order_rzp_unit_123|pay_rzp_unit_999",
        hashlib.sha256,
    ).hexdigest()
    verified = client.post(
        "/payments/verify",
        json={
            "provider_order_id": "order_rzp_unit_123",
            "provider_payment_id": "pay_rzp_unit_999",
            "signature": good_sig,
        },
        headers=user1,
    )
    assert verified.status_code == 200
    assert verified.json()["status"] == "PAID"

    # Bad signature returns False from verify_signature
    rp = providers.get_provider()
    assert rp.verify_signature("order_rzp_unit_123", "pay_rzp_unit_999", "tampered") is False


def test_order_down_during_verify_returns_503_and_keeps_payment_created(payment_env, monkeypatch):
    client, _config, database, models, _providers = payment_env
    order_down = True
    confirm_attempts = 0

    def fake_request(method, url, timeout=None, headers=None, **kwargs):
        nonlocal confirm_attempts
        if method == "GET" and url == "http://order.test/internal/orders/30":
            return _resp(method, url, 200, {"id": 30, "user_id": 1, "total": 300.0, "status": "PENDING"})
        if method == "POST" and url == "http://order.test/internal/orders/30/confirm":
            confirm_attempts += 1
            if order_down:
                raise httpx.ConnectError("Order service down")
            return _resp(method, url, 200, {"id": 30, "user_id": 1, "total": 300.0, "status": "CONFIRMED"})
        raise AssertionError(f"Unexpected HTTP call: {method} {url}")

    monkeypatch.setattr(httpx, "request", fake_request)
    user1 = {"Authorization": f"Bearer {_make_token(1)}"}
    created = client.post("/payments/create", json={"order_id": 30}, headers=user1).json()
    sim = client.post(
        "/payments/mock/simulate",
        json={"payment_id": created["payment_id"], "outcome": "success"},
        headers=user1,
    ).json()

    # First verify while Order is down -> retries once (2 attempts), returns 503, leaves status CREATED
    v1 = client.post(
        "/payments/verify",
        json={
            "provider_order_id": sim["provider_order_id"],
            "provider_payment_id": sim["provider_payment_id"],
            "signature": sim["signature"],
        },
        headers=user1,
    )
    assert v1.status_code == 503
    assert confirm_attempts == 2
    with database.SessionLocal() as db:
        row = db.get(models.Payment, created["payment_id"])
        assert row.status == "CREATED"

    # Once Order recovers, retrying verify succeeds and marks PAID
    order_down = False
    v2 = client.post(
        "/payments/verify",
        json={
            "provider_order_id": sim["provider_order_id"],
            "provider_payment_id": sim["provider_payment_id"],
            "signature": sim["signature"],
        },
        headers=user1,
    )
    assert v2.status_code == 200
    assert v2.json()["status"] == "PAID"
