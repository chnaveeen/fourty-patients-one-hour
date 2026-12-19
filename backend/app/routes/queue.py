from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.app.config import get_settings
from backend.app.database import get_db
from backend.app.models.user import Staff
from backend.app.safety.escalation import (
    INSTITUTIONAL_PRIORITY_PROTOCOLS,
    INSTITUTIONAL_REASSESSMENT_PROTOCOLS,
)
from backend.app.security.authorization import StaffRole, require_roles
from backend.app.services import queue_service

router = APIRouter(prefix="/queue", tags=["Queue & Live Statistics"])

ALL_STAFF_ROLES = (
    StaffRole.ADMINISTRATOR,
    StaffRole.DOCTOR,
    StaffRole.NURSE,
    StaffRole.INTAKE_STAFF,
)


@router.get("", summary="Get live patient queue with vitals, reassessment timers, and metrics")
def get_live_queue(
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    return queue_service.get_live_queue_snapshot(db)


@router.get("/arrival-stats", summary="Get live patient arrival statistics across 10-minute buckets")
def get_arrival_stats(
    window_minutes: int = Query(default=60, ge=10, le=1440),
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    return queue_service.get_live_arrival_statistics(db, window_minutes=window_minutes)


@router.get("/protocols", summary="Get institutional reassessment and clinical priority protocols")
def get_protocols(
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
):
    settings = get_settings()
    return {
        "reassessment_intervals": INSTITUTIONAL_REASSESSMENT_PROTOCOLS,
        "priority_protocols": INSTITUTIONAL_PRIORITY_PROTOCOLS,
        "approved_protocol_configured": settings.approved_protocol_configured,
        "approved_protocol_name": settings.approved_protocol_name,
    }
