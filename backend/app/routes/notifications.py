from datetime import datetime
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models.user import Staff
from backend.app.security.authorization import StaffRole, require_roles
from backend.app.services import queue_service

router = APIRouter(prefix="/notifications", tags=["Notifications"])

ALL_STAFF_ROLES = (
    StaffRole.ADMINISTRATOR,
    StaffRole.DOCTOR,
    StaffRole.NURSE,
    StaffRole.INTAKE_STAFF,
)

CLINICAL_STAFF_ROLES = (
    StaffRole.ADMINISTRATOR,
    StaffRole.DOCTOR,
    StaffRole.NURSE,
)


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: int | None
    patient_code: str | None
    notification_type: str
    title: str
    message: str
    severity: str
    acknowledged: bool
    acknowledged_by_staff_id: int | None
    acknowledged_by_name: str | None
    acknowledged_at: datetime | None
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse]
    unread_count: int
    total: int


@router.get(
    "",
    response_model=NotificationListResponse,
    summary="List persistent operational notifications and alert history",
)
def get_notifications(
    acknowledged: bool | None = Query(default=None, description="Filter by acknowledgement state"),
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    result = queue_service.list_notifications(db, acknowledged=acknowledged)
    return NotificationListResponse(
        items=[NotificationResponse.model_validate(item) for item in result["items"]],
        unread_count=result["unread_count"],
        total=result["total"],
    )


@router.post(
    "/acknowledge-all",
    summary="Acknowledge all unread notifications",
)
def acknowledge_all(
    request: Request,
    current_staff: Staff = Depends(require_roles(*CLINICAL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    count = queue_service.acknowledge_all_notifications(
        db, actor=current_staff, ip_address=client_ip
    )
    return {"acknowledged_count": count}


@router.post(
    "/{notification_id}/acknowledge",
    response_model=NotificationResponse,
    summary="Acknowledge a specific notification",
)
def acknowledge_one(
    notification_id: int,
    request: Request,
    current_staff: Staff = Depends(require_roles(*CLINICAL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    notif = queue_service.acknowledge_notification(
        db, notification_id=notification_id, actor=current_staff, ip_address=client_ip
    )
    return NotificationResponse.model_validate(notif)
