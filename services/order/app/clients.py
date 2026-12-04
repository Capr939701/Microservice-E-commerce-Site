"""HTTP clients for Cart and Products: timeout + retry, with explicit failure types.

Week 3 will wrap these in a circuit breaker so repeated failures stop being attempted.
"""
import httpx

from .config import (
    CART_RETRIES,
    CART_TIMEOUT,
    CART_URL,
    INTERNAL_API_KEY,
    PRODUCTS_RETRIES,
    PRODUCTS_TIMEOUT,
    PRODUCTS_URL,
)


class CartUnavailable(Exception):
    pass


class ProductNotFound(Exception):
    pass


class ProductsUnavailable(Exception):
    pass


class InsufficientStock(Exception):
    pass


def _request_with_retry(
    method: str,
    url: str,
    *,
    timeout: float,
    retries: int,
    unavailable_exc: type[Exception],
    **kwargs,
) -> httpx.Response:
    """Execute an HTTP request with bounded timeout and retry on transport/5xx errors."""
    last_error: Exception | None = None
    for _ in range(retries + 1):
        try:
            r = httpx.request(method, url, timeout=timeout, **kwargs)
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            last_error = exc
            continue
        if r.status_code >= 500:
            last_error = RuntimeError(f"{url} returned {r.status_code}")
            continue
        return r
    raise unavailable_exc() from last_error


def _internal_headers() -> dict[str, str]:
    return {"X-Internal-Key": INTERNAL_API_KEY}


def get_cart(token: str) -> dict:
    r = _request_with_retry(
        "GET",
        f"{CART_URL}/cart",
        timeout=CART_TIMEOUT,
        retries=CART_RETRIES,
        unavailable_exc=CartUnavailable,
        headers={"Authorization": f"Bearer {token}"},
    )
    r.raise_for_status()
    return r.json()


def clear_cart(user_id: int) -> None:
    r = _request_with_retry(
        "DELETE",
        f"{CART_URL}/internal/cart/{user_id}",
        timeout=CART_TIMEOUT,
        retries=CART_RETRIES,
        unavailable_exc=CartUnavailable,
        headers=_internal_headers(),
    )
    r.raise_for_status()


def get_product(product_id: int) -> dict:
    r = _request_with_retry(
        "GET",
        f"{PRODUCTS_URL}/products/{product_id}",
        timeout=PRODUCTS_TIMEOUT,
        retries=PRODUCTS_RETRIES,
        unavailable_exc=ProductsUnavailable,
    )
    if r.status_code == 404:
        raise ProductNotFound(product_id)
    r.raise_for_status()
    return r.json()


def reserve_stock(items: list[dict]) -> dict:
    r = _request_with_retry(
        "POST",
        f"{PRODUCTS_URL}/internal/stock/reserve",
        timeout=PRODUCTS_TIMEOUT,
        retries=PRODUCTS_RETRIES,
        unavailable_exc=ProductsUnavailable,
        json={"items": items},
        headers=_internal_headers(),
    )
    if r.status_code == 404:
        raise ProductNotFound(r.json().get("detail", "Product not found"))
    if r.status_code == 409:
        raise InsufficientStock(r.json().get("detail", "Insufficient stock"))
    r.raise_for_status()
    return r.json()


def release_stock(items: list[dict]) -> dict:
    r = _request_with_retry(
        "POST",
        f"{PRODUCTS_URL}/internal/stock/release",
        timeout=PRODUCTS_TIMEOUT,
        retries=PRODUCTS_RETRIES,
        unavailable_exc=ProductsUnavailable,
        json={"items": items},
        headers=_internal_headers(),
    )
    r.raise_for_status()
    return r.json()
