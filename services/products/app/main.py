import socket
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, schemas
from .database import Base, SessionLocal, engine, get_db
from .security import require_admin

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
