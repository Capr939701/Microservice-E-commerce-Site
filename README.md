# Microservices E-Commerce (Demo)

A small, working e-commerce system built as independent microservices, to demonstrate service isolation, resilience, CI/CD and scaling. Built for learning and interviews, not production.

> Docs: **README** (run it) · [ARCHITECTURE.md](ARCHITECTURE.md) (how it fits together) · [FILE_DETAILS.md](FILE_DETAILS.md) (what every file does)

## Status

| Week | Scope | State |
|---|---|---|
| 1 | Repo, Compose, Postgres + pgAdmin, Auth service, Products service | Done |
| 2 | Cart, Order, Payment (Razorpay), Nginx gateway, React frontend | Planned |
| 3 | Health/circuit breaker, failure control panel, GitHub Actions, load test | Planned |
| 4 | AIOps (2 features), diagrams, demo script | Planned |

## Tech stack

Python 3.12 · FastAPI · SQLAlchemy 2 · PostgreSQL 16 · pgAdmin 4 · Docker Compose · JWT (PyJWT) + bcrypt

## Quick start

Prerequisites: Docker Engine with Compose v2 (or open the repo in GitHub Codespaces, which sets this up).

```bash
cp .env.example .env        # then edit secrets (JWT_SECRET, passwords)
docker compose up --build
```

| What | URL |
|---|---|
| Auth API docs (Swagger) | http://localhost:8001/docs |
| Products API docs (Swagger) | http://localhost:8002/docs |
| pgAdmin | http://localhost:5050 |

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

## Project layout

See [FILE_DETAILS.md](FILE_DETAILS.md) for a file-by-file explanation.
