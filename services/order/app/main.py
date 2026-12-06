from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import clients, models, schemas
from .database import Base, engine, get_db
from .observability import setup_observability
from .security import bearer_token, current_user_id, require_admin, require_internal_key


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Order Service", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
setup_observability(app, "order")


def to_out(order: models.Order) -> schemas.OrderOut:
    items = [
        schemas.OrderItemOut(
            product_id=i.product_id,
            name=i.name,
            unit_price=float(i.unit_price),
            qty=i.qty,
            line_total=round(float(i.unit_price) * i.qty, 2),
        )
        for i in order.items
    ]
    return schemas.OrderOut(
        id=order.id,
        user_id=order.user_id,
        total=float(order.total),
        status=order.status,
        created_at=order.created_at,
        updated_at=order.updated_at,
        items=items,
    )


@app.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {
        "service": "order",
        "status": "ok",
        "dependencies": {
            "cart": clients.cart_breaker.state,
            "products": clients.products_breaker.state,
        },
    }


@app.post("/orders", response_model=schemas.OrderOut, status_code=201)
def create_order(
    user_id: int = Depends(current_user_id),
    token: str = Depends(bearer_token),
    db: Session = Depends(get_db),
):
    try:
        cart = clients.get_cart(token)
    except clients.CartUnavailable:
        raise HTTPException(
            503, "Cart service is temporarily unavailable. Please try again shortly."
        )

    cart_items = cart.get("items") or []
    if not cart_items:
        raise HTTPException(400, "Cart is empty")

    # Re-fetch live price and stock from Products (cart prices are only a snapshot).
    fresh_items: list[dict] = []
    for item in cart_items:
        try:
            product = clients.get_product(item["product_id"])
        except clients.ProductNotFound:
            raise HTTPException(404, f"Product {item['product_id']} not found")
        except clients.ProductsUnavailable:
            raise HTTPException(
                503, "Product catalogue is temporarily unavailable. No order was placed."
            )
        if item["qty"] > product["stock"]:
            raise HTTPException(
                409,
                f"Insufficient stock for '{product['name']}': requested {item['qty']}, available {product['stock']}",
            )
        fresh_items.append(
            {
                "product_id": item["product_id"],
                "name": product["name"],
                "unit_price": float(product["price"]),
                "qty": item["qty"],
            }
        )

    reserve_payload = [{"product_id": i["product_id"], "qty": i["qty"]} for i in fresh_items]
    try:
        clients.reserve_stock(reserve_payload)
    except clients.InsufficientStock as exc:
        raise HTTPException(409, str(exc))
    except clients.ProductNotFound as exc:
        raise HTTPException(404, str(exc))
    except clients.ProductsUnavailable:
        raise HTTPException(
            503, "Product catalogue is temporarily unavailable. No order was placed."
        )

    total = round(sum(i["unit_price"] * i["qty"] for i in fresh_items), 2)
    order = models.Order(
        user_id=user_id,
        total=total,
        status=models.OrderStatus.PENDING.value,
        items=[
            models.OrderItem(
                product_id=i["product_id"],
                name=i["name"],
                unit_price=i["unit_price"],
                qty=i["qty"],
            )
            for i in fresh_items
        ],
    )
    try:
        db.add(order)
        db.commit()
        db.refresh(order)
    except Exception:
        db.rollback()
        try:
            clients.release_stock(reserve_payload)
        except Exception:
            pass
        raise
    return to_out(order)


@app.get("/orders", response_model=list[schemas.OrderOut])
def list_my_orders(
    user_id: int = Depends(current_user_id), db: Session = Depends(get_db)
):
    orders = db.scalars(
        select(models.Order)
        .where(models.Order.user_id == user_id)
        .order_by(models.Order.id.desc())
    ).all()
    return [to_out(o) for o in orders]


@app.get("/orders/{order_id}", response_model=schemas.OrderOut)
def get_my_order(
    order_id: int,
    user_id: int = Depends(current_user_id),
    db: Session = Depends(get_db),
):
    order = db.get(models.Order, order_id)
    if not order or order.user_id != user_id:
        raise HTTPException(404, "Order not found")
    return to_out(order)


@app.get(
    "/admin/orders",
    response_model=list[schemas.OrderOut],
    dependencies=[Depends(require_admin)],
)
def list_all_orders(db: Session = Depends(get_db)):
    orders = db.scalars(select(models.Order).order_by(models.Order.id.desc())).all()
    return [to_out(o) for o in orders]


@app.get(
    "/internal/orders/{order_id}",
    response_model=schemas.OrderOut,
    dependencies=[Depends(require_internal_key)],
)
def internal_get_order(order_id: int, db: Session = Depends(get_db)):
    order = db.get(models.Order, order_id)
    if not order:
        raise HTTPException(404, "Order not found")
    return to_out(order)


@app.post(
    "/internal/orders/{order_id}/confirm",
    response_model=schemas.OrderOut,
    dependencies=[Depends(require_internal_key)],
)
def confirm_order(order_id: int, db: Session = Depends(get_db)):
    order = db.scalar(
        select(models.Order).where(models.Order.id == order_id).with_for_update()
    )
    if not order:
        raise HTTPException(404, "Order not found")
    if order.status == models.OrderStatus.CONFIRMED.value:
        return to_out(order)
    if order.status != models.OrderStatus.PENDING.value:
        raise HTTPException(409, f"Cannot confirm order in status {order.status}")

    order.status = models.OrderStatus.CONFIRMED.value
    order.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(order)

    try:
        clients.clear_cart(order.user_id)
    except clients.CartUnavailable:
        pass
    return to_out(order)


@app.post(
    "/internal/orders/{order_id}/fail",
    response_model=schemas.OrderOut,
    dependencies=[Depends(require_internal_key)],
)
def fail_order(order_id: int, db: Session = Depends(get_db)):
    order = db.scalar(
        select(models.Order).where(models.Order.id == order_id).with_for_update()
    )
    if not order:
        raise HTTPException(404, "Order not found")
    if order.status == models.OrderStatus.FAILED.value:
        return to_out(order)
    if order.status != models.OrderStatus.PENDING.value:
        raise HTTPException(409, f"Cannot fail order in status {order.status}")

    release_payload = [
        {"product_id": item.product_id, "qty": item.qty} for item in order.items
    ]
    if release_payload:
        try:
            clients.release_stock(release_payload)
        except clients.ProductsUnavailable:
            db.rollback()
            raise HTTPException(
                503,
                "Product catalogue is temporarily unavailable; could not release reserved stock.",
            )

    order.status = models.OrderStatus.FAILED.value
    order.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(order)
    return to_out(order)
