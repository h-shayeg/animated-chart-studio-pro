from fastapi import FastAPI

from chart_studio_api.api import (
    admin,
    analysis,
    auth,
    datasets,
    health,
    payments,
    plans,
    raman,
    workspace,
    xrd,
)
from chart_studio_api.config import get_settings
from chart_studio_api.security import check_origin


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name, version=settings.app_version, debug=settings.debug)
    app.middleware("http")(check_origin)
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(plans.router)
    app.include_router(payments.router)
    app.include_router(admin.router)
    app.include_router(workspace.router)
    app.include_router(datasets.router)
    app.include_router(analysis.router)
    app.include_router(xrd.router)
    app.include_router(raman.router)
    return app


app = create_app()
