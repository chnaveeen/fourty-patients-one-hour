from collections.abc import Generator
from sqlalchemy import create_engine, inspect, text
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

    bind_engine = target_engine or engine
    Base.metadata.create_all(bind=bind_engine)
    _apply_safe_column_migrations(bind_engine)


def _apply_safe_column_migrations(bind_engine: Engine) -> None:
    """Safely add newly introduced columns on existing databases without losing patient records."""
    inspector = inspect(bind_engine)
    table_names = set(inspector.get_table_names())

    migrations: dict[str, list[tuple[str, str]]] = {
        "patients": [
            ("onset_duration", "VARCHAR(255)"),
            ("additional_observations", "TEXT"),
            ("clinical_priority", "VARCHAR(60) NOT NULL DEFAULT 'Unassigned'"),
            ("priority_assigned_by_staff_id", "INTEGER"),
            ("priority_assigned_by_name", "VARCHAR(150)"),
            ("priority_assigned_at", "DATETIME"),
            ("priority_reason", "VARCHAR(500)"),
            ("review_status", "VARCHAR(48) NOT NULL DEFAULT 'Awaiting Staff Assessment'"),
            ("ai_status", "VARCHAR(32) NOT NULL DEFAULT 'Pending'"),
            ("ai_flags", "JSON NOT NULL DEFAULT '[]'"),
            ("ai_warning_category", "VARCHAR(60) NOT NULL DEFAULT 'AI Analysis Pending/Failed'"),
            ("ai_warning_reason", "TEXT"),
            ("ai_warning_evidence", "JSON NOT NULL DEFAULT '[]'"),
            ("ai_suggested_rank", "INTEGER"),
        ],
        "ai_summaries": [
            ("documented_facts", "JSON NOT NULL DEFAULT '[]'"),
            ("patient_reported_info", "JSON NOT NULL DEFAULT '[]'"),
            ("unclear_or_contradictory", "JSON NOT NULL DEFAULT '[]'"),
            ("ai_flags", "JSON NOT NULL DEFAULT '[]'"),
            ("warning_category", "VARCHAR(60) NOT NULL DEFAULT 'AI Analysis Pending/Failed'"),
            ("warning_reason", "TEXT"),
            ("warning_evidence", "JSON NOT NULL DEFAULT '[]'"),
            ("suggested_review_rank", "INTEGER"),
            ("job_status", "VARCHAR(32) NOT NULL DEFAULT 'Completed'"),
            ("error_message", "VARCHAR(500)"),
            ("version_number", "INTEGER NOT NULL DEFAULT 1"),
        ],
    }

    with bind_engine.begin() as conn:
        for table, columns in migrations.items():
            if table not in table_names:
                continue
            existing_cols = {col["name"] for col in inspector.get_columns(table)}
            for col_name, col_ddl in columns:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_ddl}"))

    _backfill_legacy_patient_warnings(bind_engine)


def _backfill_legacy_patient_warnings(bind_engine: Engine) -> None:
    """
    Evaluate pre-upgrade active patient rows that still hold the migration default warning category,
    syncing immediate emergency alerts without altering failed AI jobs.
    """
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import or_, select
    from backend.app.models.patient import Patient
    from backend.app.models.vital_sign import VitalSign
    from backend.app.safety.escalation import evaluate_documented_warning_signs
    from backend.app.services.queue_service import create_notification_if_absent

    cutoff = datetime.now(timezone.utc) - timedelta(seconds=10)
    SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=bind_engine, future=True)
    with SessionFactory() as db:
        legacy_rows = db.scalars(
            select(Patient).where(
                Patient.is_archived.is_(False),
                Patient.ai_status != "Failed",
                Patient.ai_warning_category == "AI Analysis Pending/Failed",
                or_(Patient.ai_status == "Completed", Patient.created_at < cutoff),
            )
        ).all()
        changed = False
        for patient in legacy_rows:
            latest_vital = db.scalar(
                select(VitalSign)
                .where(VitalSign.patient_id == patient.id)
                .order_by(VitalSign.recorded_at.desc(), VitalSign.id.desc())
                .limit(1)
            )
            ev = evaluate_documented_warning_signs(patient, latest_vital)
            patient.ai_warning_category = ev["warning_category"]
            patient.ai_warning_reason = ev["warning_reason"]
            patient.ai_warning_evidence = ev["warning_evidence"]
            patient.ai_suggested_rank = ev["suggested_review_rank"]
            changed = True
            if ev["warning_category"] in (
                "Potential Emergency Warning",
                "Urgent Staff Review Suggested",
            ):
                is_emerg = ev["warning_category"] == "Potential Emergency Warning"
                create_notification_if_absent(
                    db,
                    patient=patient,
                    notification_type="AI_EMERGENCY_WARNING" if is_emerg else "AI_URGENT_WARNING",
                    title=(
                        f"Potential Emergency Warning — {patient.patient_code}"
                        if is_emerg
                        else f"Urgent Staff Review Suggested — {patient.patient_code}"
                    ),
                    message=ev["warning_reason"]
                    or "Documented findings require qualified staff review.",
                    severity="high" if is_emerg else "medium",
                    commit=False,
                )
        if changed:
            db.commit()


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
