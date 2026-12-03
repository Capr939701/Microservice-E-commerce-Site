# File Details

## Root

| File | Purpose |
|---|---|
| `docker-compose.yml` | Defines Postgres, pgAdmin, Auth, Products and two named volumes. `depends_on` with a healthcheck makes services wait for Postgres. |
| `.env.example` | Template for secrets and credentials. Copy to `.env` (git-ignored). |
| `.gitignore` | Keeps `.env`, caches, virtualenvs and local DB files out of Git. |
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
| `app/security.py` | Verifies incoming JWTs and exposes `require_admin`. It never contacts Auth. |
| `app/main.py` | Seeds four sample products when the table is empty; routes `GET/POST/PUT/DELETE /products`, `/health`. Writes require admin. |

## `docs/`

| File | Purpose |
|---|---|
| `adr/0001-database-per-service.md` | Records why each service has its own database. |
