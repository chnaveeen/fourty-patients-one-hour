import math
from typing import Any
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.models.audit_log import AuditLog


def record_audit_event(
    db: Session,
    *,
    event_type: str,
    target_type: str,
    staff_id: int | None = None,
    actor_username: str | None = None,
    actor_role: str | None = None,
    target_id: str | None = None,
    patient_id: int | None = None,
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
    commit: bool = True,
) -> AuditLog:
    """Persist an operational audit log entry."""
    entry = AuditLog(
        event_type=event_type,
        staff_id=staff_id,
        actor_username=actor_username,
        actor_role=actor_role,
        target_type=target_type,
        target_id=target_id,
        patient_id=patient_id,
        details=details,
        ip_address=ip_address,
    )
    db.add(entry)
    if commit:
        db.commit()
        db.refresh(entry)
    else:
        db.flush()
    return entry


def list_audit_logs(
    db: Session,
    *,
    page: int = 1,
    page_size: int = 20,
    event_type: str | None = None,
    target_id: str | None = None,
    actor_username: str | None = None,
) -> dict:
    stmt = select(AuditLog)
    count_stmt = select(func.count(AuditLog.id))

    if event_type:
        stmt = stmt.where(AuditLog.event_type == event_type)
        count_stmt = count_stmt.where(AuditLog.event_type == event_type)

    if target_id:
        stmt = stmt.where(AuditLog.target_id == target_id)
        count_stmt = count_stmt.where(AuditLog.target_id == target_id)

    if actor_username:
        stmt = stmt.where(AuditLog.actor_username == actor_username)
        count_stmt = count_stmt.where(AuditLog.actor_username == actor_username)

    total = db.scalar(count_stmt) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size

    rows = db.scalars(
        stmt.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(offset)
        .limit(page_size)
    ).all()

    return {
        "items": rows,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }
