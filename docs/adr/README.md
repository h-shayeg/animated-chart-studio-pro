# Architecture decision records

Each important technical choice gets a short record: what had to be decided, what was chosen,
and what follows from it. A record is not edited once it is accepted. When a decision changes,
a new record replaces it and the old one is marked "Replaced by".

| Number | Decision | Status |
| --- | --- | --- |
| [0001](0001-postgresql-sqlalchemy-alembic.md) | PostgreSQL, SQLAlchemy and Alembic for the data | Accepted |
| [0002](0002-subscriptions-and-feature-access.md) | Subscriptions, and which parts are free | Accepted |
| [0003](0003-accounts-and-sessions.md) | Accounts: cookie sessions, Argon2id and refusing other sites | Accepted |

## Writing a new one

Copy the layout of the last record and give it the next number:

```text
# NNNN. Title

- Status: Proposed | Accepted | Replaced by NNNN
- Date: YYYY-MM-DD

## Context
## Decision
## Consequences
```
