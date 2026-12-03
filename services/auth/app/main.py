import socket
from contextlib import asynccontextmanager

import jwt
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, schemas, security
from .config import ADMIN_EMAIL, ADMIN_PASSWORD
from .database import Base, SessionLocal, engine, get_db

bearer = HTTPBearer()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)  # Week 1 shortcut; Alembic migrations later
    if ADMIN_EMAIL and ADMIN_PASSWORD:
        with SessionLocal() as db:
            if not db.scalar(select(models.User).where(models.User.email == ADMIN_EMAIL)):
                db.add(models.User(
                    email=ADMIN_EMAIL,
                    password_hash=security.hash_password(ADMIN_PASSWORD),
                    role="admin",
                ))
                db.commit()
    yield


app = FastAPI(title="Auth Service", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def served_by(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Served-By"] = socket.gethostname()  # used in the load-balancing demo
    return response


def current_user(
    creds: HTTPAuthorizationCredentials = Depends(bearer),
    db: Session = Depends(get_db),
) -> models.User:
    try:
        claims = security.decode_token(creds.credentials)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    user = db.get(models.User, int(claims["sub"]))
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User no longer exists")
    return user


@app.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {"service": "auth", "status": "ok"}


@app.post("/auth/register", response_model=schemas.UserOut, status_code=201)
def register(body: schemas.RegisterIn, db: Session = Depends(get_db)):
    if db.scalar(select(models.User).where(models.User.email == body.email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    # Role is never taken from the request: public sign-ups are always "user".
    user = models.User(email=body.email, password_hash=security.hash_password(body.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@app.post("/auth/login", response_model=schemas.TokenOut)
def login(body: schemas.LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(models.User).where(models.User.email == body.email))
    if not user or not security.verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    token = security.create_token(user.id, user.email, user.role)
    return schemas.TokenOut(access_token=token, role=user.role)


@app.get("/auth/me", response_model=schemas.UserOut)
def me(user: models.User = Depends(current_user)):
    return user
