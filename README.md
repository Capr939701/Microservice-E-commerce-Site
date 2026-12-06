# Microservices E-Commerce (Demo)

[![CI](https://github.com/Capr939701/Microservice-E-commerce-Site/actions/workflows/ci.yml/badge.svg)](https://github.com/Capr939701/Microservice-E-commerce-Site/actions/workflows/ci.yml)

A small, working e-commerce system built as independent microservices, to demonstrate service isolation, resilience, CI/CD and scaling. Built for learning and interviews, not production.

> Docs: **README** (run it) · [ARCHITECTURE.md](ARCHITECTURE.md) (how it fits together) · [FILE_DETAILS.md](FILE_DETAILS.md) (what every file does)

## Status

| Week | Scope | State |
|---|---|---|
| 1 | Repo, Compose, Postgres + pgAdmin, Auth service, Products service | Done |
| 2 | Cart, Order, Payment (Razorpay), Nginx gateway, React frontend | Done (supports `mock` and test-mode `razorpay`) |
| 3 | Health/circuit breaker, failure control panel, GitHub Actions, load test | Done |
| 4 | AIOps (2 features), diagrams, demo script | Planned |

## Tech stack

Python 3.12 · FastAPI · httpx · SQLAlchemy 2 · PostgreSQL 16 · pgAdmin 4 · Docker Compose · JWT (PyJWT) + bcrypt

## Quick start

Prerequisites: Docker Engine with Compose v2 (or open the repo in GitHub Codespaces, which sets this up).

```bash
cp .env.example .env        # then edit secrets (JWT_SECRET, passwords)
docker compose up --build
```

| What | URL |
|---|---|
| Frontend (React + Vite) | http://localhost:3000 |
| API Gateway (Nginx) | http://localhost:8080 |
| Auth API docs (Swagger) | http://localhost:8001/docs |
| Products API docs (Swagger) | http://localhost:8002/docs |
| Cart API docs (Swagger) | http://localhost:8003/docs |
| Order API docs (Swagger) | http://localhost:8004/docs |
| Payment API docs (Swagger) | http://localhost:8005/docs |
| Control API docs (Swagger, demo-only) | http://localhost:8006/docs |
| pgAdmin | http://localhost:5050 |

> **Frontend note:** The upcoming React frontend talks **only** to `http://localhost:8080` (the Nginx API gateway). The direct service ports (`8001`–`8004`) remain exposed for local development and Swagger debugging.

**pgAdmin:** log in with `PGADMIN_EMAIL` / `PGADMIN_PASSWORD` from `.env`. The server `ecommerce-postgres` is pre-registered; enter the Postgres password once when prompted. You will see the five databases separately: `auth_db`, `products_db`, `cart_db`, `order_db`, `payment_db`.

**Default admin** (seeded on first start): `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`.

## Try it

```bash
# register a normal user
curl -X POST localhost:8001/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"user@shop.com","password":"password123"}'

# log in as admin and keep the token
TOKEN=$(curl -s -X POST localhost:8001/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@shop.com","password":"Admin@12345"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])")

# public: list products
curl localhost:8002/products

# admin only: create a product (a user token gets 403)
curl -X POST localhost:8002/products -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"name":"Webcam","price":2499,"stock":10}'
```

## Cart and the failure demo

```bash
# user token from /auth/login, then:
curl -X POST localhost:8003/cart/items -H "Authorization: Bearer $USER_TOKEN" \
  -H 'Content-Type: application/json' -d '{"product_id":1,"qty":2}'
curl localhost:8003/cart -H "Authorization: Bearer $USER_TOKEN"

docker compose stop products          # simulate an outage
# adding items now returns 503 with a friendly message; viewing and removing still work
docker compose start products         # recovery, no Cart restart needed
```

## Orders and stock reservation

```bash
# Place an order from the current cart (re-fetches live prices and reserves stock)
curl -X POST localhost:8004/orders -H "Authorization: Bearer $USER_TOKEN"

# View your orders (or GET /admin/orders with an admin token)
curl localhost:8004/orders -H "Authorization: Bearer $USER_TOKEN"

# Internal saga transitions (require X-Internal-Key from .env)
curl -X POST localhost:8004/internal/orders/1/confirm -H "X-Internal-Key: $INTERNAL_API_KEY"
curl -X POST localhost:8004/internal/orders/1/fail    -H "X-Internal-Key: $INTERNAL_API_KEY"
```

## Payments (MockProvider)

```bash
# 1. Create a payment for a PENDING order (amount comes from Order, in paise)
curl -X POST localhost:8080/payments/create -H "Authorization: Bearer $USER_TOKEN" \
  -H 'Content-Type: application/json' -d '{"order_id":1}'

# 2. Simulate checkout popup (only enabled when PAYMENT_PROVIDER=mock)
curl -X POST localhost:8080/payments/mock/simulate -H "Authorization: Bearer $USER_TOKEN" \
  -H 'Content-Type: application/json' -d '{"payment_id":1,"outcome":"success"}'

# 3. Verify signature -> marks PAID & confirms order (or FAILED & releases stock on bad signature)
curl -X POST localhost:8080/payments/verify -H "Authorization: Bearer $USER_TOKEN" \
  -H 'Content-Type: application/json' -d '{"provider_order_id":"...","provider_payment_id":"...","signature":"..."}'
```

## API Gateway (Nginx)

All public routes are served through `http://localhost:8080` without path rewriting (`/auth/*`, `/products*`, `/cart*`, `/orders*`, `/admin/orders*`, `/payments*`), plus `/health` and per-service `/<service>/health` checks. `/internal/*` routes are blocked with `404` at the gateway, and unreachable upstreams return JSON `503`.

```bash
bash scripts/test_gateway.sh
bash scripts/e2e.sh
```

`scripts/e2e.sh` exercises the full stack via `http://localhost:8080`: user registration/login, admin login from `.env`, `/internal/*` `404` blocking, `403` on user `POST /products`, happy-path order + mock payment (`CONFIRMED`, cart cleared, stock decremented), and failed-payment stock restoration (`FAILED`, stock restored).

## Frontend (React + Vite)

- Docker serves the production build on `http://localhost:3000` (SPA fallback via Nginx).
- For local frontend dev outside Docker: `cd frontend && npm install && npm run dev` (talks to `VITE_API_URL`, default `http://localhost:8080`, using `VITE_PAYMENT_PROVIDER`, default `mock`).
- Self-hosted UI stack with zero external CDNs: `@fontsource/inter`, `lucide-react` icons, and CSS design tokens (`src/styles/tokens.css`).
- Customer persona: `/shop` (hero, trust strip, category chips, live search & client-side sort, skeleton loaders, INR formatting, stock badges), `/product/:id` (detail view with category badge, capped quantity stepper and 404 handling), two-column `/cart`, `/orders` (status badges + payment flow via `POST /payments/create` -> provider modal -> `POST /payments/verify` with `Retry verification` on `503`), plus a dedicated 404 page and `ErrorBoundary`.
- Admin persona (log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`): lands on `/admin` dashboard, plus `/admin/products` (create/edit/delete with `category`, `image_url`, and low-stock highlighting), `/admin/orders` (status filter, newest first), and `/admin/control` (live failure control panel).
- Run unit tests: `cd frontend && npm test`.
- Verify seeded product image assets: `python3 scripts/check_assets.py`.

> **Catalogue note:** Product images (`frontend/public/products/*.webp`) and descriptions are AI-generated illustrations for demonstration only.

> **WARNING — Demo-only Control Service (`services/control`):** `docker-compose.yml` mounts `/var/run/docker.sock` into `control` so `/admin/control` can stop/start/restart `auth`, `products`, `cart`, `order`, and `payment`. Mounting `docker.sock` grants **root-equivalent control of the host**. Keep this strictly for local/demo use and remove `control` before any production deployment (see [ADR 0006](docs/adr/0006-docker-socket-control-panel.md)).

## Verify data persistence

```bash
docker compose down          # removes containers, keeps the pgdata volume
docker compose up -d         # your users and products are still there
docker compose down -v       # WARNING: -v deletes volumes, i.e. all data
```

## Git workflow

- `main`: always demo-ready. `develop`: integration branch. `feature/<name>`: one per feature.
- Open a pull request into `develop` even when working solo; merge `develop` to `main` at the end of each week and tag it (`v0.1.0`, `v0.2.0`, ...).
- Commit style: `feat(auth): add login endpoint`, `fix(products): validate price`, `docs: update architecture`.
- Never commit `.env`. Only `.env.example` is tracked.

## CI/CD pipeline (`.github/workflows/ci.yml`)

Triggered on every pull request and push to `develop` or `main`:

1. **lint:** runs `ruff check services` (configured in `ruff.toml`) and `npm run build` in `frontend/`.
2. **test / test-frontend:** runs `pytest -x -q` in parallel across all 6 services (`auth`, `products`, `cart`, `order`, `payment`, `control`) and Vitest (`npm test`) in `frontend/`.
3. **compose-validate:** copies `.env.example` to `.env` and validates `docker compose config -q`.
4. **build:** builds all 8 Docker images (`auth`, `products`, `cart`, `order`, `payment`, `control`, `gateway`, `frontend`) without pushing.
5. **publish** *(only on `push` to `main`, after all prior jobs pass)*: logs in to `ghcr.io` with GitHub's built-in `GITHUB_TOKEN` and pushes multi-arch (`linux/amd64`, `linux/arm64`) images via Buildx + QEMU tagged with the short commit SHA and `latest`.

**Secrets handling:** No secrets are stored in the repository or required by CI; `compose-validate` uses the placeholder values in `.env.example`, unit tests use ephemeral test values, and `publish` uses the ephemeral workflow `GITHUB_TOKEN`.

## Load testing & scaling demo

```bash
# Scale products to 3 replicas, verify round-robin X-Served-By, run Locust, print stats, and scale back to 1
bash scripts/demo_scale.sh

# Or run the Locust profile directly against the running stack
USERS=24 SPAWN_RATE=6 DURATION=20s docker compose --profile loadtest run --rm --no-deps loadtest
```

Results are written to `./loadtest-results/` (git-ignored). See [docs/BENCHMARKS.md](docs/BENCHMARKS.md) for scaling thresholds and 1-replica vs 3-replica measurements.

## Project layout

See [FILE_DETAILS.md](FILE_DETAILS.md) for a file-by-file explanation.
