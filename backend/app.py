from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from typing import Callable, Awaitable


from api.account_api import router as account_router
from api.admin_api import router as admin_router
from api.admin_exchange_rates_api import router as admin_exchange_rates_router
from api.auth_api import router as auth_router
from api.consent_api import router as consent_router
from api.fire_health_api import router as fire_health_router
from api.oauth_api import router as oauth_router
from api.registrations_api import router as registrations_router
from api.health_api import router as health_router
from api.jobs_api import router as jobs_router
from api.ingestion_disabled_api import router as ingestion_disabled_router
from app_config import AppSettings, get_app_settings
from logging_config import configure_logging, log_requests


async def rewrite_api_path(request: Request, call_next: Callable[[Request], Awaitable[Response]]):
    scope = request.scope
    path = scope["path"]
    if path == "/api" or path.startswith("/api/"):
        scope["path"] = path[len("/api") :] or "/"
        raw_path = scope.get("raw_path")
        if raw_path:
            scope["raw_path"] = raw_path[len(b"/api") :] or b"/"
    return await call_next(request)


def create_app(settings: AppSettings | None = None) -> FastAPI:
    settings = settings or get_app_settings()
    configure_logging(settings.log_level)

    app = FastAPI()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.middleware("http")(rewrite_api_path)
    app.middleware("http")(log_requests)

    app.include_router(auth_router)
    app.include_router(oauth_router)
    app.include_router(consent_router)
    app.include_router(account_router)
    app.include_router(fire_health_router)
    app.include_router(admin_router)
    app.include_router(admin_exchange_rates_router)
    app.include_router(jobs_router)
    if settings.ingestion_test_enabled:
        from api.ingestion_test_api import router as ingestion_test_router

        app.include_router(ingestion_test_router)
    if settings.ingestion_enabled:
        from api.ingestion_api import router as ingestion_router

        app.include_router(ingestion_router)
    else:
        app.include_router(ingestion_disabled_router)
    app.include_router(registrations_router)
    app.include_router(health_router)

    return app


app = create_app()
