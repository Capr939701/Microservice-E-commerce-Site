import socket
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import clients, models, schemas
from .database import Base, engine, get_db
from .security import current_user_id, require_internal_key


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Cart Service", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def served_by(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Served-By"] = socket.gethostname()
    return response


def get_or_create_cart(db: Session, user_id: int) -> models.Cart:
    cart = db.scalar(select(models.Cart).where(models.Cart.user_id == user_id))
    if not cart:
        cart = models.Cart(user_id=user_id)
        db.add(cart)
        db.commit()
        db.refresh(cart)
    return cart


def to_out(cart: models.Cart) -> schemas.CartOut:
    items = [
        schemas.ItemOut(
            product_id=i.product_id, name=i.name, unit_price=float(i.unit_price),
            qty=i.qty, line_total=round(float(i.unit_price) * i.qty, 2),
        )
        for i in cart.items
    ]
    return schemas.CartOut(
        items=items, item_count=sum(i.qty for i in items),
        total=round(sum(i.line_total for i in items), 2),
    )


def fetch_product(product_id: int) -> dict:
    """Ask Products about an item, translating failures into clean HTTP errors."""
    try:
        return clients.get_product(product_id)
    except clients.ProductNotFound:
        raise HTTPException(404, "Product not found")
    except clients.ProductsUnavailable:
        raise HTTPException(503, "Product catalogue is temporarily unavailable. Your cart is safe; try again shortly.")


def ensure_stock(product: dict, wanted: int):
    if wanted > product["stock"]:
        raise HTTPException(409, f"Only {product['stock']} of '{product['name']}' in stock")


@app.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {"service": "cart", "status": "ok"}


# Viewing needs no call to Products (prices are snapshotted), so it works during a Products outage.
@app.get("/cart", response_model=schemas.CartOut)
def view_cart(user_id: int = Depends(current_user_id), db: Session = Depends(get_db)):
    return to_out(get_or_create_cart(db, user_id))


@app.post("/cart/items", response_model=schemas.CartOut, status_code=201)
def add_item(body: schemas.AddItemIn, user_id: int = Depends(current_user_id), db: Session = Depends(get_db)):
    product = fetch_product(body.product_id)
    cart = get_or_create_cart(db, user_id)
    item = next((i for i in cart.items if i.product_id == body.product_id), None)
    ensure_stock(product, (item.qty if item else 0) + body.qty)
    if item:
        item.qty += body.qty
        item.name, item.unit_price = product["name"], product["price"]
    else:
        cart.items.append(models.CartItem(
            product_id=body.product_id, name=product["name"],
            unit_price=product["price"], qty=body.qty,
        ))
    db.commit()
    db.refresh(cart)
    return to_out(cart)


@app.put("/cart/items/{product_id}", response_model=schemas.CartOut)
def set_quantity(product_id: int, body: schemas.UpdateItemIn,
                 user_id: int = Depends(current_user_id), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user_id)
    item = next((i for i in cart.items if i.product_id == product_id), None)
    if not item:
        raise HTTPException(404, "Item not in cart")
    product = fetch_product(product_id)
    ensure_stock(product, body.qty)
    item.qty = body.qty
    item.name, item.unit_price = product["name"], product["price"]
    db.commit()
    db.refresh(cart)
    return to_out(cart)


@app.delete("/cart/items/{product_id}", response_model=schemas.CartOut)
def remove_item(product_id: int, user_id: int = Depends(current_user_id), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user_id)
    item = next((i for i in cart.items if i.product_id == product_id), None)
    if not item:
        raise HTTPException(404, "Item not in cart")
    cart.items.remove(item)
    db.commit()
    db.refresh(cart)
    return to_out(cart)


@app.delete("/cart", response_model=schemas.CartOut)
def clear_cart(user_id: int = Depends(current_user_id), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user_id)
    cart.items.clear()
    db.commit()
    db.refresh(cart)
    return to_out(cart)


@app.delete("/internal/cart/{user_id}", response_model=schemas.CartOut,
            dependencies=[Depends(require_internal_key)])
def internal_clear_cart(user_id: int, db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user_id)
    cart.items.clear()
    db.commit()
    db.refresh(cart)
    return to_out(cart)
