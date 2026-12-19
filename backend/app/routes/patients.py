import logging
from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, status
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.dependencies import pagination_params
from backend.app.models.user import Staff
from backend.app.schemas.patient_schema import (
    PatientArchiveResponse,
    PatientCreate,
    PatientListResponse,
    PatientResponse,
    PatientUpdate,
)
from backend.app.security.authorization import StaffRole, require_roles
from backend.app.services import gemini_service, patient_service

router = APIRouter(prefix="/patients", tags=["Patients"])
logger = logging.getLogger("forty_patients_api.patients")

ALL_STAFF_ROLES = (
    StaffRole.ADMINISTRATOR,
    StaffRole.DOCTOR,
    StaffRole.NURSE,
    StaffRole.INTAKE_STAFF,
)


@router.get("", response_model=PatientListResponse, summary="List patients")
def get_patients(
    pagination: tuple[int, int] = Depends(pagination_params),
    search: str | None = Query(default=None, description="Search by code, name, or complaint"),
    review_category: str | None = Query(default=None, description="Filter by staff review category"),
    include_archived: bool = Query(default=False, description="Include archived patient records"),
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    page, page_size = pagination
    return patient_service.list_patients(
        db,
        page=page,
        page_size=page_size,
        search=search,
        review_category=review_category,
        include_archived=include_archived,
    )


@router.get("/{patient_id}", response_model=PatientResponse, summary="Get patient by ID or code")
def get_patient(
    patient_id: str,
    include_archived: bool = Query(default=False, description="Allow retrieving an archived record"),
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    patient = patient_service.get_patient_by_identifier(
        db, patient_id, include_archived=include_archived
    )
    return patient_service.to_patient_response(patient)


@router.post(
    "",
    response_model=PatientResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a patient (supports partial registration) and automatically trigger background AI analysis",
)
def create_patient(
    payload: PatientCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    created = patient_service.create_patient(
        db, payload, actor=current_staff, ip_address=client_ip
    )
    patient_orm = patient_service.get_patient_by_identifier(db, created.patient_code)
    try:
        gemini_service.enqueue_background_ai_analysis(
            db,
            patient=patient_orm,
            actor=current_staff,
            background_tasks=background_tasks,
            trigger_reason="patient_registered",
            ip_address=client_ip,
        )
    except Exception as exc:
        logger.warning("Failed to queue background AI analysis for %s: %s", created.patient_code, exc)
    return patient_service.to_patient_response(patient_orm)


@router.put("/{patient_id}", response_model=PatientResponse, summary="Update patient record")
def update_patient(
    patient_id: str,
    payload: PatientUpdate,
    request: Request,
    background_tasks: BackgroundTasks,
    current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    update_data = payload.model_dump(exclude_unset=True)
    updated = patient_service.update_patient(
        db, patient_id, payload, actor=current_staff, ip_address=client_ip
    )
    relevant_changes = patient_service.get_changed_relevant_ai_fields(update_data)
    if relevant_changes:
        patient_orm = patient_service.get_patient_by_identifier(db, updated.patient_code)
        try:
            gemini_service.enqueue_background_ai_analysis(
                db,
                patient=patient_orm,
                actor=current_staff,
                background_tasks=background_tasks,
                trigger_reason="patient_updated",
                ip_address=client_ip,
            )
        except Exception as exc:
            logger.warning("Failed to queue background AI reanalysis for %s: %s", updated.patient_code, exc)
        return patient_service.to_patient_response(patient_orm)
    return updated


@router.delete(
    "/{patient_id}",
    response_model=PatientArchiveResponse,
    summary="Archive (soft-deactivate) a patient record",
)
def archive_patient(
    patient_id: str,
    request: Request,
    reason: str = Query(
        default="Archived via API request",
        min_length=3,
        max_length=500,
        description="Operational reason for archiving this patient record",
    ),
    current_staff: Staff = Depends(require_roles(StaffRole.ADMINISTRATOR, StaffRole.DOCTOR)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    archived = patient_service.archive_patient(
        db, patient_id, reason=reason, actor=current_staff, ip_address=client_ip
    )
    return PatientArchiveResponse(
        id=archived.id,
        patient_code=archived.patient_code,
        is_archived=archived.is_archived,
        archived_at=archived.archived_at,
        archive_reason=archived.archive_reason or reason,
        message=f"Patient {archived.patient_code} archived safely without irreversible deletion.",
    )
