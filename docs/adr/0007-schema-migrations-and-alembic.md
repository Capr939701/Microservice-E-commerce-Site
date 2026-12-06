# ADR 0007: Schema Initialization with `create_all` vs. Alembic Migrations

**Status:** Accepted (Demo Scope)

**Context:** Services currently initialize their own PostgreSQL schemas on startup using SQLAlchemy's `Base.metadata.create_all(engine)`. When new columns (such as `products.category`) are added to an existing model, `create_all` creates missing tables only and does **not** run `ALTER TABLE` statements or migrate already-created tables.

**Decision:** Keep `Base.metadata.create_all(engine)` for zero-configuration local demos and unit tests (where databases start empty or are recreated cleanly with `docker compose down -v`), while explicitly documenting that production deployments must manage schema evolution with **Alembic** versioned migrations run prior to application rollout.

**Consequences:**
- Good: zero migration boilerplate during rapid demo setup; every service boots cleanly against a fresh database.
- Bad: adding or altering columns on a persistent database volume requires resetting the table/volume in development or adding an Alembic migration script before deploying to a live database.

**Alternatives considered:** Adding hand-rolled `ALTER TABLE` SQL statements in FastAPI `lifespan` (brittle across dialects and concurrent replicas); adopting Alembic immediately across all five service databases (deferred for demo simplicity).
