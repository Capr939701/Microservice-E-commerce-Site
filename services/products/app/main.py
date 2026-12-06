from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import distinct, select
from sqlalchemy.orm import Session

from . import models, schemas
from .database import Base, SessionLocal, engine, get_db
from .observability import setup_observability
from .security import require_admin, require_internal_key

SEED = [
    (
        "Wireless Over-Ear Headphones",
        (
            "Comfortable closed-back wireless headphones designed for focused work and daily commuting. "
            "Soft ear cushions suit long listening sessions at a desk or while travelling."
        ),
        "Audio",
        3499,
        32,
        "/products/wireless-over-ear-headphones.webp",
    ),
    (
        "Compact Bluetooth Speaker",
        (
            "A portable wireless speaker that brings clear sound to small rooms and study desks. "
            "Built for casual listeners who want simple playback from a phone or laptop."
        ),
        "Audio",
        1799,
        45,
        "/products/compact-bluetooth-speaker.webp",
    ),
    (
        "USB Desk Microphone",
        (
            "A desktop condenser microphone on a weighted stand for clear voice capture. "
            "Ideal for remote meetings, online classes, and home voice recording."
        ),
        "Audio",
        2499,
        5,
        "/products/usb-desk-microphone.webp",
    ),
    (
        "Ergonomic Wireless Mouse",
        (
            "A sculpted wireless mouse shaped for relaxed everyday hand posture. "
            "Suits office professionals and students working across spreadsheets and documents."
        ),
        "Computer Accessories",
        899,
        54,
        "/products/ergonomic-wireless-mouse.webp",
    ),
    (
        "Mechanical Compact Keyboard",
        (
            "A tactile desktop keyboard with a space-saving layout that leaves extra room for mouse movement. "
            "Designed for writers, developers, and anyone who types for hours."
        ),
        "Computer Accessories",
        3999,
        26,
        "/products/mechanical-compact-keyboard.webp",
    ),
    (
        "Adjustable Laptop Stand",
        (
            "A foldable aluminium riser that elevates a notebook screen closer to eye level. "
            "Helpful for remote workers setting up a cleaner, more comfortable desk."
        ),
        "Computer Accessories",
        1499,
        38,
        "/products/adjustable-laptop-stand.webp",
    ),
    (
        "Braided Charging Cable",
        (
            "A woven fabric charging and data cable made to resist everyday bending in bags and pockets. "
            "Practical for commuters who want a durable spare cord at hand."
        ),
        "Mobile & Charging",
        399,
        60,
        "/products/braided-charging-cable.webp",
    ),
    (
        "Compact Wall Charger",
        (
            "A pocket-friendly power adapter for topping up phones, tablets, and small accessories "
            "from a standard wall socket. Suits frequent travellers looking to pack lighter."
        ),
        "Mobile & Charging",
        1199,
        42,
        "/products/compact-wall-charger.webp",
    ),
    (
        "Portable Power Bank",
        (
            "A slim backup battery pack that keeps mobile devices running away from wall outlets. "
            "Built for commuters and travellers spending long days on the move."
        ),
        "Mobile & Charging",
        1699,
        8,
        "/products/portable-power-bank.webp",
    ),
    (
        "Fitness Activity Band",
        (
            "A lightweight wrist tracker with a soft silicone strap for monitoring daily movement and sleep habits. "
            "Made for casual walkers and runners who prefer an unobtrusive band."
        ),
        "Smart & Wearables",
        2299,
        28,
        "/products/fitness-activity-band.webp",
    ),
    (
        "Smart Desk Lamp",
        (
            "An adjustable table lamp with touch dimming to match daytime reading or late-evening study. "
            "Suits home offices and bedside tables needing glare-free task lighting."
        ),
        "Smart & Wearables",
        2799,
        22,
        "/products/smart-desk-lamp.webp",
    ),
    (
        "Digital Smart Scale",
        (
            "A tempered-glass bathroom scale with a clear illuminated readout for everyday weight tracking. "
            "Designed for households keeping a simple wellness routine."
        ),
        "Smart & Wearables",
        1899,
        0,
        "/products/digital-smart-scale.webp",
    ),
    (
        "Portable External Drive",
        (
            "A pocket-sized external storage drive for backing up documents, photos, and project archives. "
            "Useful for students and freelancers moving files between computers."
        ),
        "Storage & Networking",
        4999,
        24,
        "/products/portable-external-drive.webp",
    ),
    (
        "Multiport USB Hub",
        (
            "A slim desk adapter that expands a single laptop port into connections for monitors, drives, "
            "and memory cards. Great for ultrabook owners working with multiple peripherals."
        ),
        "Storage & Networking",
        1999,
        36,
        "/products/multiport-usb-hub.webp",
    ),
    (
        "Dual-Band Travel Router",
        (
            "A compact wireless router that turns wired hotel or office internet into a private local network. "
            "Handy for remote workers who carry several connected devices."
        ),
        "Storage & Networking",
        3299,
        21,
        "/products/dual-band-travel-router.webp",
    ),
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if not db.scalar(select(models.Product).limit(1)):
            db.add_all(
                models.Product(
                    name=name,
                    description=description,
                    category=category,
                    price=price,
                    stock=stock,
                    image_url=image_url,
                )
                for name, description, category, price, stock, image_url in SEED
            )
            db.commit()
    yield


app = FastAPI(title="Products Service", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
setup_observability(app, "products")


@app.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {"service": "products", "status": "ok", "dependencies": {}}


@app.get("/products", response_model=list[schemas.ProductOut])
def list_products(
    category: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    stmt = select(models.Product)
    if category is not None and category.strip():
        stmt = stmt.where(models.Product.category == category.strip())
    return db.scalars(stmt.order_by(models.Product.id)).all()


@app.get("/products/categories", response_model=list[str])
def list_categories(db: Session = Depends(get_db)):
    stmt = (
        select(distinct(models.Product.category))
        .where(models.Product.category != "")
        .order_by(models.Product.category)
    )
    return db.scalars(stmt).all()


@app.get("/products/{product_id}", response_model=schemas.ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(404, "Product not found")
    return product


@app.post(
    "/products",
    response_model=schemas.ProductOut,
    status_code=201,
    dependencies=[Depends(require_admin)],
)
def create_product(body: schemas.ProductIn, db: Session = Depends(get_db)):
    product = models.Product(**body.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


@app.put(
    "/products/{product_id}",
    response_model=schemas.ProductOut,
    dependencies=[Depends(require_admin)],
)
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
