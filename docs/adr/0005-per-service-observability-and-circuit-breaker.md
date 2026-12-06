# ADR 0005: Per-service CircuitBreaker and observability modules (no shared package)

**Status:** Accepted

**Context:** Every calling service (`cart`, `order`, `payment`) needs a circuit breaker (`closed`/`open`/`half-open`) for downstream calls, and every service needs Prometheus `/metrics`, structured JSON logging, and `X-Request-ID` propagation. In Docker Compose, each service builds from its own directory (`build: ./services/<name>`).

**Decision:** Keep a small, self-contained `app/observability.py` in each service and `CircuitBreaker` directly in each calling service's `app/clients.py`, rather than introducing a shared Python package mounted or published across services.

**Consequences:**
- Good: preserves strict deployment and build-context isolation per microservice — each `Dockerfile` stays `COPY . .` with zero cross-directory build dependencies or private package registries.
- Good: each service owns independent breaker state (`CB_FAILURE_THRESHOLD`, `CB_RECOVERY_TIMEOUT`), per-app Prometheus `CollectorRegistry`, and injectable clock for tests.
- Bad: fixes or changes to `CircuitBreaker` or `observability.py` must be applied across the service copies.

**Alternatives considered:** a shared `libs/` package imported via Docker parent build contexts or git/PyPI (couples service builds and complicates independent Dockerfiles for a 5-service demo).
