import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import clients, config, models, schemas
from .database import Base, engine, get_db
from .observability import setup_observability
from .providers import MockProvider, ProviderUnavailable, get_provider
from .security import current_user_id


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Payment Service", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
setup_observability(app, "payment")


def _to_verify_out(payment: models.Payment) -> schemas.VerifyPaymentOut:
    return schemas.VerifyPaymentOut(
        payment_id=payment.id,
        order_id=payment.order_id,
        status=payment.status,
        provider=payment.provider,
        provider_order_id=payment.provider_order_id,
        provider_payment_id=payment.provider_payment_id,
    )


@app.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {
        "service": "payment",
        "status": "ok",
        "dependencies": {"order": clients.order_breaker.state},
    }


@app.post("/payments/create", response_model=schemas.CreatePaymentOut)
def create_payment(
    body: schemas.CreatePaymentIn,
    user_id: int = Depends(current_user_id),
    db: Session = Depends(get_db),
):
    try:
        order = clients.get_order(body.order_id)
    except clients.OrderNotFound:
        raise HTTPException(404, "Order not found")
    except clients.OrderUnavailable:
        raise HTTPException(503, "Order service is temporarily unavailable. Please try again shortly.")

    if order["user_id"] != user_id:
        raise HTTPException(404, "Order not found")
    if order["status"] != "PENDING":
        raise HTTPException(409, f"Order is {order['status']}, cannot create payment")

    existing = db.scalar(
        select(models.Payment).where(
            models.Payment.order_id == body.order_id,
            models.Payment.status == models.PaymentStatus.CREATED.value,
        )
    )
    if existing:
        return schemas.CreatePaymentOut(
            payment_id=existing.id,
            provider_order_id=existing.provider_order_id,
            amount=existing.amount_paise,
            provider=existing.provider,
            public_key=config.RAZORPAY_KEY_ID or None if existing.provider == "razorpay" else None,
        )

    provider = get_provider()
    amount_paise = int(round(float(order["total"]) * 100))
    try:
        provider_order_id = provider.create_order(amount_paise, receipt=f"order_{body.order_id}")
    except ProviderUnavailable:
        raise HTTPException(503, "Payments are temporarily unavailable. Please try again shortly.")

    payment = models.Payment(
        order_id=body.order_id,
        user_id=user_id,
        amount_paise=amount_paise,
        provider=provider.name,
        provider_order_id=provider_order_id,
        status=models.PaymentStatus.CREATED.value,
    )
    db.add(payment)
    db.commit()
    db.refresh(payment)

    return schemas.CreatePaymentOut(
        payment_id=payment.id,
        provider_order_id=payment.provider_order_id,
        amount=payment.amount_paise,
        provider=payment.provider,
        public_key=provider.public_key,
    )


@app.post("/payments/mock/simulate", response_model=schemas.MockSimulateOut)
def simulate_mock_payment(
    body: schemas.MockSimulateIn,
    user_id: int = Depends(current_user_id),
    db: Session = Depends(get_db),
):
    if config.PAYMENT_PROVIDER.lower() != "mock":
        raise HTTPException(404, "Not found")
    provider = get_provider()
    if not isinstance(provider, MockProvider):
        raise HTTPException(404, "Not found")

    payment = db.get(models.Payment, body.payment_id)
    if not payment or payment.user_id != user_id:
        raise HTTPException(404, "Payment not found")

    provider_payment_id = f"mock_pay_{uuid.uuid4().hex[:16]}"
    if body.outcome == "success":
        signature = provider.sign(payment.provider_order_id, provider_payment_id)
    else:
        signature = f"invalid_signature_{uuid.uuid4().hex[:16]}"

    return schemas.MockSimulateOut(
        payment_id=payment.id,
        provider_order_id=payment.provider_order_id,
        provider_payment_id=provider_payment_id,
        signature=signature,
    )


@app.post("/payments/verify", response_model=schemas.VerifyPaymentOut)
def verify_payment(
    body: schemas.VerifyPaymentIn,
    user_id: int = Depends(current_user_id),
    db: Session = Depends(get_db),
):
    payment = db.scalar(
        select(models.Payment)
        .where(models.Payment.provider_order_id == body.provider_order_id)
        .with_for_update()
    )
    if not payment or payment.user_id != user_id:
        raise HTTPException(404, "Payment not found")

    if payment.status in (
        models.PaymentStatus.PAID.value,
        models.PaymentStatus.FAILED.value,
    ):
        return _to_verify_out(payment)

    provider = get_provider()
    valid = provider.verify_signature(
        body.provider_order_id, body.provider_payment_id, body.signature
    )

    try:
        if valid:
            clients.confirm_order(payment.order_id)
            next_status = models.PaymentStatus.PAID.value
        else:
            clients.fail_order(payment.order_id)
            next_status = models.PaymentStatus.FAILED.value
    except clients.OrderUnavailable:
        db.rollback()
        raise HTTPException(
            503,
            "Order service is temporarily unavailable. Payment verification can be retried.",
        )
    except clients.OrderConflict as exc:
        db.rollback()
        raise HTTPException(409, str(exc))
    except clients.OrderNotFound:
        db.rollback()
        raise HTTPException(404, "Order not found")

    payment.status = next_status
    payment.provider_payment_id = body.provider_payment_id
    payment.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(payment)
    return _to_verify_out(payment)
