"""Payment provider abstraction and implementations."""
import hashlib
import hmac
import uuid
from abc import ABC, abstractmethod

import httpx

from . import config


class ProviderUnavailable(RuntimeError):
    """Raised when an external payment provider cannot be reached."""


class PaymentProvider(ABC):
    name: str
    public_key: str | None = None

    @abstractmethod
    def create_order(self, amount_paise: int, receipt: str) -> str:
        """Create a provider order and return its provider_order_id."""

    @abstractmethod
    def verify_signature(
        self, provider_order_id: str, payment_id: str, signature: str
    ) -> bool:
        """Verify the provider callback/checkout signature."""


class MockProvider(PaymentProvider):
    name = "mock"

    def __init__(self, secret: str):
        if not secret:
            raise RuntimeError("MOCK_PAYMENT_SECRET must be set when using MockProvider")
        self._secret = secret.encode()

    def create_order(self, amount_paise: int, receipt: str) -> str:
        return f"mock_order_{uuid.uuid4()}"

    def sign(self, provider_order_id: str, payment_id: str) -> str:
        payload = f"{provider_order_id}|{payment_id}".encode()
        return hmac.new(self._secret, payload, hashlib.sha256).hexdigest()

    def verify_signature(
        self, provider_order_id: str, payment_id: str, signature: str
    ) -> bool:
        expected = self.sign(provider_order_id, payment_id)
        return hmac.compare_digest(expected, signature)


class RazorpayProvider(PaymentProvider):
    name = "razorpay"
    ORDERS_URL = "https://api.razorpay.com/v1/orders"

    def __init__(self, key_id: str = "", key_secret: str = ""):
        if not key_id or not key_secret:
            raise RuntimeError(
                "RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set when using RazorpayProvider"
            )
        self.key_id = key_id
        self.public_key = key_id
        self._key_secret = key_secret

    def create_order(self, amount_paise: int, receipt: str) -> str:
        try:
            resp = httpx.post(
                self.ORDERS_URL,
                auth=(self.key_id, self._key_secret),
                json={"amount": amount_paise, "currency": "INR", "receipt": receipt},
                timeout=5.0,
            )
        except httpx.HTTPError as exc:
            raise ProviderUnavailable("Razorpay is temporarily unavailable") from exc

        if resp.status_code >= 400:
            raise ProviderUnavailable(f"Razorpay order creation failed ({resp.status_code})")

        data = resp.json()
        order_id = data.get("id")
        if not order_id:
            raise ProviderUnavailable("Razorpay returned an invalid order response")
        return order_id

    def verify_signature(
        self, provider_order_id: str, payment_id: str, signature: str
    ) -> bool:
        payload = f"{provider_order_id}|{payment_id}".encode()
        expected = hmac.new(
            self._key_secret.encode(), payload, hashlib.sha256
        ).hexdigest()
        return hmac.compare_digest(expected, signature)


def get_provider() -> PaymentProvider:
    selected = config.PAYMENT_PROVIDER.lower()
    if selected == "mock":
        return MockProvider(config.MOCK_PAYMENT_SECRET)
    if selected == "razorpay":
        return RazorpayProvider(config.RAZORPAY_KEY_ID, config.RAZORPAY_KEY_SECRET)
    raise RuntimeError(f"Unsupported PAYMENT_PROVIDER: {selected}")
