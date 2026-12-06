from typing import Literal

from pydantic import BaseModel, Field


class CreatePaymentIn(BaseModel):
    order_id: int = Field(gt=0)


class CreatePaymentOut(BaseModel):
    payment_id: int
    provider_order_id: str
    amount: int
    provider: str
    public_key: str | None = None


class MockSimulateIn(BaseModel):
    payment_id: int = Field(gt=0)
    outcome: Literal["success", "failure"]


class MockSimulateOut(BaseModel):
    payment_id: int
    provider_order_id: str
    provider_payment_id: str
    signature: str


class VerifyPaymentIn(BaseModel):
    provider_order_id: str = Field(min_length=1)
    provider_payment_id: str = Field(min_length=1)
    signature: str = Field(min_length=1)


class VerifyPaymentOut(BaseModel):
    payment_id: int
    order_id: int
    status: str
    provider: str
    provider_order_id: str
    provider_payment_id: str | None
