# ADR 0003: Order saga with fresh price lookup, stock reservation, and idempotent compensation

**Status:** Accepted

**Context:** Cart stores only a snapshot of product names and prices (ADR 0002), and each service owns its own database (ADR 0001). Creating an order must therefore coordinate across Cart, Products, and Order without distributed ACID transactions.

**Decision:**
1. `POST /orders` reads the caller's cart from Cart, re-fetches live prices and stock from Products, reserves stock atomically via `POST /internal/stock/reserve` (all-or-nothing in one `products_db` transaction), and then writes the order as `PENDING` in `order_db` using the fresh prices.
2. If Cart or Products is unreachable (after timeout and one retry), Order returns `503` and leaves no half-created order or reserved stock; if saving the order fails after reservation, Order compensates by calling `POST /internal/stock/release`.
3. `POST /internal/orders/{id}/confirm` and `POST /internal/orders/{id}/fail` (authenticated with `X-Internal-Key`) transition `PENDING` to `CONFIRMED` (clearing Cart) or `FAILED` (releasing stock), and are idempotent so repeated calls do not double-release stock.

**Consequences:**
- Good: stale cart prices cannot affect orders, overselling is prevented in one transaction on Products, and payment retries cannot corrupt stock counts.
- Bad: stock is held while an order stays `PENDING`; a production system would add an expiration sweeper for abandoned pending orders.

**Alternatives considered:** deducting stock only after payment (risks overselling concurrent checkouts); two-phase commit across databases (unsupported and couples service availability).
