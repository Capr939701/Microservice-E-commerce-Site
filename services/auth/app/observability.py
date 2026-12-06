"""Per-service observability: JSON structured logging, X-Request-ID context, and Prometheus metrics."""
import contextvars
import json
import logging
import socket
import time
import uuid
from datetime import datetime, timezone

from fastapi import FastAPI, Request, Response
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)

request_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")


def get_request_id() -> str:
    return request_id_var.get()


class JsonFormatter(logging.Formatter):
    def __init__(self, service_name: str):
        super().__init__()
        self.service_name = service_name

    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "service": self.service_name,
            "request_id": getattr(record, "request_id", None) or get_request_id(),
            "message": record.getMessage(),
        }
        for key in ("method", "route", "status", "duration_ms"):
            if hasattr(record, key):
                payload[key] = getattr(record, key)
        return json.dumps(payload)


def configure_logging(service_name: str) -> logging.Logger:
    logger = logging.getLogger(f"ecommerce.{service_name}")
    logger.setLevel(logging.INFO)
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter(service_name))
    logger.handlers.clear()
    logger.addHandler(handler)
    logger.propagate = False
    return logger


def setup_observability(app: FastAPI, service_name: str) -> logging.Logger:
    logger = configure_logging(service_name)
    registry = CollectorRegistry()
    req_counter = Counter(
        "http_requests_total",
        "Total HTTP requests",
        ["method", "route", "status"],
        registry=registry,
    )
    req_latency = Histogram(
        "http_request_duration_seconds",
        "HTTP request latency in seconds",
        ["method", "route"],
        registry=registry,
    )
    in_flight = Gauge(
        "http_requests_in_progress",
        "In-flight HTTP requests",
        registry=registry,
    )

    @app.middleware("http")
    async def observability_middleware(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        token = request_id_var.set(req_id)
        start = time.perf_counter()
        status_code = 500
        in_flight.inc()
        try:
            response = await call_next(request)
            status_code = response.status_code
        finally:
            in_flight.dec()
            duration = time.perf_counter() - start
            matched = request.scope.get("route")
            route_tpl = matched.path if matched is not None else "unmatched"
            req_counter.labels(
                method=request.method,
                route=route_tpl,
                status=str(status_code),
            ).inc()
            req_latency.labels(method=request.method, route=route_tpl).observe(duration)
            logger.info(
                "request completed",
                extra={
                    "method": request.method,
                    "route": route_tpl,
                    "status": status_code,
                    "duration_ms": round(duration * 1000, 2),
                },
            )
            request_id_var.reset(token)

        response.headers["X-Served-By"] = socket.gethostname()
        response.headers["X-Request-ID"] = req_id
        return response

    @app.get("/metrics", include_in_schema=False)
    def metrics():
        return Response(generate_latest(registry), media_type=CONTENT_TYPE_LATEST)

    return logger
