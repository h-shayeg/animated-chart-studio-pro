# Database

The app keeps its accounts, plans, payments and saved work in PostgreSQL. The tables are defined
as SQLAlchemy models in `backend/src/chart_studio_api/db/models/` and created by Alembic
migrations in `backend/src/chart_studio_api/db/migrations/`. Why these tools were chosen is in
[ADR 0001](adr/0001-postgresql-sqlalchemy-alembic.md); how plans and access work is in
[ADR 0002](adr/0002-subscriptions-and-feature-access.md).

The analysis itself does not use the database: a file is read, analysed and the result sent
back. The XRD and Raman reference libraries stay JSON files in the package
(`backend/src/chart_studio_api/data/`), because they are edited by hand and ship with the code.

## Contents

- [Diagram](#diagram)
- [Tables](#tables)
- [Rules every table follows](#rules-every-table-follows)
- [What happens on delete](#what-happens-on-delete)
- [Data the database starts with](#data-the-database-starts-with)
- [Working with migrations](#working-with-migrations)
- [Which step uses which table](#which-step-uses-which-table)

## Diagram

`PK` is the primary key, `FK` a foreign key and `UK` a unique column.

```mermaid
erDiagram
    users ||--o{ sessions : "signs in with"
    users ||--o{ account_tokens : "is sent"
    users ||--o{ subscriptions : holds
    users ||--o{ payments : makes
    users ||--o{ projects : owns
    users |o--o{ audit_events : "is the actor of"
    plans ||--o{ plan_prices : "is sold at"
    plans ||--o{ plan_features : unlocks
    features ||--o{ plan_features : "is unlocked by"
    plans ||--o{ subscriptions : "is held as"
    plan_prices ||--o{ payments : "is paid with"
    subscriptions |o--o{ payments : "is paid for by"
    projects ||--o{ datasets : contains
    projects ||--o{ analyses : contains
    datasets |o--o{ analyses : "is analysed in"
    features ||--o{ analyses : "is the tool of"

    users {
        uuid id PK
        string email UK "kept in lower case"
        string password_hash
        string display_name "may be empty"
        string locale "en or fa"
        string role "user or admin"
        bool is_active
        timestamptz email_verified_at "empty until confirmed"
        timestamptz last_login_at
        timestamptz created_at
        timestamptz updated_at
    }
    sessions {
        uuid id PK
        uuid user_id FK
        string token_hash UK "SHA-256 of the cookie"
        timestamptz expires_at
        timestamptz last_seen_at
        timestamptz revoked_at
        string user_agent
        string ip_address
        timestamptz created_at
    }
    account_tokens {
        uuid id PK
        uuid user_id FK
        string purpose "verify_email or reset_password"
        string token_hash UK
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }
    features {
        string code PK "id of the tab: chart, xrd, raman ..."
        string name_en
        string name_fa
        int sort_order
    }
    plans {
        uuid id PK
        string code UK "free, pro ..."
        string name_en
        string name_fa
        bool is_public "shown on the pricing page"
        bool is_active
        int sort_order
        int max_projects "empty means no limit"
        int max_storage_mb "empty means no limit"
        timestamptz created_at
        timestamptz updated_at
    }
    plan_features {
        uuid plan_id PK, FK
        string feature_code PK, FK
    }
    plan_prices {
        uuid id PK
        uuid plan_id FK
        int period_days
        bigint amount "in rials"
        string currency "IRR"
        bool is_active
        timestamptz created_at
        timestamptz updated_at
    }
    subscriptions {
        uuid id PK
        uuid user_id FK
        uuid plan_id FK
        string status "active or revoked"
        string source "payment, admin or trial"
        timestamptz starts_at
        timestamptz ends_at
        timestamptz revoked_at
        timestamptz reminded_at "told the period ends soon"
        timestamptz created_at
        timestamptz updated_at
    }
    payments {
        uuid id PK
        uuid user_id FK
        uuid plan_price_id FK
        uuid subscription_id FK "set once paid"
        bigint amount "copied from the price"
        string currency
        string provider "card_transfer, later a gateway"
        string status "pending, paid, failed, canceled, expired, refunded"
        string authority "the gateway's id"
        string reference_id "the bank's or gateway's tracking number"
        json provider_payload
        timestamptz paid_at
        timestamptz expires_at "until when the amount is held"
        timestamptz claimed_at "when the buyer said it is sent"
        string sender_card_last4
        timestamptz created_at
        timestamptz updated_at
    }
    projects {
        uuid id PK
        uuid user_id FK
        string name
        text description
        timestamptz created_at
        timestamptz updated_at
    }
    datasets {
        uuid id PK
        uuid project_id FK
        string filename
        string content_type
        bigint size_bytes
        string sha256
        string storage_key UK "where the file is kept"
        bool has_header
        int row_count
        json columns
        timestamptz created_at
    }
    analyses {
        uuid id PK
        uuid project_id FK
        uuid dataset_id FK "empty if the file was deleted"
        string tool FK "a feature code"
        string name
        json settings
        json result
        bigint size_bytes "counts against the plan's storage"
        timestamptz created_at
        timestamptz updated_at
    }
    audit_events {
        uuid id PK
        uuid actor_id FK "empty for the system"
        string action "such as subscription.granted"
        string target_type
        string target_id
        json details
        string ip_address
        timestamptz created_at
    }
```

## Tables

The tables fall into four groups. Each group has a module of its own in `db/models/`.

### Accounts (`accounts.py`)

| Table | What a row is |
| --- | --- |
| `users` | A person with an account. The email address is stored in lower case and is unique, so `Hadi@Example.com` and `hadi@example.com` are the same account. Only a hash of the password is stored. `role` is `user` or `admin`. An account is switched off with `is_active`, never deleted while it has payments. |
| `sessions` | A signed-in browser. The cookie holds a long random token and the table holds only its SHA-256 hash, so a copy of the database cannot be used to sign in. A session ends at `expires_at`, or earlier when it is revoked (signing out, changing the password). |
| `account_tokens` | A one-time link sent by email, to confirm the address or to choose a new password. Like sessions, only the hash is stored. A token is used once (`used_at`) and runs out at `expires_at`. |

### Plans and payments (`billing.py`)

| Table | What a row is |
| --- | --- |
| `features` | Something a plan unlocks. Every analysis tool is a feature, and its code is the id of its tab on the page (`chart`, `xrd`, `raman`, `ftir` ...). A test checks that the two lists stay the same. |
| `plans` | A plan such as Free or Professional, with its names in both languages and its limits on saved work. A plan that people have held is switched off with `is_active`, not deleted. |
| `plan_features` | Which features each plan unlocks. Changing what a plan includes is a change of rows here, not of code. |
| `plan_prices` | One way to buy a plan: so many days for so much money. A plan can have several (30, 90, 365 days). |
| `subscriptions` | A prepaid period of a plan for one user, from `starts_at` to `ends_at`. It counts while `status` is `active` and the current time is inside the period; no job has to mark it as expired. `revoked` takes it back early, for example after a refund (the periods bought after it then move earlier). `reminded_at` is set when its owner is emailed that the paid time ends soon. |
| `payments` | One attempt to pay. For a card transfer (`provider` `card_transfer`, [ADR 0004](adr/0004-card-transfer-payments.md)) the amount is the price plus 1 to 999 tomans, unique among open transfers, and is held until `expires_at`. It starts as `pending`; `claimed_at` and `sender_card_last4` record that the buyer says it is sent. An admin's confirmation makes it `paid`, and `subscription_id` points at the period it bought; turning it down makes it `failed`; running out of time makes it `expired`; the buyer can cancel it (`canceled`). The amount is fixed when it starts, so a later change of price does not change the record. Payments are financial records and are never deleted. |

### Saved work (`workspace.py`)

| Table | What a row is |
| --- | --- |
| `projects` | A folder of a user's work. Its `updated_at` moves whenever a file or analysis in it is saved, changed or deleted, so the newest work comes first. |
| `datasets` | An uploaded file. The file itself is kept in the file store under `storage_key` (`datasets/<2 hex>/<id>`); the row keeps its name, size, SHA-256 checksum, header setting and the columns the parser found. The same file (checksum, name and header setting) is kept once per project. |
| `analyses` | A saved run of a tool: the tool, its settings and its result, so it can be opened again without running it, even after its file is deleted. `size_bytes` is the size of the settings and result as compact JSON. |

How much a user stores is the sum of `datasets.size_bytes` and `analyses.size_bytes` over their
projects; the limits come from their plans (`max_projects`, `max_storage_mb`). See
[ADR 0005](adr/0005-saved-work-and-file-store.md) for the file store and how the limits are
checked.

### Audit (`audit.py`)

| Table | What a row is |
| --- | --- |
| `audit_events` | Something that matters for money or access, such as an admin giving someone a plan or a refund. It says who did it, what, to which row, and from where. |

## Rules every table follows

- **Keys** are random UUIDs (`id`). They can be made before a row is saved and say nothing
  about how many rows there are. `features` is the exception: its key is its code.
- **Times** are stored with their time zone and always come back in UTC. Writing a time without
  a time zone is an error, because it is not clear which moment it means. Use
  `datetime.now(UTC)`. The page shows times in the user's own zone.
- **`created_at` and `updated_at`** are filled in by themselves; `updated_at` moves when the row
  changes.
- **Money** is a whole number in the smallest unit of its currency, rials for `IRR`, never a
  float. 1 toman is 10 rials.
- **Fixed lists of values** (`role`, `status`, `source` ...) are text with a `CHECK` constraint,
  not PostgreSQL enum types. A new value only needs the constraint replaced, and SQLite works
  the same way.
- **JSON** columns are `JSONB` on PostgreSQL and `JSON` on SQLite.
- **Sizes** are whole numbers of bytes (`BIGINT`), with a `CHECK` that they are not negative.
- **One partial unique index** keeps the amounts of open card transfers unique:
  `ix_payments_open_transfer_amount` on `amount` where `status = 'pending'` and `provider =
  'card_transfer'`. Both databases support it.
- **Constraint names** follow one pattern, so migrations can find them on any database:
  `pk_<table>`, `fk_<table>_<column>_<other table>`, `uq_<table>_<columns>`,
  `ix_<table>_<column>` and `ck_<table>_<name>`.
- **Secrets** (passwords, session and email tokens) are stored only as hashes.

## What happens on delete

| When this is deleted | These go with it | These stop the delete |
| --- | --- | --- |
| A user | their sessions, email tokens, subscriptions, projects (and the projects' files and analyses) | their payments: an account that has paid is switched off instead |
| A plan | its prices and its feature list | subscriptions of it, and payments for its prices |
| A project | its files and analyses (the app then removes the files from the store) | — |
| A file | — (its analyses stay, with their results, without the link to the file) | — |
| A feature | its place in plans | saved analyses of that tool |

The database enforces all of this itself, so it holds even for a change made outside the app.

## Data the database starts with

Migration `0005` adds `subscriptions.reminded_at`, set when the owner of a period is emailed
that it ends soon (`chart-studio-admin remind`).

Migration `0004` adds `analyses.size_bytes` (0 for rows saved before it) with its check.

Migration `0003` adds the status `expired`, the columns `expires_at`, `claimed_at` and
`sender_card_last4` to `payments`, and the index above.

Migration `0002` adds:

- the 13 features: `chart`, `xrd`, `raman`, `ftir`, `uvvis`, `pl`, `xps`, `eds`, `xas`, `nmr`,
  `ms`, `thermal` and `tpdr`;
- the **Free** plan (`free`) with `chart` and `xrd`, at most 3 projects and 50 MB;
- the **Professional** plan (`pro`) with every feature, any number of projects and 2 GB.

These limits are first values. No prices are added: they are set with
`chart-studio-admin price set PLAN DAYS TOMAN`.

## Working with migrations

Run these from `backend/`. Without `CHART_STUDIO_DATABASE_URL` they use the SQLite file
`chart_studio.sqlite3` in that folder.

```bash
# Bring the database up to date (Docker does this when the backend starts)
uv run alembic upgrade head

# Where the database is, and the history
uv run alembic current
uv run alembic history

# After changing a model: write a migration from the difference, then read it through
uv run alembic revision --autogenerate --rev-id 0006 -m "add the invoice number to payments"

# Go back one migration
uv run alembic downgrade -1

# The SQL a migration would run on PostgreSQL, without a server
CHART_STUDIO_DATABASE_URL=postgresql+psycopg:// uv run alembic upgrade head --sql
```

When you change a model:

1. Change the model in `db/models/`.
2. Write the migration with `--autogenerate` and the next number as `--rev-id`. Read it: a
   renamed column shows up as a dropped one and a new one, and data has to be moved by hand.
3. Run `uv run pytest`. A test compares the migrated database with the models and fails if
   they differ, and another writes the PostgreSQL SQL of every migration.
4. Update the diagram and the tables on this page.

A migration that is on `main` is never edited; a new one corrects it.

The tests use a SQLite file of their own. CI runs the tests marked `db` again against
PostgreSQL. To do the same on your computer, point them at an empty database:

```bash
CHART_STUDIO_TEST_DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/chart_studio_test \
  uv run pytest -m db
```

## Which step uses which table

All the tables are created now, so the design can be checked as a whole. They come into use
step by step, as listed in the [roadmap](roadmap.md):

| Step | Tables it starts to use |
| --- | --- |
| 2. Accounts (done) | `users`, `sessions`, `account_tokens` |
| 3. Plans and access (done) | `features`, `plans`, `plan_features`, and `subscriptions` and `audit_events` through the admin command |
| 4. Payments (done) | `plan_prices`, `payments`, `subscriptions` |
| 5. Saved work (done) | `projects`, `datasets`, `analyses` (with the new `analyses.size_bytes`) |
| 6. Admin and operations | `audit_events` |

A step that finds the design does not fit changes it with a new migration, and this page with it.
