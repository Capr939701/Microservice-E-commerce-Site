"""Payment provider abstraction and implementations."""
import hashlib
import hmac
import uuid
from abc import ABC, abstractmethod

from . import config


class PaymentProvider(ABC):
    name: str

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

    def create_order(self, amount_paise: int, receipt: str) -> str:
        raise NotImplementedError("RazorpayProvider is not implemented yet")

    def verify_signature(
        self, provider_order_id: str, payment_id: str, signature: str
    ) -> bool:
        raise NotImplementedError("RazorpayProvider is not implemented yet")


def get_provider() -> PaymentProvider:
    selected = config.PAYMENT_PROVIDER.lower()
    if selected == "mock":
        return MockProvider(config.MOCK_PAYMENT_SECRET)
    if selected == "razorpay":
        return RazorpayProvider()
    raise RuntimeError(f"Unsupported PAYMENT_PROVIDER: {selected}")
