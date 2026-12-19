from contextlib import asynccontextmanager
from datetime import datetime, timezone
import logging
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.app.config import get_settings
from backend.app.database import check_database_connection, get_db, init_db
from backend.app.dependencies import DomainError
from backend.app.routes.ai import router as ai_router
from backend.app.routes.audit import router as audit_router
from backend.app.routes.auth import auth_router, router as staff_router
from backend.app.routes.notifications import router as notifications_router
from backend.app.routes.patients import router as patients_router
from backend.app.routes.priority import router as priority_router
from backend.app.routes.queue import router as queue_router
from backend.app.routes.vitals import router as vitals_router

logger = logging.getLogger("forty_patients_api")


def build_health_router() -> APIRouter:
    router = APIRouter(tags=["System"])

    @router.get("/health", summary="Check backend service and database health")
    def health_check(db: Session = Depends(get_db)):
        settings = get_settings()
        try:
            check_database_connection(db)
            db_status = "connected"
        except Exception as exc:
            logger.exception("Database health check failed: %s", exc)
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={
                    "status": "degraded",
                    "database": "unreachable",
                    "environment": settings.app_env,
                    "version": settings.app_version,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                },
            )

        return {
            "status": "ok",
            "database": db_status,
            "database_backend": "sqlite" if settings.is_sqlite else "postgresql-compatible",
            "environment": settings.app_env,
            "version": settings.app_version,
            "ai_configured": settings.gemini_configured,
            "approved_protocol_configured": settings.approved_protocol_configured,
            "clinical_safety_mode": "staff-decision-support-only",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    return router


def create_app() -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        init_db()
        yield

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Phase 1 Backend Foundation for Forty Patients, One Hour. "
            "Staff decision-support intake and operations API (not an autonomous clinical triage system)."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Centralized Error Handlers
    @app.exception_handler(DomainError)
    async def handle_domain_error(_request: Request, exc: DomainError):
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == status.HTTP_401_UNAUTHORIZED else None
        return JSONResponse(
            status_code=exc.status_code,
            headers=headers,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                }
            },
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, exc: RequestValidationError):
        formatted = [
            {
                "field": ".".join(str(part) for part in err.get("loc", [])),
                "message": err.get("msg", "Invalid input"),
                "type": err.get("type", "validation_error"),
            }
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Request validation failed.",
                    "details": formatted,
                }
            },
        )

    @app.exception_handler(HTTPException)
    async def handle_http_exception(_request: Request, exc: HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": "HTTP_ERROR",
                    "message": exc.detail,
                }
            },
        )

    @app.exception_handler(SQLAlchemyError)
    async def handle_database_error(_request: Request, exc: SQLAlchemyError):
        logger.exception("Unhandled SQLAlchemy error: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "DATABASE_ERROR",
                    "message": "A database error occurred while processing the request.",
                }
            },
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception):
        logger.exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected internal error occurred.",
                }
            },
        )

    api_v1 = APIRouter(prefix=settings.api_v1_prefix)
    api_v1.include_router(build_health_router())
    api_v1.include_router(auth_router)
    api_v1.include_router(patients_router)
    api_v1.include_router(staff_router)
    api_v1.include_router(audit_router)
    api_v1.include_router(ai_router)
    api_v1.include_router(vitals_router)
    api_v1.include_router(priority_router)
    api_v1.include_router(notifications_router)
    api_v1.include_router(queue_router)
    app.include_router(api_v1)

    return app
