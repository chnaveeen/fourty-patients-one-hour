from datetime import datetime
from typing import Any
from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models.user import Staff
from backend.app.security.authorization import StaffRole, require_roles
from backend.app.services import gemini_service

router = APIRouter(prefix="/ai", tags=["Gemini AI Intake Support"])

ALL_STAFF_ROLES = (
    StaffRole.ADMINISTRATOR,
    StaffRole.DOCTOR,
    StaffRole.NURSE,
    StaffRole.INTAKE_STAFF,
)

CLINICAL_APPROVER_ROLES = (
    StaffRole.ADMINISTRATOR,
    StaffRole.DOCTOR,
    StaffRole.NURSE,
)


class SummarizeIntakeRequest(BaseModel):
    raw_notes: str | None = Field(
        default=None,
        max_length=5000,
        description="Optional free-text intake notes to summarise alongside documented patient fields",
    )
    source_language: str = Field(default="en", min_length=2, max_length=32)


class EditAISummaryRequest(BaseModel):
    summary_text: str | None = Field(default=None, min_length=1, max_length=8000)
    structured_extraction: dict[str, Any] | None = None
    translated_summary: str | None = Field(default=None, max_length=8000)


class TranslateAISummaryRequest(BaseModel):
    target_language: str = Field(..., min_length=2, max_length=32)


class ApproveAISummaryRequest(BaseModel):
    approved: bool = True
    review_notes: str | None = Field(default=None, max_length=1000)


class AISummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: int
    summary_text: str
    structured_extraction: dict[str, Any]
    documented_facts: list[str] = Field(default_factory=list)
    patient_reported_info: list[str] = Field(default_factory=list)
    missing_information: list[str]
    unclear_or_contradictory: list[str] = Field(default_factory=list)
    ai_flags: list[str] = Field(default_factory=list)
    warning_category: str = "AI Analysis Pending/Failed"
    warning_reason: str | None = None
    warning_evidence: list[str] = Field(default_factory=list)
    suggested_review_rank: int | None = None
    source_language: str
    target_language: str | None
    translated_summary: str | None
    model_name: str
    safety_disclaimer: str
    job_status: str = "Completed"
    error_message: str | None = None
    version_number: int = 1
    status: str
    is_approved: bool
    created_by_staff_id: int | None
    edited_by_staff_id: int | None
    edited_at: datetime | None
    approved_by_staff_id: int | None
    approved_at: datetime | None
    staff_review_notes: str | None
    created_at: datetime
    updated_at: datetime


@router.post(
    "/patients/{patient_id}/summarize",
    response_model=AISummaryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate draft AI intake summary, structured extraction, and missing-data report",
)
def summarize_patient_intake(
    patient_id: str,
    payload: SummarizeIntakeRequest,
    request: Request,
    current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    summary = gemini_service.generate_intake_summary(
        db,
        patient_identifier=patient_id,
        raw_notes=payload.raw_notes,
        source_language=payload.source_language,
        actor=current_staff,
        ip_address=client_ip,
    )
    return AISummaryResponse.model_validate(summary)


@router.post(
    "/patients/{patient_id}/retry",
    response_model=AISummaryResponse,
    summary="Retry Gemini analysis only when the previous background analysis failed",
)
def retry_patient_analysis(
    patient_id: str,
    request: Request,
    current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    summary = gemini_service.retry_failed_ai_analysis(
        db,
        patient_identifier=patient_id,
        actor=current_staff,
        ip_address=client_ip,
    )
    return AISummaryResponse.model_validate(summary)


@router.get(
    "/patients/{patient_id}/summaries",
    response_model=list[AISummaryResponse],
    summary="List AI intake summaries for a patient",
)
def list_patient_summaries(
    patient_id: str,
    approved_only: bool = Query(default=False, description="Return only staff-approved summaries"),
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    items = gemini_service.list_patient_ai_summaries(
        db, patient_identifier=patient_id, approved_only=approved_only
    )
    return [AISummaryResponse.model_validate(item) for item in items]


@router.get(
    "/summaries/{summary_id}",
    response_model=AISummaryResponse,
    summary="Retrieve a specific AI intake summary",
)
def get_summary(
    summary_id: int,
    _current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    summary = gemini_service.get_ai_summary(db, summary_id)
    return AISummaryResponse.model_validate(summary)


@router.put(
    "/summaries/{summary_id}",
    response_model=AISummaryResponse,
    summary="Edit AI-generated draft documentation (resets approval until confirmed)",
)
def edit_summary_draft(
    summary_id: int,
    payload: EditAISummaryRequest,
    request: Request,
    current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    summary = gemini_service.update_ai_summary_draft(
        db,
        summary_id=summary_id,
        summary_text=payload.summary_text,
        structured_extraction=payload.structured_extraction,
        translated_summary=payload.translated_summary,
        actor=current_staff,
        ip_address=client_ip,
    )
    return AISummaryResponse.model_validate(summary)


@router.post(
    "/summaries/{summary_id}/translate",
    response_model=AISummaryResponse,
    summary="Translate AI intake summary into a target language",
)
def translate_summary(
    summary_id: int,
    payload: TranslateAISummaryRequest,
    request: Request,
    current_staff: Staff = Depends(require_roles(*ALL_STAFF_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    summary = gemini_service.translate_ai_summary(
        db,
        summary_id=summary_id,
        target_language=payload.target_language,
        actor=current_staff,
        ip_address=client_ip,
    )
    return AISummaryResponse.model_validate(summary)


@router.post(
    "/summaries/{summary_id}/approve",
    response_model=AISummaryResponse,
    summary="Approve or reject AI-generated documentation (Administrator, Doctor, Nurse only)",
)
def approve_summary(
    summary_id: int,
    payload: ApproveAISummaryRequest,
    request: Request,
    current_staff: Staff = Depends(require_roles(*CLINICAL_APPROVER_ROLES)),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    summary = gemini_service.review_ai_summary(
        db,
        summary_id=summary_id,
        approved=payload.approved,
        review_notes=payload.review_notes,
        actor=current_staff,
        ip_address=client_ip,
    )
    return AISummaryResponse.model_validate(summary)
