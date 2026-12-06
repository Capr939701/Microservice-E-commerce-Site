"""HTTP clients for Cart and Products: timeout + retry + CircuitBreaker + X-Request-ID."""
import threading
import time
from typing import Callable

import httpx

from .config import (
    CART_RETRIES,
    CART_TIMEOUT,
    CART_URL,
    CB_FAILURE_THRESHOLD,
    CB_RECOVERY_TIMEOUT,
    INTERNAL_API_KEY,
    PRODUCTS_RETRIES,
    PRODUCTS_TIMEOUT,
    PRODUCTS_URL,
)
from .observability import get_request_id


class CartUnavailable(Exception):
    pass


class ProductNotFound(Exception):
    pass


class ProductsUnavailable(Exception):
    pass


class InsufficientStock(Exception):
    pass


class CircuitBreaker:
    """Closed / open / half-open circuit breaker with injectable clock for tests."""

    def __init__(
        self,
        failure_threshold: int = 5,
        recovery_timeout: float = 15.0,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self.clock = clock
        self._lock = threading.Lock()
        self._state = "closed"
        self._failures = 0
        self._opened_at: float | None = None
        self._half_open_in_flight = False

    @property
    def state(self) -> str:
        with self._lock:
            self._refresh_locked()
            return self._state

    def _refresh_locked(self) -> None:
        if (
            self._state == "open"
            and self._opened_at is not None
            and (self.clock() - self._opened_at) >= self.recovery_timeout
        ):
            self._state = "half-open"
            self._half_open_in_flight = False

    def allow_request(self) -> bool:
        with self._lock:
            self._refresh_locked()
            if self._state == "closed":
                return True
            if self._state == "open":
                return False
            if not self._half_open_in_flight:
                self._half_open_in_flight = True
                return True
            return False

    def record_success(self) -> None:
        with self._lock:
            self._state = "closed"
            self._failures = 0
            self._opened_at = None
            self._half_open_in_flight = False

    def record_failure(self) -> None:
        with self._lock:
            if self._state == "half-open":
                self._state = "open"
                self._opened_at = self.clock()
                self._half_open_in_flight = False
                return
            self._failures += 1
            if self._failures >= self.failure_threshold:
                self._state = "open"
                self._opened_at = self.clock()


cart_breaker = CircuitBreaker(
    failure_threshold=CB_FAILURE_THRESHOLD,
    recovery_timeout=CB_RECOVERY_TIMEOUT,
)
products_breaker = CircuitBreaker(
    failure_threshold=CB_FAILURE_THRESHOLD,
    recovery_timeout=CB_RECOVERY_TIMEOUT,
)


def _request_with_retry(
    method: str,
    url: str,
    *,
    timeout: float,
    retries: int,
    unavailable_exc: type[Exception],
    breaker: CircuitBreaker,
    **kwargs,
) -> httpx.Response:
    """Execute an HTTP request guarded by CircuitBreaker with timeout, retry, and X-Request-ID."""
    if not breaker.allow_request():
        raise unavailable_exc()

    req_id = get_request_id()
    headers = dict(kwargs.pop("headers", {}) or {})
    if req_id and req_id != "-" and "X-Request-ID" not in headers:
        headers["X-Request-ID"] = req_id

    last_error: Exception | None = None
    for _ in range(retries + 1):
        try:
            r = httpx.request(method, url, timeout=timeout, headers=headers, **kwargs)
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            last_error = exc
            continue
        if r.status_code >= 500:
            last_error = RuntimeError(f"{url} returned {r.status_code}")
            continue
        breaker.record_success()
        return r

    breaker.record_failure()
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
        breaker=cart_breaker,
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
        breaker=cart_breaker,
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
        breaker=products_breaker,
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
        breaker=products_breaker,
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
        breaker=products_breaker,
        json={"items": items},
        headers=_internal_headers(),
    )
    r.raise_for_status()
    return r.json()
