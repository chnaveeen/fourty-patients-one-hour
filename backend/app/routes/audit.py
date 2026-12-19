from datetime import datetime
from typing import Any
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.dependencies import pagination_params
from backend.app.models.user import Staff
from backend.app.security.authorization import StaffRole, require_roles
from backend.app.services import audit_service

router = APIRouter(prefix="/audit-logs", tags=["Audit Logs"])


class AuditLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_type: str
    staff_id: int | None
    actor_username: str | None
    actor_role: str | None
    target_type: str
    target_id: str | None
    patient_id: int | None
    details: dict[str, Any] | None
    ip_address: str | None
    created_at: datetime


class AuditLogListResponse(BaseModel):
    items: list[AuditLogResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


@router.get(
    "",
    response_model=AuditLogListResponse,
    summary="List operational and authentication audit logs",
)
def get_audit_logs(
    pagination: tuple[int, int] = Depends(pagination_params),
    event_type: str | None = Query(default=None, description="Filter by audit event type"),
    target_id: str | None = Query(default=None, description="Filter by target code/ID"),
    actor_username: str | None = Query(default=None, description="Filter by actor username"),
    _current_staff: Staff = Depends(require_roles(StaffRole.ADMINISTRATOR)),
    db: Session = Depends(get_db),
):
    page, page_size = pagination
    result = audit_service.list_audit_logs(
        db,
        page=page,
        page_size=page_size,
        event_type=event_type,
        target_id=target_id,
        actor_username=actor_username,
    )
    return AuditLogListResponse(
        items=[AuditLogResponse.model_validate(item) for item in result["items"]],
        total=result["total"],
        page=result["page"],
        page_size=result["page_size"],
        total_pages=result["total_pages"],
    )
