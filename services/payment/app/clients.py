"""HTTP client for the Order service: timeout + retry + CircuitBreaker + X-Request-ID."""
import threading
import time
from typing import Callable

import httpx

from . import config
from .observability import get_request_id


class OrderNotFound(Exception):
    pass


class OrderConflict(Exception):
    pass


class OrderUnavailable(Exception):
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


order_breaker = CircuitBreaker(
    failure_threshold=config.CB_FAILURE_THRESHOLD,
    recovery_timeout=config.CB_RECOVERY_TIMEOUT,
)


def _request_with_retry(method: str, url: str, **kwargs) -> httpx.Response:
    if not order_breaker.allow_request():
        raise OrderUnavailable()

    req_id = get_request_id()
    headers = {"X-Internal-Key": config.INTERNAL_API_KEY, **kwargs.pop("headers", {})}
    if req_id and req_id != "-" and "X-Request-ID" not in headers:
        headers["X-Request-ID"] = req_id

    last_error: Exception | None = None
    for _ in range(config.ORDER_RETRIES + 1):
        try:
            r = httpx.request(
                method,
                url,
                timeout=config.ORDER_TIMEOUT,
                headers=headers,
                **kwargs,
            )
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            last_error = exc
            continue
        if r.status_code >= 500:
            last_error = RuntimeError(f"Order returned {r.status_code}")
            continue
        order_breaker.record_success()
        return r

    order_breaker.record_failure()
    raise OrderUnavailable() from last_error


def get_order(order_id: int) -> dict:
    r = _request_with_retry("GET", f"{config.ORDER_URL}/internal/orders/{order_id}")
    if r.status_code == 404:
        raise OrderNotFound(order_id)
    r.raise_for_status()
    return r.json()


def confirm_order(order_id: int) -> dict:
    r = _request_with_retry("POST", f"{config.ORDER_URL}/internal/orders/{order_id}/confirm")
    if r.status_code == 404:
        raise OrderNotFound(order_id)
    if r.status_code == 409:
        raise OrderConflict(r.json().get("detail", "Order cannot be confirmed"))
    r.raise_for_status()
    return r.json()


def fail_order(order_id: int) -> dict:
    r = _request_with_retry("POST", f"{config.ORDER_URL}/internal/orders/{order_id}/fail")
    if r.status_code == 404:
        raise OrderNotFound(order_id)
    if r.status_code == 409:
        raise OrderConflict(r.json().get("detail", "Order cannot be failed"))
    r.raise_for_status()
    return r.json()
