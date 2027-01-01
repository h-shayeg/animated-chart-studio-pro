# Contributing

The code is open source under the [MIT License](LICENSE), and contributions come under the same
license. Report a security problem as [SECURITY.md](SECURITY.md) says, not in an issue.

## Development setup

You need Git, [uv](https://docs.astral.sh/uv/) for the backend (it installs Python 3.14) and
Node 26 for the frontend.

    git clone https://github.com/h-shayeg/animated-chart-studio-pro.git
    cd animated-chart-studio-pro

Backend, on http://localhost:8000:

    cd backend
    uv sync
    uv run alembic upgrade head
    uv run uvicorn chart_studio_api.main:app --reload

Frontend, on http://localhost:5173, in a second terminal:

    cd frontend
    npm ci
    npm run dev

Or start both in Docker from the top folder, on http://localhost:8080:

    docker compose up --build

More about each part is in [backend/README.md](backend/README.md) and
[frontend/README.md](frontend/README.md).

## Checks

Run these before opening a pull request. CI runs the same ones.

From `backend/`:

    uv run ruff check .
    uv run ruff format --check .
    uv run mypy
    uv run pytest

From `frontend/`:

    npm run lint
    npm run build
    npm test

## Workflow

- Never push to `main`. Open a pull request from a feature branch instead.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for PR titles
  (`feat:`, `fix:`, `docs:`, `chore:`, ...). PRs are squash-merged, so the title
  becomes the commit message.
- Add or update tests with a change in behaviour.
- A text shown on the page needs an English and a Persian version.
- A change to a database model needs a migration, and [docs/database.md](docs/database.md)
  updated with it. A migration that is on `main` is never edited; write a new one.
- Update the READMEs, the pages in [docs/](docs/README.md) and `CHANGELOG.md` in the same pull
  request as the change. A choice that will be hard to undo gets a decision record in
  [docs/adr/](docs/adr/README.md).
- CI must pass before a pull request can be merged.

The steps of version 2, and what every step must include, are in
[docs/roadmap.md](docs/roadmap.md).
