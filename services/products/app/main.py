import socket
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, schemas
from .database import Base, SessionLocal, engine, get_db
from .security import require_admin, require_internal_key

SEED = [
    ("Wireless Mouse", "Ergonomic 2.4GHz mouse", 799, 50),
    ("Mechanical Keyboard", "Blue switches, USB-C", 3499, 25),
    ("USB-C Hub", "7-in-1 hub with HDMI", 1999, 40),
    ("Laptop Stand", "Adjustable aluminium stand", 1299, 30),
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if not db.scalar(select(models.Product).limit(1)):
            db.add_all(models.Product(name=n, description=d, price=p, stock=s) for n, d, p, s in SEED)
            db.commit()
    yield


app = FastAPI(title="Products Service", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def served_by(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Served-By"] = socket.gethostname()
    return response


@app.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {"service": "products", "status": "ok"}


@app.get("/products", response_model=list[schemas.ProductOut])
def list_products(db: Session = Depends(get_db)):
    return db.scalars(select(models.Product).order_by(models.Product.id)).all()


@app.get("/products/{product_id}", response_model=schemas.ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(404, "Product not found")
    return product


@app.post("/products", response_model=schemas.ProductOut, status_code=201,
          dependencies=[Depends(require_admin)])
def create_product(body: schemas.ProductIn, db: Session = Depends(get_db)):
    product = models.Product(**body.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


@app.put("/products/{product_id}", response_model=schemas.ProductOut,
         dependencies=[Depends(require_admin)])
def update_product(product_id: int, body: schemas.ProductIn, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(404, "Product not found")
    for key, value in body.model_dump().items():
        setattr(product, key, value)
    db.commit()
    db.refresh(product)
    return product


@app.delete("/products/{product_id}", status_code=204, dependencies=[Depends(require_admin)])
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(404, "Product not found")
    db.delete(product)
    db.commit()
    return Response(status_code=204)


def _load_locked_products(
    body: schemas.StockBatchIn | list[schemas.StockItemIn], db: Session
) -> tuple[dict[int, int], dict[int, models.Product]]:
    """Aggregate batch quantities per product and lock matching rows in deterministic order."""
    items = body.items if isinstance(body, schemas.StockBatchIn) else body
    if not items:
        raise HTTPException(422, "Batch must contain at least one item")
    totals: dict[int, int] = {}
    for item in items:
        totals[item.product_id] = totals.get(item.product_id, 0) + item.qty

    ordered_ids = sorted(totals.keys())
    products = {
        p.id: p
        for p in db.scalars(
            select(models.Product)
            .where(models.Product.id.in_(ordered_ids))
            .order_by(models.Product.id)
            .with_for_update()
        ).all()
    }
    missing = [pid for pid in ordered_ids if pid not in products]
    if missing:
        db.rollback()
        raise HTTPException(404, f"Product {missing[0]} not found")
    return totals, products


@app.post("/internal/stock/reserve", dependencies=[Depends(require_internal_key)])
def reserve_stock(
    body: schemas.StockBatchIn | list[schemas.StockItemIn], db: Session = Depends(get_db)
):
    """Atomically reserve stock for all requested items in a single transaction."""
    totals, products = _load_locked_products(body, db)
    for pid, qty in totals.items():
        product = products[pid]
        if product.stock < qty:
            db.rollback()
            raise HTTPException(
                409,
                f"Insufficient stock for '{product.name}': requested {qty}, available {product.stock}",
            )
    for pid, qty in totals.items():
        products[pid].stock -= qty
    db.commit()
    return {
        "reserved": [
            {"product_id": pid, "qty": qty, "stock": products[pid].stock}
            for pid, qty in totals.items()
        ]
    }


@app.post("/internal/stock/release", dependencies=[Depends(require_internal_key)])
def release_stock(
    body: schemas.StockBatchIn | list[schemas.StockItemIn], db: Session = Depends(get_db)
):
    """Add previously reserved stock back in a single transaction."""
    totals, products = _load_locked_products(body, db)
    for pid, qty in totals.items():
        products[pid].stock += qty
    db.commit()
    return {
        "released": [
            {"product_id": pid, "qty": qty, "stock": products[pid].stock}
            for pid, qty in totals.items()
        ]
    }
