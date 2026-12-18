from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models.user import Staff
from backend.app.schemas.patient_schema import PatientResponse
from backend.app.schemas.vital_schema import (
    ClinicalPriorityAssignRequest,
    ReassessmentCreate,
    ReassessmentResponse,
    ReviewCategoryUpdateRequest,
)
from backend.app.security.authorization import StaffRole, require_roles
from backend.app.services import queue_service

router = APIRouter(prefix="/patients", tags=["Review Categories & Reassessments"])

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
PRIORITY_AUTHORISED_ROLES = (
    StaffRole.ADMINISTRATOR,
    StaffRole.DOCTOR,
)


@router.put(
    "/{patient_id}/priority",
    response_model=PatientResponse,
    summary="Assign or confirm staff-controlled clinical priority per institutional triage protocol (Doctor / Administrator only)",
)
def assign_clinical_priority(
    patient_id: str,
    payload: ClinicalPriorityAssignRequest,
    request: Request,
    current_staff: Staff = Depends(require_roles(*PRIORITY_AUTHORISED_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    return queue_service.assign_clinical_priority(
        db,
        patient_identifier=patient_id,
        payload=payload,
        actor=current_staff,
        ip_address=client_ip,
    )


@router.put(
    "/{patient_id}/review-category",
    response_model=PatientResponse,
    summary="Update staff review category with mandatory audit reason",
)
def update_review_category(
    patient_id: str,
    payload: ReviewCategoryUpdateRequest,
    request: Request,
    current_staff: Staff = Depends(require_roles(*CLINICAL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    return queue_service.update_review_category_with_reason(
        db,
        patient_identifier=patient_id,
        payload=payload,
        actor=current_staff,
        ip_address=client_ip,
    )


@router.get(
    "/{patient_id}/reassessments",
    summary="Get reassessment schedule status and history for a patient",
)
def get_patient_reassessments(
    patient_id: str,
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    result = queue_service.list_patient_reassessments(db, patient_identifier=patient_id)
    return {
        "patient_code": result["patient_code"],
        "schedule": result["schedule"],
        "items": [ReassessmentResponse.model_validate(r) for r in result["items"]],
    }


@router.post(
    "/{patient_id}/reassessments",
    response_model=ReassessmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Complete and acknowledge a reassessment check",
)
def create_patient_reassessment(
    patient_id: str,
    payload: ReassessmentCreate,
    request: Request,
    current_staff: Staff = Depends(require_roles(*CLINICAL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    reassessment = queue_service.record_reassessment(
        db,
        patient_identifier=patient_id,
        payload=payload,
        actor=current_staff,
        ip_address=client_ip,
    )
    return ReassessmentResponse.model_validate(reassessment)
