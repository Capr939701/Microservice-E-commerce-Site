# ADR 0006: Demo-only Control service with Docker socket access

**Status:** Accepted (Demo Environment Only)

> **WARNING — SECURITY:** Mounting `/var/run/docker.sock` gives the container **root-equivalent control over the Docker host** (anyone who can reach the Docker socket can start privileged containers, mount the host filesystem, or escalate to root). Because of this, `services/control` MUST only be run in local/demo environments and NEVER deployed to production.

**Context:** Demonstrating microservice resilience and circuit-breaker behaviour in a browser requires stopping and starting individual containers from an admin UI without dropping to a terminal.

**Decision:** Add a dedicated `services/control` service mounting `/var/run/docker.sock` that discovers containers by `com.docker.compose.service`, enforces a strict whitelist (`auth`, `products`, `cart`, `order`, `payment`), requires an `admin` JWT on every endpoint, and keeps an in-memory log of the last 50 actions. Non-business containers (`postgres`, `pgadmin`, `gateway`, `control`, `frontend`) are explicitly rejected (`403`).

**Consequences:**
- Good: one-click failure and recovery demos straight from `/admin/control`, with immediate feedback in the status strip.
- Bad: requires Docker socket access on the host; in production, service lifecycle belongs to an orchestrator (Kubernetes/ECS) with RBAC rather than an in-app container control API.

**Alternatives considered:** manually running `docker compose stop/start` in a terminal during demos (less visual for browser demos); exposing an admin endpoint inside each service to crash/exit itself (cannot restart a stopped container).
