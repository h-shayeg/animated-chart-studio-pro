from fastapi import FastAPI

from chart_studio_api.api import (
    admin,
    analysis,
    auth,
    datasets,
    eds,
    ftir,
    health,
    ms,
    nmr,
    payments,
    pl,
    plans,
    raman,
    site,
    thermal,
    tpdr,
    uvvis,
    workspace,
    xas,
    xps,
    xrd,
)
from chart_studio_api.config import get_settings
from chart_studio_api.observability import log_requests, setup_logging
from chart_studio_api.security import add_security_headers, check_origin


def create_app() -> FastAPI:
    settings = get_settings()
    setup_logging(settings)
    app = FastAPI(title=settings.app_name, version=settings.app_version, debug=settings.debug)
    # The last one added runs first: the request is logged, its answer gets the security
    # headers, and requests from other sites are refused before anything else.
    app.middleware("http")(check_origin)
    app.middleware("http")(add_security_headers)
    app.middleware("http")(log_requests)
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(plans.router)
    app.include_router(site.router)
    app.include_router(payments.router)
    app.include_router(admin.router)
    app.include_router(workspace.router)
    app.include_router(datasets.router)
    app.include_router(analysis.router)
    app.include_router(xrd.router)
    app.include_router(raman.router)
    app.include_router(ftir.router)
    app.include_router(uvvis.router)
    app.include_router(pl.router)
    app.include_router(xps.router)
    app.include_router(eds.router)
    app.include_router(xas.router)
    app.include_router(nmr.router)
    app.include_router(ms.router)
    app.include_router(thermal.router)
    app.include_router(tpdr.router)
    return app


app = create_app()
