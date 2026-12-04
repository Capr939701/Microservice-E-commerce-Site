"""Verifies JWTs issued by Auth and internal API keys. Order never calls Auth or its database."""
import hmac

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import INTERNAL_API_KEY, JWT_ALGORITHM, JWT_SECRET

bearer = HTTPBearer()


def current_claims(creds: HTTPAuthorizationCredentials = Depends(bearer)) -> dict:
    try:
        return jwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")


def current_user_id(claims: dict = Depends(current_claims)) -> int:
    try:
        return int(claims["sub"])
    except (KeyError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")


def bearer_token(creds: HTTPAuthorizationCredentials = Depends(bearer)) -> str:
    return creds.credentials


def require_admin(claims: dict = Depends(current_claims)) -> dict:
    if claims.get("role") != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin access required")
    return claims


def require_internal_key(
    x_internal_key: str | None = Header(default=None, alias="X-Internal-Key"),
) -> None:
    if (
        not INTERNAL_API_KEY
        or not x_internal_key
        or not hmac.compare_digest(x_internal_key, INTERNAL_API_KEY)
    ):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Invalid internal API key")
