# Architecture

## Goals

1. Show real service isolation: each service owns its code, its database and its deployment unit.
2. Make failure visible: one service can go down while the others keep working.
3. Keep it small enough to explain end to end.

## Current system (Week 1)

```
   Client (curl / Swagger / future React UI)
        │                    │
   :8001 Auth           :8002 Products
        │                    │
     auth_db            products_db
        └────────┬───────────┘
          PostgreSQL 16 container  ──  named volume `pgdata`
                 ▲
              pgAdmin 4 (:5050)
```

## Target system (end of Week 2)

```
React UI (User / Admin)
        │
   Nginx Gateway ── round-robin across replicas
   ┌──────┼────────┬─────────┬──────────┐
 Auth  Products   Cart     Order     Payment ──► Razorpay (test mode)
   │      │        │         │          │
auth_db products_db cart_db order_db payment_db
```

## Gateway routing (Nginx on :8080)

```
Client / React UI ──► http://localhost:8080 (Nginx)
                         ├── /health                 -> {"service":"gateway","status":"ok"}
                         ├── /internal/*             -> 404 (blocked externally)
                         ├── /auth/*                 -> auth:8000
                         ├── /products*              -> products:8000
                         ├── /cart*                  -> cart:8000
                         ├── /orders*, /admin/orders* -> order:8000
                         ├── /payments*              -> payment:8000
                         └── /control*               -> control:8000 (admin JWT required)
```

- Uses Docker's DNS resolver (`127.0.0.11`, `valid=5s`) with variables in `proxy_pass`, so Nginx starts even if some services (such as `payment`) are absent or stopped and round-robins across `--scale` replicas.
- Preserves `Authorization` and `X-Served-By`, sets `X-Request-ID` if missing, uses short timeouts (`2s` connect, `10s` read), and returns JSON `503` (`{"detail":"<service> is currently unavailable"}`) when an upstream cannot be reached.

## Frontend (`frontend/`, React + Vite on :3000)

- Talks exclusively to the Nginx gateway (`VITE_API_URL`, default `http://localhost:8080`) via one `fetch` wrapper (`src/api/client.js`) that attaches `Authorization`, maps `403`/`503` banners, and auto-logs out on `401`.
- Uses a self-hosted design system (`src/styles/tokens.css`, `@fontsource/inter`, `lucide-react`, no external CDNs) with `AuthContext`, `CartContext` (immediate header badge sync), `SearchContext`, and `ToastContext`.
- Implements both customer (`/login`, `/register`, `/shop`, `/product/:id`, `/cart`, `/orders`, plus checkout and payment via `src/payments/` selecting `mock` or `razorpay` from `VITE_PAYMENT_PROVIDER`, plus `*` 404 page and `ErrorBoundary`) and admin (`/admin`, `/admin/products`, `/admin/orders`, `/admin/control`) personas behind `ProtectedRoute` (`requiredRole="admin"` renders a 403 page for non-admins; role checks in UI are UX only while backend services enforce authorization).
- Displays a storefront footer whose subtle bottom system-status bar polls `/health`, `/products/health`, `/cart/health`, `/orders/health`, and `/payments/health` every 5s, keeping Cart and Orders usable even when Products is down.

## Services

| Service | Owns | Responsibility | Calls |
|---|---|---|---|
| Auth | `auth_db.users` | Register, login, issue JWTs, roles | none |
| Products | `products_db.products` | Catalogue (15 seeded items in 5 categories), category filtering, and stock; admin-only writes | none (verifies JWT locally) |
| Cart | `cart_db.carts`, `cart_db.cart_items` | Per-user cart; validates items and stock | Products (add/update only) |
| Order | `order_db.orders`, `order_db.order_items` | Order lifecycle (`PENDING`, `CONFIRMED`, `FAILED`, `CANCELLED`) | Cart, Products |
| Payment | `payment_db.payments` | Payment creation, provider abstraction (`mock`/`razorpay`), HMAC verification | Order |
| Control *(demo)* | none (in-memory log) | Stop/start/restart whitelisted services (`auth`, `products`, `cart`, `order`, `payment`) via Docker socket | Docker daemon |

**Rule:** a service never reads another service's database. It only calls that service's API.

## Graceful degradation (Cart)

| Products is down | Cart behaviour |
|---|---|
| View cart | Works (name and price are snapshotted when an item is added) |
| Remove item / clear cart | Works |
| Add item / change quantity | 503 "catalogue temporarily unavailable" after a 1s timeout and one retry |
| Cart service startup | Works (no dependency on Products at boot) |

Trade-off: snapshotted prices can go stale. Order re-fetches live prices and stock before reserving stock and saving the order.

## Order flow and graceful degradation

1. `POST /orders` reads the caller's cart (forwarding the JWT; empty cart → `400`), re-fetches live price and stock from Products, reserves stock atomically via `POST /internal/stock/reserve` (`409` if any item is short), and saves the order as `PENDING` with the fresh prices.
2. Every inter-service call uses a short timeout and one retry. If Cart or Products is unreachable, Order returns `503` and leaves no half-created order or reserved stock (releasing stock if saving the order fails).
3. Internal endpoints protected by `X-Internal-Key`: `POST /internal/orders/{id}/confirm` transitions `PENDING` → `CONFIRMED` and clears the user's cart; `POST /internal/orders/{id}/fail` transitions `PENDING` → `FAILED` and releases reserved stock. Both are idempotent so repeated calls do not double-release stock.
4. Order starts independently of Cart and Products at boot.

## Authentication flow

1. `POST /auth/login` verifies the bcrypt hash and returns a JWT with claims `sub`, `email`, `role`, `exp`.
2. The client sends `Authorization: Bearer <jwt>` to any service.
3. Each service verifies the signature with the shared `JWT_SECRET` and reads `role` itself. No call back to Auth is needed, so Products keeps working if Auth is down (existing tokens still validate).
4. Public registration always creates role `user`. The only admin is seeded from environment variables.

## Key decisions

| Decision | Why | Trade-off |
|---|---|---|
| One Postgres container, five databases | Database-per-service isolation without five containers | Single point of failure; in production use separate or managed instances |
| HS256 with a shared secret | Simplest to explain and run | Every service can mint tokens; production would use RS256 and publish a public key (JWKS) |
| `create_all` at startup | Zero setup for a demo | `create_all` does not migrate existing tables; Alembic migrations in production ([ADR 0007](docs/adr/0007-schema-migrations-and-alembic.md)) |
| Data in a named volume | Survives `docker compose down` | `down -v` still deletes it |
| FastAPI | Async, typed, auto-generated docs per service | Python is slower than Go/Java for CPU-heavy work |
| `X-Served-By` header | Lets the load-balancing demo show which replica answered | None |

See [docs/adr/](docs/adr/) for full decision records.

## Planned flows

**Order saga (Week 2):** `POST /orders` creates order `PENDING` after reserving stock → `POST /payments/create` creates a `CREATED` payment using the Order's total → client completes checkout (`POST /payments/mock/simulate` in mock mode) → `POST /payments/verify` checks the HMAC-SHA256 signature and calls `POST /internal/orders/{id}/confirm` (`PAID` + `CONFIRMED` + cart cleared) or `POST /internal/orders/{id}/fail` (`FAILED` + stock released). If Order is unreachable during verify, Payment returns `503` and stays `CREATED` so verification can be retried.

**Resilience & Observability (Week 3):** each calling service wraps downstream calls in a `CircuitBreaker` (`CB_FAILURE_THRESHOLD=5`, `CB_RECOVERY_TIMEOUT=15s`; `404`/`409` do not count as failures), `/health` reports `dependencies` breaker states (surfaced as an amber dot in the frontend status strip when a dependency breaker is open), every service exposes `/metrics` in Prometheus format (blocked at the gateway with `404`) using route templates, and JSON logs propagate `X-Request-ID` across services. See [ADR 0005](docs/adr/0005-per-service-observability-and-circuit-breaker.md).
