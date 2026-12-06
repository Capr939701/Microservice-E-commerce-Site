"""Docker Compose container control helpers and in-memory audit log.

DEMO-ONLY WARNING: Mounting /var/run/docker.sock grants root-equivalent access
to the host Docker daemon. Never deploy this service in production.
"""
import socket
import threading
from collections import deque
from datetime import datetime, timezone

import docker
from fastapi import HTTPException

from . import config, schemas

_action_log: deque[dict] = deque(maxlen=50)
_log_lock = threading.Lock()


def get_docker_client():
    client = docker.from_env()
    try:
        yield client
    finally:
        client.close()


def _detect_compose_project(client) -> str:
    if config.COMPOSE_PROJECT:
        return config.COMPOSE_PROJECT
    try:
        me = client.containers.get(socket.gethostname())
        return (me.labels or {}).get("com.docker.compose.project", "")
    except Exception:
        return ""


def _format_uptime(started_at: str | None) -> str:
    if not started_at or started_at.startswith("0001-01-01"):
        return "—"
    try:
        # Docker timestamps may include nanoseconds; truncate fractional seconds to 6 digits.
        clean = started_at.replace("Z", "+00:00")
        if "." in clean:
            head, tail = clean.split(".", 1)
            tz_idx = max(tail.find("+"), tail.find("-"))
            if tz_idx != -1:
                clean = f"{head}.{tail[:6][:tz_idx]}{tail[tz_idx:]}"
            else:
                clean = f"{head}.{tail[:6]}"
        started = datetime.fromisoformat(clean)
        seconds = max(0, int((datetime.now(timezone.utc) - started).total_seconds()))
        hours, rem = divmod(seconds, 3600)
        minutes, secs = divmod(rem, 60)
        if hours > 0:
            return f"{hours}h {minutes}m"
        if minutes > 0:
            return f"{minutes}m {secs}s"
        return f"{secs}s"
    except Exception:
        return "—"


def _summarize_service(name: str, containers: list) -> schemas.ServiceStatusOut:
    if not containers:
        return schemas.ServiceStatusOut(
            name=name, state="missing", health="none", replicas=0, uptime="—"
        )

    running = [c for c in containers if getattr(c, "status", "") == "running"]
    primary = running[0] if running else containers[0]
    state_attrs = (getattr(primary, "attrs", None) or {}).get("State", {})
    health_info = state_attrs.get("Health")
    health = health_info.get("Status", "none") if isinstance(health_info, dict) else (
        "running" if primary.status == "running" else "stopped"
    )
    uptime = _format_uptime(state_attrs.get("StartedAt")) if primary.status == "running" else "—"

    return schemas.ServiceStatusOut(
        name=name,
        state=primary.status,
        health=health,
        replicas=len(containers),
        uptime=uptime,
    )


def _matching_containers(client, service_name: str | None = None) -> list:
    filters = {"label": "com.docker.compose.service"}
    if service_name:
        filters = {"label": f"com.docker.compose.service={service_name}"}
    containers = client.containers.list(all=True, filters=filters)
    project = _detect_compose_project(client)
    if project:
        containers = [
            c for c in containers
            if (getattr(c, "labels", None) or {}).get("com.docker.compose.project") == project
        ]
    return containers


def list_services(client) -> list[schemas.ServiceStatusOut]:
    containers = _matching_containers(client)
    by_service: dict[str, list] = {name: [] for name in config.ALLOWED_SERVICES}
    for c in containers:
        svc = (getattr(c, "labels", None) or {}).get("com.docker.compose.service")
        if svc in by_service:
            by_service[svc].append(c)
    return [_summarize_service(name, by_service[name]) for name in config.ALLOWED_SERVICES]


def run_service_action(
    client, service_name: str, action: str, actor: str
) -> schemas.ServiceStatusOut:
    if service_name not in config.ALLOWED_SERVICES:
        raise HTTPException(403, f"Service '{service_name}' is not controllable")
    if action not in ("stop", "start", "restart"):
        raise HTTPException(400, f"Unsupported action '{action}'")

    containers = _matching_containers(client, service_name)
    if not containers:
        raise HTTPException(404, f"No containers found for service '{service_name}'")

    for container in containers:
        if action == "stop":
            container.stop(timeout=5)
        elif action == "start":
            container.start()
        elif action == "restart":
            container.restart(timeout=5)
        container.reload()

    entry = {
        "who": actor,
        "what": f"{action} {service_name}",
        "service": service_name,
        "action": action,
        "when": datetime.now(timezone.utc).isoformat(),
    }
    with _log_lock:
        _action_log.appendleft(entry)

    return _summarize_service(service_name, containers)


def get_action_log() -> list[schemas.ActionLogOut]:
    with _log_lock:
        return [schemas.ActionLogOut(**item) for item in _action_log]
