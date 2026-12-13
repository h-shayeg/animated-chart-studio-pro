# The base images come from Docker Hub, or from a mirror of it where Docker Hub is blocked:
# docker compose passes REGISTRY from DOCKER_REGISTRY in .env (docker.arvancloud.ir, say).
ARG REGISTRY=docker.io

FROM ${REGISTRY}/python:3.14-slim AS builder

# uv comes from PyPI rather than from its image on ghcr.io, so the build needs no other
# registry.
RUN pip install --no-cache-dir --root-user-action=ignore uv==0.13.7

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app

# Dependencies first, so this layer is cached until the lockfile changes.
COPY pyproject.toml uv.lock .python-version README.md ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-install-project --no-dev

# Then the project itself, installed as a regular package.
COPY src ./src
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-editable


FROM ${REGISTRY}/python:3.14-slim AS runtime

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    CHART_STUDIO_STORAGE_DIR=/data/files

# /data/files keeps the saved files. A new volume mounted there takes this owner, so the app
# can write to it.
RUN groupadd --system app && useradd --system --gid app --no-create-home app \
    && mkdir -p /data/files && chown app:app /data/files

WORKDIR /app
COPY --from=builder --chown=app:app /app/.venv /app/.venv
# The migrations are inside the package; this file tells Alembic where to find them.
COPY --chown=app:app alembic.ini ./

USER app
EXPOSE 8000

# Healthy means the API answers and can reach its database.
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/ready', timeout=2)"]

# The database is brought up to date before the API starts. With one backend container this is
# safe; when there are several, the migration moves to a step of its own (docs/adr/0001).
# --proxy-headers: behind nginx, the visitor's address comes from X-Forwarded-For, so the
# request limits count each visitor on their own (FORWARDED_ALLOW_IPS says whom to trust).
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn chart_studio_api.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
