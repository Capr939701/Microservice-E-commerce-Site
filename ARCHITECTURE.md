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

## Services

| Service | Owns | Responsibility | Calls |
|---|---|---|---|
| Auth | `auth_db.users` | Register, login, issue JWTs, roles | none |
| Products | `products_db.products` | Catalogue and stock; admin-only writes | none (verifies JWT locally) |
| Cart *(W2)* | `cart_db` | Per-user cart | Products |
| Order *(W2)* | `order_db` | Order lifecycle | Cart, Products, Payment |
| Payment *(W2)* | `payment_db` | Razorpay order and signature verification | Razorpay |

**Rule:** a service never reads another service's database. It only calls that service's API.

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
| `create_all` at startup | Zero setup for a demo | No schema versioning; Alembic migrations in production |
| Data in a named volume | Survives `docker compose down` | `down -v` still deletes it |
| FastAPI | Async, typed, auto-generated docs per service | Python is slower than Go/Java for CPU-heavy work |
| `X-Served-By` header | Lets the load-balancing demo show which replica answered | None |

See [docs/adr/](docs/adr/) for full decision records.

## Planned flows

**Order saga (Week 2):** create order `PENDING` → reserve stock → create Razorpay order → client pays → backend verifies HMAC signature → `CONFIRMED`; on any failure release stock and mark `FAILED`.

**Resilience (Week 3):** `/health` per service, timeouts and retries on inter-service calls, a simple circuit breaker, and an admin control panel to stop and start services.
