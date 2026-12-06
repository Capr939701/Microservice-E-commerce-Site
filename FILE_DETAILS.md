# File Details

## Root

| File | Purpose |
|---|---|
| `docker-compose.yml` | Defines Postgres, pgAdmin, Auth, Products, Cart, Order, Payment, Control (demo-only), Gateway (Nginx), Frontend, optional `loadtest` profile (Locust), and two named volumes. |
| `docker-compose.scale.yml` | Override removing the fixed `8002` host port on `products` so `--scale products=3` can run behind the gateway. |
| `.env.example` | Template for secrets and credentials. Copy to `.env` (git-ignored). |
| `.gitignore` | Keeps `.env`, `node_modules/`, `dist/`, caches, virtualenvs and local DB files out of Git. |
| `ruff.toml` | Ruff linter rules (`py312`, `E/F/W/I`) for all Python services. |
| `.github/workflows/ci.yml` | GitHub Actions pipeline: `lint`, `test` (6-service pytest matrix + Vitest), `compose-validate`, `build`, and `publish` (`main` only, multi-arch GHCR). |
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
| `gateway/nginx.conf` | Nginx reverse proxy: routes `/auth/*`, `/products*`, `/cart*`, `/orders*`, `/admin/orders*`, `/payments*`, blocks `/internal/*`, `/metrics`, and `/<service>/metrics` (`404`), resolves Docker DNS per request (`127.0.0.11`), propagates `Authorization`/`X-Request-ID`/`X-Served-By`, and returns JSON `503` when an upstream is down. |
| `gateway/Dockerfile` | Builds the Nginx gateway image from `nginx:1.27-alpine` with `nginx.conf`. |

## `services/<name>/` (Auth and Products share this layout)

| File | Purpose |
|---|---|
| `Dockerfile` | Python 3.12 slim image; installs requirements, copies `app/`, runs Uvicorn on port 8000 inside the container. |
| `requirements.txt` | Pinned dependencies. |
| `app/observability.py` | *(All 5 services)* JSON structured logging with `X-Request-ID` `ContextVar` and Prometheus `/metrics` (`http_requests_total`, `http_request_duration_seconds`, `http_requests_in_progress` using route templates). |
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
| `app/main.py` | Seeds 15 electronic products across 5 categories (`Audio`, `Computer Accessories`, `Mobile & Charging`, `Smart & Wearables`, `Storage & Networking`) when the table is empty; routes `GET /products` (optional `?category=`), `GET /products/categories`, `GET/POST/PUT/DELETE /products` (writes require admin), `POST /internal/stock/reserve` and `POST /internal/stock/release` (batch transactional stock updates via `X-Internal-Key`), `/health`. |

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
| `app/providers.py` | `PaymentProvider` interface with `MockProvider` and `RazorpayProvider` (Orders API + HMAC-SHA256 verification), selected via `PAYMENT_PROVIDER`. |
| `app/clients.py` | Calls Order's internal endpoints (`GET /internal/orders/{id}`, `/confirm`, `/fail`) with `X-Internal-Key`, timeout, and one retry. |
| `app/models.py` | `payments` (`id`, `order_id`, `user_id`, `amount_paise`, `provider`, `provider_order_id`, `provider_payment_id`, `status`, timestamps). |
| `app/main.py` | Routes: `POST /payments/create`, `POST /payments/mock/simulate` (mock only), `POST /payments/verify` (idempotent; stays `CREATED` on Order `503`), `/health`. |

### Control only (`services/control/`, demo-only)

| File | Purpose |
|---|---|
| `app/docker_ctl.py` | Discovers containers via `com.docker.compose.service`, enforces whitelist (`auth`, `products`, `cart`, `order`, `payment`), runs stop/start/restart, and keeps a 50-entry in-memory audit log. |
| `app/security.py` | Enforces `role == "admin"` JWT on every `/control/*` endpoint. |
| `app/main.py` | Routes: `GET /control/services`, `POST /control/services/{name}/{stop|start|restart}`, `GET /control/log`, `/health`, `/metrics`. |

## `docs/`

| File | Purpose |
|---|---|
| `adr/0001-database-per-service.md` | Records why each service has its own database. |
| `adr/0002-cart-price-snapshot.md` | Records why Cart stores a price snapshot. |
| `adr/0003-order-saga-and-stock-reservation.md` | Records the order placement, atomic stock reservation, and idempotent confirm/fail saga. |
| `adr/0004-payment-provider-interface.md` | Records the `PaymentProvider` abstraction (`MockProvider` and `RazorpayProvider` stub). |
| `adr/0005-per-service-observability-and-circuit-breaker.md` | Records keeping `CircuitBreaker` and `observability.py` copied per service rather than a shared package. |
| `adr/0006-docker-socket-control-panel.md` | Records the demo-only `services/control` service and `/var/run/docker.sock` security warning. |
| `adr/0007-schema-migrations-and-alembic.md` | Records that `create_all` does not migrate existing tables and Alembic is used in production. |
| `BENCHMARKS.md` | Scaling/alerting thresholds and 1-replica vs 3-replica Locust benchmark results. |

## `scripts/`

| File | Purpose |
|---|---|
| `test_gateway.sh` | Curl smoke test verifying gateway health, routed service `/health` endpoints, `/internal/*` `404` blocking, `X-Served-By` / `X-Request-ID` headers, and JSON `503` when `products` is stopped while `/cart` stays up. |
| `e2e.sh` | End-to-end bash + curl test through `http://localhost:8080` covering registration/login, admin login, `/internal/*` `404`, user `403` on `POST /products`, confirmed payment (`CONFIRMED`, cart empty, stock decremented), and failed payment (`FAILED`, stock restored). |
| `demo_scale.sh` | Scales `products` to 3 replicas, checks 30 `X-Served-By` headers, runs the `loadtest` Locust profile, prints latency/RPS/stats, and scales back to 1. |
| `check_assets.py` | Verifies every seeded product slug has an existing WebP asset under 120 KB in `frontend/public/products/`. |
| `convert_product_images.py` | Resizes and compresses generated product images into `800x800` WebP assets (`<= 120 KB`). |

## `tests/load/`

| File | Purpose |
|---|---|
| `locustfile.py` | Locust workload (`BrowseUser` weight 8, `CartUser` weight 3, `OrderUser` weight 1) targeting the Nginx gateway. |

## `frontend/`

| File | Purpose |
|---|---|
| `Dockerfile` / `nginx.conf` | Multi-stage build (`node:20-alpine` → `nginx:1.27-alpine`) serving the Vite build on port 3000 with SPA fallback (`try_files`). |
| `src/styles/tokens.css` / `global.css` | CSS design tokens (colors, spacing, radii, shadows, typography using self-hosted `@fontsource/inter`) and responsive component/layout styles. |
| `src/config.js` | Holds the single `STORE_NAME` constant used across the header, `document.title`, footer, and checkout metadata. |
| `src/api/client.js` | Single `fetch` wrapper talking to `VITE_API_URL`, attaching JWTs, decoding `role`, mapping `403` (`"You don't have permission"`) and `503` `detail` banners, and auto-logging out on `401`. |
| `src/context/` | `AuthContext.jsx` (JWT state), `CartContext.jsx` (live cart count sync), `SearchContext.jsx` (header-to-shop search query), and `ToastContext.jsx` (non-blocking notifications). |
| `src/utils/` | Pure helpers for INR formatting & stock/placeholder rules (`format.js`), client-side search/sort (`catalog.js`), and cart badge counting (`cartCount.js`). |
| `src/pages/` | Customer pages (`LoginPage.jsx`, `RegisterPage.jsx`, `ShopPage.jsx`, `ProductDetailPage.jsx`, `CartPage.jsx`, `OrdersPage.jsx`, `ForbiddenPage.jsx`, `NotFoundPage.jsx`) and admin pages under `src/pages/admin/` (`AdminDashboardPage.jsx`, `AdminProductsPage.jsx`, `AdminOrdersPage.jsx`, `AdminControlPage.jsx`). |
| `src/payments/` | `index.js`, `mock.js`, and `razorpay.js` (Checkout SDK + dismissal handling) selected by `VITE_PAYMENT_PROVIDER`, paired with `TestPaymentModal.jsx`. |
| `src/components/SystemStatusFooter.jsx` / `ServiceStatusDots.jsx` | Storefront footer with brand, link columns, and the 5s health polling bar (`useServiceStatuses.js`, also shown on `/admin`). |
| `src/**/*.test.js(x)` | Vitest tests for API client/error mapping, `ProtectedRoute`, payment flows, `AdminControlPage`, price/stock/catalog/cart-badge utilities, and header/storefront/404 behavior. |

### UI components (`frontend/src/components/ui/`)

| Component | Purpose |
|---|---|
| `Button.jsx` | Variants (`primary`, `secondary`, `ghost`, `danger`), sizes (`sm`, `md`, `lg`), `fullWidth`, and `loading` spinner state. |
| `Badge.jsx` | Pill status indicator (`neutral`, `primary`, `success`, `warning`, `danger`) used for stock and order statuses. |
| `Card.jsx` | Surface container with optional padding and hover lift (`hoverable`). |
| `Skeleton.jsx` | Shimmer skeleton placeholders (`ProductGridSkeleton`, `ProductDetailSkeleton`, `CartSkeleton`, `OrdersSkeleton`, `TableSkeleton`). |
| `Toast.jsx` | Accessible `role="status"` toast notifications rendered by `ToastProvider`. |
| `Modal.jsx` | Accessible dialog (`role="dialog"`, `aria-modal="true"`, closes on `Escape` and backdrop click). |
| `EmptyState.jsx` | Consistent empty/404/error state card with icon, copy, and optional action. |
| `QuantityStepper.jsx` | Accessible `-` / `+` quantity control bounded by `min` and `max` (e.g. live stock). |
| `PriceTag.jsx` | Renders INR currency formatted via `Intl.NumberFormat("en-IN")` without decimals on whole numbers. |
| `ProductImage.jsx` | Square lazy-loaded image with `object-fit: cover` and deterministic soft-gradient initial placeholder on missing/broken `image_url`. |
