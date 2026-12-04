"""Verifies JWTs issued by Auth and internal API keys. Cart never calls Auth or its database."""
import hmac

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import INTERNAL_API_KEY, JWT_ALGORITHM, JWT_SECRET

bearer = HTTPBearer()


def current_user_id(creds: HTTPAuthorizationCredentials = Depends(bearer)) -> int:
    try:
        claims = jwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return int(claims["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")


def require_internal_key(
    x_internal_key: str | None = Header(default=None, alias="X-Internal-Key"),
) -> None:
    if (
        not INTERNAL_API_KEY
        or not x_internal_key
        or not hmac.compare_digest(x_internal_key, INTERNAL_API_KEY)
    ):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Invalid internal API key")
