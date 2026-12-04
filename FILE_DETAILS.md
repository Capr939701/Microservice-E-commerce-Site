# File Details

## Root

| File | Purpose |
|---|---|
| `docker-compose.yml` | Defines Postgres, pgAdmin, Auth, Products, Cart, Order, Payment, Gateway (Nginx), Frontend and two named volumes. `depends_on` with a healthcheck makes services wait for Postgres. |
| `.env.example` | Template for secrets and credentials. Copy to `.env` (git-ignored). |
| `.gitignore` | Keeps `.env`, `node_modules/`, `dist/`, caches, virtualenvs and local DB files out of Git. |
| `README.md` / `ARCHITECTURE.md` / `FILE_DETAILS.md` | Run guide / design / this file. |

## `.devcontainer/`

| File | Purpose |
|---|---|
| `devcontainer.json` | GitHub Codespaces and VS Code setup: Python 3.12 image, Docker-in-Docker, forwarded ports, and auto-creation of `.env` on first start. |

## `infra/`

| File | Purpose |
|---|---|
| `postgres/init/01-create-databases.sh` | Runs once on an empty volume and creates the five service databases. To re-run it you must delete the `pgdata` volume. |
| `pgadmin/servers.json` | Pre-registers the Postgres server in pgAdmin so no manual setup is needed. Password is entered once. |
| `gateway/nginx.conf` | Nginx reverse proxy: routes `/auth/*`, `/products*`, `/cart*`, `/orders*`, `/admin/orders*`, `/payments*`, blocks `/internal/*` (`404`), resolves Docker DNS per request (`127.0.0.11`), propagates `Authorization`/`X-Request-ID`/`X-Served-By`, and returns JSON `503` when an upstream is down. |
| `gateway/Dockerfile` | Builds the Nginx gateway image from `nginx:1.27-alpine` with `nginx.conf`. |

## `services/<name>/` (Auth and Products share this layout)

| File | Purpose |
|---|---|
| `Dockerfile` | Python 3.12 slim image; installs requirements, copies `app/`, runs Uvicorn on port 8000 inside the container. |
| `requirements.txt` | Pinned dependencies. |
| `app/config.py` | Reads environment variables (database URL, JWT secret, etc.). |
| `app/database.py` | SQLAlchemy engine, session factory, `Base`, and the `get_db` dependency. |
| `app/models.py` | Database tables. |
| `app/schemas.py` | Pydantic request and response shapes (validation and serialization). |
| `app/main.py` | FastAPI app: startup tasks, middleware, routes. |

### Auth only

| File | Purpose |
|---|---|
| `app/security.py` | bcrypt hashing and verification; JWT creation and decoding. |
| `app/main.py` | Also seeds the admin on startup; routes `/auth/register`, `/auth/login`, `/auth/me`, `/health`. |

### Products only

| File | Purpose |
|---|---|
| `app/security.py` | Verifies incoming JWTs (`require_admin`) and `X-Internal-Key` (`require_internal_key`). It never contacts Auth. |
| `app/main.py` | Seeds four sample products when the table is empty; routes `GET/POST/PUT/DELETE /products` (writes require admin), `POST /internal/stock/reserve` and `POST /internal/stock/release` (batch transactional stock updates via `X-Internal-Key`), `/health`. |

### Cart only (`services/cart/`)

| File | Purpose |
|---|---|
| `app/clients.py` | The only code that talks to Products: timeout, one retry, and distinct `ProductNotFound` / `ProductsUnavailable` errors. Week 3 adds a circuit breaker here. |
| `app/security.py` | Extracts the user id from the JWT `sub` claim and verifies `X-Internal-Key` for internal calls. |
| `app/models.py` | `carts` (one per user id) and `cart_items` (product id, name and price snapshot, quantity; unique per cart and product). No foreign keys to other services. |
| `app/main.py` | Routes: `GET /cart`, `POST /cart/items`, `PUT/DELETE /cart/items/{product_id}`, `DELETE /cart`, `DELETE /internal/cart/{user_id}` (`X-Internal-Key`), `/health`. Maps client errors to 404, 409 (stock) and 503. |

### Order only (`services/order/`)

| File | Purpose |
|---|---|
| `app/clients.py` | Talks to Cart and Products with bounded timeout, one retry, and explicit `CartUnavailable`, `ProductNotFound`, `ProductsUnavailable`, and `InsufficientStock` errors. |
| `app/security.py` | Verifies JWT (`current_user_id`, `require_admin`, `bearer_token`) and `X-Internal-Key` (`require_internal_key`). |
| `app/models.py` | `orders` (`id`, `user_id`, `total`, `status`, `created_at`, `updated_at`) and `order_items` (`id`, `order_id`, `product_id`, `name`, `unit_price`, `qty`). |
| `app/main.py` | Routes: `POST /orders`, `GET /orders`, `GET /orders/{id}`, `GET /admin/orders`, `GET /internal/orders/{id}`, `POST /internal/orders/{id}/confirm`, `POST /internal/orders/{id}/fail`, `/health`. |

### Payment only (`services/payment/`)

| File | Purpose |
|---|---|
| `app/providers.py` | `PaymentProvider` interface with `MockProvider` (HMAC-SHA256 signature verification) and `RazorpayProvider` stub (`NotImplementedError`), selected via `PAYMENT_PROVIDER`. |
| `app/clients.py` | Calls Order's internal endpoints (`GET /internal/orders/{id}`, `/confirm`, `/fail`) with `X-Internal-Key`, timeout, and one retry. |
| `app/models.py` | `payments` (`id`, `order_id`, `user_id`, `amount_paise`, `provider`, `provider_order_id`, `provider_payment_id`, `status`, timestamps). |
| `app/main.py` | Routes: `POST /payments/create`, `POST /payments/mock/simulate` (mock only), `POST /payments/verify` (idempotent; stays `CREATED` on Order `503`), `/health`. |

## `docs/`

| File | Purpose |
|---|---|
| `adr/0001-database-per-service.md` | Records why each service has its own database. |
| `adr/0002-cart-price-snapshot.md` | Records why Cart stores a price snapshot. |
| `adr/0003-order-saga-and-stock-reservation.md` | Records the order placement, atomic stock reservation, and idempotent confirm/fail saga. |
| `adr/0004-payment-provider-interface.md` | Records the `PaymentProvider` abstraction (`MockProvider` and `RazorpayProvider` stub). |

## `scripts/`

| File | Purpose |
|---|---|
| `test_gateway.sh` | Curl smoke test verifying gateway health, routed service `/health` endpoints, `/internal/*` `404` blocking, `X-Served-By` / `X-Request-ID` headers, and JSON `503` when `products` is stopped while `/cart` stays up. |
| `e2e.sh` | End-to-end bash + curl test through `http://localhost:8080` covering registration/login, admin login, `/internal/*` `404`, user `403` on `POST /products`, confirmed payment (`CONFIRMED`, cart empty, stock decremented), and failed payment (`FAILED`, stock restored). |

## `frontend/`

| File | Purpose |
|---|---|
| `Dockerfile` / `nginx.conf` | Multi-stage build (`node:20-alpine` → `nginx:1.27-alpine`) serving the Vite build on port 3000 with SPA fallback (`try_files`). |
| `src/api/client.js` | Single `fetch` wrapper talking to `VITE_API_URL`, attaching JWTs, decoding `role`, mapping `403` (`"You don't have permission"`) and `503` `detail` banners, and auto-logging out on `401`. |
| `src/context/AuthContext.jsx` / `src/components/ProtectedRoute.jsx` | JWT state (stored in `localStorage` for demo) and route guards (`requiredRole="admin"` renders `ForbiddenPage` 403 for non-admins). |
| `src/pages/` | Customer pages (`LoginPage.jsx`, `RegisterPage.jsx`, `ShopPage.jsx`, `CartPage.jsx`, `OrdersPage.jsx`, `ForbiddenPage.jsx`) and admin pages under `src/pages/admin/` (`AdminDashboardPage.jsx`, `AdminProductsPage.jsx`, `AdminOrdersPage.jsx`). |
| `src/payments/` | `index.js`, `mock.js`, and `razorpay.js` stub selected by `VITE_PAYMENT_PROVIDER`, paired with `TestPaymentModal.jsx` ("Pay successfully" / "Simulate failure"). |
| `src/components/SystemStatusFooter.jsx` / `ServiceStatusDots.jsx` | Shared 5s health polling strip (`useServiceStatuses.js`) rendered in the footer and `/admin` dashboard. |
| `src/api/client.test.js` / `src/components/ProtectedRoute.test.jsx` / `src/payments/paymentFlow.test.jsx` | Vitest unit tests for API error/401/403 mapping, protected/admin route guards, and mock/503/retry payment flows. |
