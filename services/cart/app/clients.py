"""HTTP client for the Products service: timeout + retry + CircuitBreaker + X-Request-ID."""
import threading
import time
from typing import Callable

import httpx

from .config import (
    CB_FAILURE_THRESHOLD,
    CB_RECOVERY_TIMEOUT,
    PRODUCTS_RETRIES,
    PRODUCTS_TIMEOUT,
    PRODUCTS_URL,
)
from .observability import get_request_id


class ProductNotFound(Exception):
    pass


class ProductsUnavailable(Exception):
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


products_breaker = CircuitBreaker(
    failure_threshold=CB_FAILURE_THRESHOLD,
    recovery_timeout=CB_RECOVERY_TIMEOUT,
)


def get_product(product_id: int) -> dict:
    if not products_breaker.allow_request():
        raise ProductsUnavailable()

    req_id = get_request_id()
    headers = {"X-Request-ID": req_id} if req_id and req_id != "-" else {}
    last_error: Exception | None = None

    for _ in range(PRODUCTS_RETRIES + 1):
        try:
            r = httpx.request(
                "GET",
                f"{PRODUCTS_URL}/products/{product_id}",
                timeout=PRODUCTS_TIMEOUT,
                headers=headers,
            )
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            last_error = exc
            continue
        if r.status_code >= 500:
            last_error = RuntimeError(f"Products returned {r.status_code}")
            continue
        products_breaker.record_success()
        if r.status_code == 404:
            raise ProductNotFound(product_id)
        r.raise_for_status()
        return r.json()

    products_breaker.record_failure()
    raise ProductsUnavailable() from last_error
