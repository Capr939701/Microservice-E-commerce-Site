# ADR 0001: Database per service on a shared Postgres instance

**Status:** Accepted

**Context:** Microservices should be independently changeable and deployable. A shared schema couples them silently. Running five Postgres containers is heavy for a demo machine.

**Decision:** One Postgres container hosts five logical databases (`auth_db`, `products_db`, `cart_db`, `order_db`, `payment_db`). Each service connects only to its own database. Cross-service data is obtained through APIs.

**Consequences:**
- Good: clear ownership, no cross-service joins, easy to move a database to its own server later.
- Bad: no joins or ACID transactions across services, so multi-service workflows need a saga with compensation (see ARCHITECTURE.md).
- Bad: the single Postgres container is a shared point of failure in this demo.

**Alternatives considered:** five Postgres containers (more realistic, more resource use); one shared database with separate schemas (weaker isolation).
