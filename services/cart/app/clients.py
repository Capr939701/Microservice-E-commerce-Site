"""HTTP client for the Products service: timeout + retry, with explicit failure types.

Week 3 will wrap this in a circuit breaker so repeated failures stop being attempted.
"""
import httpx

from .config import PRODUCTS_RETRIES, PRODUCTS_TIMEOUT, PRODUCTS_URL


class ProductNotFound(Exception):
    pass


class ProductsUnavailable(Exception):
    pass


def get_product(product_id: int) -> dict:
    last_error: Exception | None = None
    for _ in range(PRODUCTS_RETRIES + 1):
        try:
            r = httpx.get(f"{PRODUCTS_URL}/products/{product_id}", timeout=PRODUCTS_TIMEOUT)
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            last_error = exc
            continue
        if r.status_code == 404:
            raise ProductNotFound(product_id)
        if r.status_code >= 500:
            last_error = RuntimeError(f"Products returned {r.status_code}")
            continue
        r.raise_for_status()
        return r.json()
    raise ProductsUnavailable() from last_error
