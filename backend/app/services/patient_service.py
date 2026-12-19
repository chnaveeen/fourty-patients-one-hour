from datetime import datetime, timezone
import math
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.dependencies import DomainError
from backend.app.models.patient import Patient
from backend.app.models.user import Staff
from backend.app.models.vital_sign import VitalSign
from backend.app.safety.escalation import evaluate_vital_parameters
from backend.app.safety.missing_data import compute_missing_patient_fields
from backend.app.schemas.patient_schema import PatientCreate, PatientResponse, PatientUpdate
from backend.app.services.audit_service import record_audit_event

RELEVANT_AI_FIELDS = frozenset(
    {
        "age",
        "sex",
        "chief_complaint",
        "onset_duration",
        "symptoms",
        "medical_history",
        "additional_observations",
        "allergies",
        "allergy_status",
        "current_medications",
        "medication_status",
    }
)


def to_patient_response(patient: Patient) -> PatientResponse:
    """Serialize a Patient ORM model with explicit missing-field warnings."""
    return PatientResponse(
        id=patient.id,
        patient_code=patient.patient_code,
        full_name=patient.full_name,
        age=patient.age,
        sex=patient.sex,
        contact_info=patient.contact_info,
        arrival_time=patient.arrival_time,
        chief_complaint=patient.chief_complaint,
        onset_duration=patient.onset_duration,
        symptoms=patient.symptoms or [],
        medical_history=patient.medical_history,
        additional_observations=patient.additional_observations,
        allergies=patient.allergies or [],
        allergy_status=patient.allergy_status,
        current_medications=patient.current_medications or [],
        medication_status=patient.medication_status,
        review_category=patient.review_category,
        clinical_priority=patient.clinical_priority or "Unassigned",
        priority_assigned_by_staff_id=patient.priority_assigned_by_staff_id,
        priority_assigned_by_name=patient.priority_assigned_by_name,
        priority_assigned_at=patient.priority_assigned_at,
        priority_reason=patient.priority_reason,
        review_status=patient.review_status or "Awaiting Staff Assessment",
        ai_status=patient.ai_status or "Pending",
        ai_flags=patient.ai_flags or [],
        ai_warning_category=patient.ai_warning_category or "AI Analysis Pending/Failed",
        ai_warning_reason=patient.ai_warning_reason,
        ai_warning_evidence=patient.ai_warning_evidence or [],
        ai_suggested_rank=patient.ai_suggested_rank,
        assigned_staff_id=patient.assigned_staff_id,
        last_reassessment_at=patient.last_reassessment_at,
        missing_fields=compute_missing_patient_fields(patient),
        is_archived=patient.is_archived,
        archived_at=patient.archived_at,
        archive_reason=patient.archive_reason,
        created_at=patient.created_at,
        updated_at=patient.updated_at,
    )


def _generate_patient_code(db: Session) -> str:
    max_id = db.scalar(select(func.max(Patient.id))) or 0
    candidate = f"PT-{1001 + max_id}"
    while db.scalar(select(Patient.id).where(Patient.patient_code == candidate)) is not None:
        max_id += 1
        candidate = f"PT-{1001 + max_id}"
    return candidate


def _ensure_staff_exists(db: Session, staff_id: int | None) -> None:
    if staff_id is None:
        return
    exists = db.scalar(select(Staff.id).where(Staff.id == staff_id))
    if exists is None:
        raise DomainError(
            status_code=404,
            code="STAFF_NOT_FOUND",
            message=f"Assigned staff member with id {staff_id} was not found.",
        )


def get_patient_by_identifier(
    db: Session, patient_identifier: str, include_archived: bool = False
) -> Patient:
    """Look up a patient by string patient_code first, then numeric primary key."""
    cleaned = patient_identifier.strip()
    code_stmt = select(Patient).where(Patient.patient_code == cleaned)
    if not include_archived:
        code_stmt = code_stmt.where(Patient.is_archived.is_(False))
    patient = db.scalar(code_stmt)

    if patient is None and cleaned.isdigit():
        id_stmt = select(Patient).where(Patient.id == int(cleaned))
        if not include_archived:
            id_stmt = id_stmt.where(Patient.is_archived.is_(False))
        patient = db.scalar(id_stmt)

    if patient is None:
        raise DomainError(
            status_code=404,
            code="PATIENT_NOT_FOUND",
            message=f"Patient '{patient_identifier}' was not found.",
        )
    return patient


def list_patients(
    db: Session,
    *,
    page: int = 1,
    page_size: int = 20,
    search: str | None = None,
    review_category: str | None = None,
    include_archived: bool = False,
) -> dict:
    stmt = select(Patient)
    count_stmt = select(func.count(Patient.id))

    if not include_archived:
        stmt = stmt.where(Patient.is_archived.is_(False))
        count_stmt = count_stmt.where(Patient.is_archived.is_(False))

    if review_category:
        stmt = stmt.where(Patient.review_category == review_category)
        count_stmt = count_stmt.where(Patient.review_category == review_category)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        search_filter = or_(
            Patient.patient_code.ilike(pattern),
            Patient.full_name.ilike(pattern),
            Patient.chief_complaint.ilike(pattern),
        )
        stmt = stmt.where(search_filter)
        count_stmt = count_stmt.where(search_filter)

    total = db.scalar(count_stmt) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size

    rows = db.scalars(
        stmt.order_by(Patient.arrival_time.desc(), Patient.id.desc())
        .offset(offset)
        .limit(page_size)
    ).all()

    return {
        "items": [to_patient_response(p) for p in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def create_patient(
    db: Session,
    payload: PatientCreate,
    *,
    actor: Staff | None = None,
    ip_address: str | None = None,
) -> PatientResponse:
    _ensure_staff_exists(db, payload.assigned_staff_id)

    patient_code = payload.patient_code or _generate_patient_code(db)
    existing = db.scalar(select(Patient.id).where(Patient.patient_code == patient_code))
    if existing is not None:
        if payload.patient_code:
            raise DomainError(
                status_code=409,
                code="PATIENT_CODE_CONFLICT",
                message=f"Patient code '{patient_code}' already exists.",
            )
        patient_code = _generate_patient_code(db)

    patient = Patient(
        patient_code=patient_code,
        full_name=payload.full_name,
        age=payload.age,
        sex=payload.sex,
        contact_info=payload.contact_info,
        arrival_time=payload.arrival_time or datetime.now(timezone.utc),
        chief_complaint=payload.chief_complaint,
        onset_duration=payload.onset_duration,
        symptoms=payload.symptoms,
        medical_history=payload.medical_history,
        additional_observations=payload.additional_observations,
        allergies=payload.allergies,
        allergy_status=payload.allergy_status or "not_assessed",
        current_medications=payload.current_medications,
        medication_status=payload.medication_status or "not_assessed",
        review_category=payload.review_category,
        clinical_priority=payload.clinical_priority or "Unassigned",
        review_status=payload.review_status or "Awaiting Staff Assessment",
        ai_status="Pending",
        ai_flags=[],
        ai_warning_category="AI Analysis Pending/Failed",
        ai_warning_reason=None,
        ai_warning_evidence=[],
        ai_suggested_rank=4,
        assigned_staff_id=payload.assigned_staff_id,
    )
    db.add(patient)
    db.flush()

    # Record initial baseline vital signs if supplied during registration
    has_initial_vital = any(
        getattr(payload, field, None) is not None
        for field in (
            "heart_rate",
            "systolic_bp",
            "diastolic_bp",
            "respiratory_rate",
            "spo2",
            "temperature",
            "pain_score",
        )
    )
    if has_initial_vital:
        missing_params, flagged_params = evaluate_vital_parameters(payload)
        vital = VitalSign(
            patient_id=patient.id,
            recorded_by_staff_id=actor.id if actor else None,
            recorded_by_name=actor.full_name if actor else "Intake Staff",
            recorded_at=payload.observation_time or datetime.now(timezone.utc),
            heart_rate=payload.heart_rate,
            systolic_bp=payload.systolic_bp,
            diastolic_bp=payload.diastolic_bp,
            respiratory_rate=payload.respiratory_rate,
            spo2=payload.spo2,
            temperature=payload.temperature,
            pain_score=payload.pain_score,
            consciousness=payload.consciousness or "Alert",
            notes=payload.observation_notes,
            missing_parameters=missing_params,
            flagged_parameters=flagged_params,
        )
        db.add(vital)
        db.flush()

    missing = compute_missing_patient_fields(patient)
    record_audit_event(
        db,
        event_type="PATIENT_CREATED",
        target_type="patient",
        staff_id=actor.id if actor else None,
        actor_username=actor.username if actor else None,
        actor_role=actor.role if actor else None,
        target_id=patient.patient_code,
        patient_id=patient.id,
        details={
            "review_category": patient.review_category,
            "missing_fields_count": len(missing),
        },
        ip_address=ip_address,
        commit=False,
    )

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if payload.patient_code:
            raise DomainError(
                status_code=409,
                code="PATIENT_CODE_CONFLICT",
                message=f"Patient code '{patient_code}' already exists.",
            ) from exc
        raise
    db.refresh(patient)
    return to_patient_response(patient)


def get_changed_relevant_ai_fields(update_data: dict) -> list[str]:
    return [k for k in update_data.keys() if k in RELEVANT_AI_FIELDS]


def update_patient(
    db: Session,
    patient_identifier: str,
    payload: PatientUpdate,
    *,
    actor: Staff | None = None,
    ip_address: str | None = None,
) -> PatientResponse:
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    update_data = payload.model_dump(exclude_unset=True)

    if "assigned_staff_id" in update_data:
        _ensure_staff_exists(db, update_data["assigned_staff_id"])

    changed_fields: dict[str, dict[str, object]] = {}
    for field, value in update_data.items():
        prev_value = getattr(patient, field)
        if prev_value != value:
            changed_fields[field] = {
                "previous": prev_value.isoformat() if hasattr(prev_value, "isoformat") else prev_value,
                "new": value.isoformat() if hasattr(value, "isoformat") else value,
            }
        setattr(patient, field, value)

    if patient.allergy_status == "recorded" and not patient.allergies:
        raise DomainError(
            status_code=422,
            code="INVALID_ALLERGY_STATE",
            message="Allergies list cannot be empty when allergy_status is 'recorded'.",
        )
    if patient.medication_status == "recorded" and not patient.current_medications:
        raise DomainError(
            status_code=422,
            code="INVALID_MEDICATION_STATE",
            message="Current medications list cannot be empty when medication_status is 'recorded'.",
        )

    if changed_fields:
        record_audit_event(
            db,
            event_type="PATIENT_UPDATED",
            target_type="patient",
            staff_id=actor.id if actor else None,
            actor_username=actor.username if actor else None,
            actor_role=actor.role if actor else None,
            target_id=patient.patient_code,
            patient_id=patient.id,
            details={"changed_fields": changed_fields},
            ip_address=ip_address,
            commit=False,
        )

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if payload.patient_code:
            raise DomainError(
                status_code=409,
                code="PATIENT_CODE_CONFLICT",
                message=f"Patient code '{patient_code}' already exists.",
            ) from exc
        raise
    db.refresh(patient)
    return to_patient_response(patient)


def get_changed_relevant_ai_fields(update_data: dict) -> list[str]:
    return [k for k in update_data.keys() if k in RELEVANT_AI_FIELDS]


def archive_patient(
    db: Session,
    patient_identifier: str,
    reason: str = "Archived via API request",
    *,
    actor: Staff | None = None,
    ip_address: str | None = None,
) -> Patient:
    """Controlled archival/deactivation preserving clinical record integrity."""
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=True)
    if patient.is_archived:
        raise DomainError(
            status_code=409,
            code="PATIENT_ALREADY_ARCHIVED",
            message=f"Patient '{patient.patient_code}' is already archived.",
        )

    clean_reason = reason.strip() if reason and reason.strip() else "Archived via API request"
    patient.is_archived = True
    patient.archived_at = datetime.now(timezone.utc)
    patient.archive_reason = clean_reason

    record_audit_event(
        db,
        event_type="PATIENT_ARCHIVED",
        target_type="patient",
        staff_id=actor.id if actor else None,
        actor_username=actor.username if actor else None,
        actor_role=actor.role if actor else None,
        target_id=patient.patient_code,
        patient_id=patient.id,
        details={"reason": clean_reason},
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(patient)
    return patient
