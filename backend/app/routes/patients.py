from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.dependencies import pagination_params
from backend.app.schemas.patient_schema import (
    PatientArchiveResponse,
    PatientCreate,
    PatientListResponse,
    PatientResponse,
    PatientUpdate,
)
from backend.app.services import patient_service

router = APIRouter(prefix="/patients", tags=["Patients"])


@router.get("", response_model=PatientListResponse, summary="List patients")
def get_patients(
    pagination: tuple[int, int] = Depends(pagination_params),
    search: str | None = Query(default=None, description="Search by code, name, or complaint"),
    review_category: str | None = Query(default=None, description="Filter by staff review category"),
    include_archived: bool = Query(default=False, description="Include archived patient records"),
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
    summary="Register a patient (supports partial registration)",
)
def create_patient(
    payload: PatientCreate,
    db: Session = Depends(get_db),
):
    return patient_service.create_patient(db, payload)


@router.put("/{patient_id}", response_model=PatientResponse, summary="Update patient record")
def update_patient(
    patient_id: str,
    payload: PatientUpdate,
    db: Session = Depends(get_db),
):
    return patient_service.update_patient(db, patient_id, payload)


@router.delete(
    "/{patient_id}",
    response_model=PatientArchiveResponse,
    summary="Archive (soft-deactivate) a patient record",
)
def archive_patient(
    patient_id: str,
    reason: str = Query(
        default="Archived via API request",
        min_length=3,
        max_length=500,
        description="Operational reason for archiving this patient record",
    ),
    db: Session = Depends(get_db),
):
    archived = patient_service.archive_patient(db, patient_id, reason=reason)
    return PatientArchiveResponse(
        id=archived.id,
        patient_code=archived.patient_code,
        is_archived=archived.is_archived,
        archived_at=archived.archived_at,
        archive_reason=archived.archive_reason or reason,
        message=f"Patient {archived.patient_code} archived safely without irreversible deletion.",
    )
