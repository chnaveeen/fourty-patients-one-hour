from collections.abc import Generator
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from backend.app.config import get_settings


class Base(DeclarativeBase):
    """Shared SQLAlchemy declarative base for all database models."""


def create_db_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy engine compatible with both SQLite and PostgreSQL."""
    is_sqlite = database_url.lower().startswith("sqlite")
    connect_args = {"check_same_thread": False} if is_sqlite else {}
    return create_engine(
        database_url,
        connect_args=connect_args,
        pool_pre_ping=True,
        future=True,
    )


settings = get_settings()
engine = create_db_engine(settings.database_url)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def init_db(target_engine: Engine | None = None) -> None:
    """Import model metadata and create database tables if they do not exist."""
    # Import models here so SQLAlchemy registers every table on Base.metadata
    import backend.app.models.ai_summary  # noqa: F401
    import backend.app.models.audit_log  # noqa: F401
    import backend.app.models.notification  # noqa: F401
    import backend.app.models.patient  # noqa: F401
    import backend.app.models.user  # noqa: F401
    import backend.app.models.vital_sign  # noqa: F401

    Base.metadata.create_all(bind=target_engine or engine)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_connection(db: Session) -> bool:
    """Execute a lightweight query to verify database connectivity."""
    db.execute(text("SELECT 1"))
    return True
