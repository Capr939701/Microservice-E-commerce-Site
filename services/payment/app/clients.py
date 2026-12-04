"""HTTP client for the Order service: timeout + retry, with explicit failure types."""
import httpx

from . import config


class OrderNotFound(Exception):
    pass


class OrderConflict(Exception):
    pass


class OrderUnavailable(Exception):
    pass


def _request_with_retry(method: str, url: str, **kwargs) -> httpx.Response:
    last_error: Exception | None = None
    headers = {"X-Internal-Key": config.INTERNAL_API_KEY, **kwargs.pop("headers", {})}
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
        return r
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
