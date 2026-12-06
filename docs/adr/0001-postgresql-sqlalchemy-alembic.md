# 0001. PostgreSQL, SQLAlchemy and Alembic for the data

- Status: Accepted
- Date: 2026-12-06

## Context

Until version 1.0 the app kept nothing: a file was read, analysed and forgotten. A subscription
site has to keep accounts, plans, payments and saved work, and payments must never be lost or
counted twice. The backend is Python with FastAPI and its endpoints are plain functions, not
`async`. The owner runs the tests on a laptop and should not need to install a database server
for that.

## Decision

- **PostgreSQL 18** is the database in Docker and in production. It is reliable with money
  (transactions, constraints), has `JSONB` for settings and results, and costs nothing.
- **SQLAlchemy 2** maps the tables to Python classes with full type hints, so `mypy --strict`
  checks database code too. Sessions are synchronous, like the endpoints; the analysis work is
  CPU-bound, so `async` would add complexity without speed.
- **psycopg 3** is the PostgreSQL driver.
- **Alembic** keeps the schema in numbered migrations (`0001`, `0002` ...). The migrations live
  inside the Python package, so the Docker image carries them.
- **Tests run on SQLite** by default, each run in a file of its own, so `uv run pytest` needs
  nothing installed. **CI runs the database tests again on PostgreSQL**, and a test writes the
  PostgreSQL SQL of every migration even where no server runs. Column types and constraints
  are chosen so both databases behave the same.
- **The backend container runs `alembic upgrade head` before it starts the API.**
- **Keys are random UUIDs, times are stored with their time zone and read back in UTC, money is
  a whole number of rials, and fixed lists of values are text with a CHECK constraint.** The
  details are in [database.md](../database.md#rules-every-table-follows).

## Consequences

- Every change to a model needs a migration. A test fails when the models and the migrated
  database differ, so a forgotten migration cannot reach `main`.
- SQLite and PostgreSQL differ in places (SQLite has no time zones and checks foreign keys
  only when asked). The code covers both: times get UTC attached when read, and foreign keys are
  switched on for every SQLite connection. The PostgreSQL run in CI catches what is left.
- Running migrations when the container starts is simple and safe with one backend container.
  If the backend is ever run as several containers at once, the migration moves to a separate
  step that runs once before them, and this record is replaced.
- A database server means backups. They are set up in the production step (step 7).
