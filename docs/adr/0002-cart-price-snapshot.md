# ADR 0002: Cart stores a snapshot of product name and price

**Status:** Accepted

**Context:** Cart needs to show names and prices. Fetching them from Products on every view couples Cart's availability to Products.

**Decision:** Cart stores `name` and `unit_price` when an item is added or changed. Viewing, removing and clearing need no call to Products. Adding or changing quantity does call Products, to validate existence, price and stock.

**Consequences:**
- Good: the cart stays usable during a Products outage, which is the behaviour the failure demo shows.
- Bad: displayed prices can go stale. Order must re-fetch price and stock at checkout and treat that as the source of truth.

**Alternatives considered:** live lookup on every view (always fresh, but Cart fails when Products fails); caching (more moving parts than a demo needs).
