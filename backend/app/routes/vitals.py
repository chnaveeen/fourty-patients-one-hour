import logging
from fastapi import APIRouter, BackgroundTasks, Depends, Request, status
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models.user import Staff
from backend.app.schemas.vital_schema import VitalSignCreate, VitalSignResponse
from backend.app.security.authorization import StaffRole, require_roles
from backend.app.services import gemini_service, patient_service, queue_service

router = APIRouter(prefix="/patients", tags=["Vital Signs"])
logger = logging.getLogger("forty_patients_api.vitals")

ALL_STAFF_ROLES = (
    StaffRole.ADMINISTRATOR,
    StaffRole.DOCTOR,
    StaffRole.NURSE,
    StaffRole.INTAKE_STAFF,
)


@router.get(
    "/{patient_id}/vitals",
    response_model=list[VitalSignResponse],
    summary="List historical vital sign measurements for a patient",
)
def get_patient_vitals(
    patient_id: str,
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    items = queue_service.list_patient_vitals(db, patient_identifier=patient_id)
    return [VitalSignResponse.model_validate(item) for item in items]


@router.post(
    "/{patient_id}/vitals",
    response_model=VitalSignResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record vital signs observation (partial measurements allowed)",
)
def create_patient_vital(
    patient_id: str,
    payload: VitalSignCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    vital = queue_service.record_vital_signs(
        db,
        patient_identifier=patient_id,
        payload=payload,
        actor=current_staff,
        ip_address=client_ip,
    )
    patient_orm = patient_service.get_patient_by_identifier(db, patient_id)
    try:
        gemini_service.enqueue_background_ai_analysis(
            db,
            patient=patient_orm,
            actor=current_staff,
            background_tasks=background_tasks,
            trigger_reason="vitals_recorded",
            ip_address=client_ip,
        )
    except Exception as exc:
        logger.warning("Failed to queue background AI analysis after vitals for %s: %s", patient_id, exc)
    return VitalSignResponse.model_validate(vital)
