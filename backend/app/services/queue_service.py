from datetime import datetime, timedelta, timezone
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.config import get_settings
from backend.app.dependencies import DomainError
from backend.app.models.ai_summary import AISummary
from backend.app.models.notification import Notification
from backend.app.models.patient import Patient
from backend.app.models.user import Staff
from backend.app.models.vital_sign import Reassessment, VitalSign
from backend.app.safety.escalation import (
    AI_WARNING_RANK_MAP,
    INSTITUTIONAL_PRIORITY_PROTOCOLS,
    INSTITUTIONAL_REASSESSMENT_PROTOCOLS,
    PRIORITY_TO_CATEGORY,
    compute_reassessment_schedule,
    ensure_utc,
    evaluate_vital_parameters,
)
from backend.app.safety.missing_data import compute_missing_patient_fields
from backend.app.schemas.vital_schema import (
    ClinicalPriorityAssignRequest,
    ReassessmentCreate,
    ReviewCategoryUpdateRequest,
    VitalSignCreate,
)
from backend.app.services.audit_service import record_audit_event
from backend.app.services.patient_service import get_patient_by_identifier, to_patient_response


def create_notification_if_absent(
    db: Session,
    *,
    patient: Patient,
    notification_type: str,
    title: str,
    message: str,
    severity: str = "medium",
    commit: bool = False,
) -> Notification | None:
    """Create an unread notification if an identical unacknowledged alert does not already exist."""
    existing = db.scalar(
        select(Notification).where(
            Notification.patient_id == patient.id,
            Notification.notification_type == notification_type,
            Notification.acknowledged.is_(False),
        )
    )
    if existing is not None:
        return None

    notif = Notification(
        patient_id=patient.id,
        patient_code=patient.patient_code,
        notification_type=notification_type,
        title=title,
        message=message,
        severity=severity,
    )
    db.add(notif)
    if commit:
        db.commit()
        db.refresh(notif)
    else:
        db.flush()
    return notif


def record_vital_signs(
    db: Session,
    *,
    patient_identifier: str,
    payload: VitalSignCreate,
    actor: Staff,
    ip_address: str | None = None,
) -> VitalSign:
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    missing_params, flagged_params = evaluate_vital_parameters(payload)

    vital = VitalSign(
        patient_id=patient.id,
        recorded_by_staff_id=actor.id,
        recorded_by_name=actor.full_name,
        recorded_at=payload.recorded_at or datetime.now(timezone.utc),
        heart_rate=payload.heart_rate,
        systolic_bp=payload.systolic_bp,
        diastolic_bp=payload.diastolic_bp,
        respiratory_rate=payload.respiratory_rate,
        spo2=payload.spo2,
        temperature=payload.temperature,
        pain_score=payload.pain_score,
        consciousness=payload.consciousness or "Not assessed",
        notes=payload.notes,
        missing_parameters=missing_params,
        flagged_parameters=flagged_params,
    )
    db.add(vital)
    db.flush()

    if flagged_params:
        create_notification_if_absent(
            db,
            patient=patient,
            notification_type="VITAL_ALERT",
            title=f"Vital Observation Alert — {patient.patient_code}",
            message=(
                f"Parameters outside reference range: {', '.join(flagged_params)}. "
                f"Recorded by {actor.full_name}."
            ),
            severity="high",
            commit=False,
        )

    record_audit_event(
        db,
        event_type="VITAL_RECORDED",
        target_type="vital_sign",
        staff_id=actor.id,
        actor_username=actor.username,
        actor_role=actor.role,
        target_id=patient.patient_code,
        patient_id=patient.id,
        details={
            "vital_id": vital.id,
            "missing_parameters": missing_params,
            "flagged_parameters": flagged_params,
        },
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(vital)
    return vital


def list_patient_vitals(db: Session, *, patient_identifier: str) -> list[VitalSign]:
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    return list(
        db.scalars(
            select(VitalSign)
            .where(VitalSign.patient_id == patient.id)
            .order_by(VitalSign.recorded_at.desc(), VitalSign.id.desc())
        ).all()
    )


def assign_clinical_priority(
    db: Session,
    *,
    patient_identifier: str,
    payload: ClinicalPriorityAssignRequest,
    actor: Staff,
    ip_address: str | None = None,
):
    """Assign or update staff-approved clinical priority strictly per institutional protocol."""
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    now = datetime.now(timezone.utc)
    prev_priority = patient.clinical_priority or "Unassigned"
    prev_status = patient.review_status or "Awaiting Staff Assessment"

    patient.clinical_priority = payload.clinical_priority
    patient.priority_assigned_by_staff_id = actor.id
    patient.priority_assigned_by_name = actor.full_name
    patient.priority_assigned_at = now
    patient.priority_reason = payload.reason

    mapped_category = PRIORITY_TO_CATEGORY.get(payload.clinical_priority, "Needs review")
    patient.review_category = mapped_category

    if payload.review_status is not None:
        patient.review_status = payload.review_status
    elif payload.clinical_priority == "Unassigned":
        patient.review_status = "Awaiting Staff Assessment"
    elif patient.review_status == "Awaiting Staff Assessment":
        patient.review_status = "In Progress"

    if payload.assigned_staff_id is not None:
        exists = db.scalar(select(Staff.id).where(Staff.id == payload.assigned_staff_id))
        if exists is None:
            raise DomainError(
                status_code=404,
                code="STAFF_NOT_FOUND",
                message=f"Assigned staff member with id {payload.assigned_staff_id} was not found.",
            )
        patient.assigned_staff_id = payload.assigned_staff_id

    record_audit_event(
        db,
        event_type="CLINICAL_PRIORITY_ASSIGNED",
        target_type="patient",
        staff_id=actor.id,
        actor_username=actor.username,
        actor_role=actor.role,
        target_id=patient.patient_code,
        patient_id=patient.id,
        details={
            "changed_fields": {
                "clinical_priority": {"previous": prev_priority, "new": patient.clinical_priority},
                "review_status": {"previous": prev_status, "new": patient.review_status},
            },
            "reason": payload.reason,
        },
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(patient)
    return to_patient_response(patient)


def update_review_category_with_reason(
    db: Session,
    *,
    patient_identifier: str,
    payload: ReviewCategoryUpdateRequest,
    actor: Staff,
    ip_address: str | None = None,
):
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    prev_category = patient.review_category
    patient.review_category = payload.review_category

    record_audit_event(
        db,
        event_type="REVIEW_CATEGORY_UPDATED",
        target_type="patient",
        staff_id=actor.id,
        actor_username=actor.username,
        actor_role=actor.role,
        target_id=patient.patient_code,
        patient_id=patient.id,
        details={
            "changed_fields": {
                "review_category": {"previous": prev_category, "new": payload.review_category}
            },
            "reason": payload.reason,
        },
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(patient)
    return to_patient_response(patient)


def record_reassessment(
    db: Session,
    *,
    patient_identifier: str,
    payload: ReassessmentCreate,
    actor: Staff,
    ip_address: str | None = None,
) -> Reassessment:
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    now = datetime.now(timezone.utc)
    prev_category = patient.review_category
    new_category = payload.new_review_category or prev_category

    reassessment = Reassessment(
        patient_id=patient.id,
        staff_id=actor.id,
        staff_name=actor.full_name,
        outcome=payload.outcome,
        notes=payload.notes,
        previous_review_category=prev_category,
        new_review_category=new_category,
        acknowledged=True,
        completed_at=now,
    )
    db.add(reassessment)
    patient.last_reassessment_at = now
    patient.review_category = new_category

    # Acknowledge any open overdue reassessment alerts for this patient
    open_reassess_notifs = db.scalars(
        select(Notification).where(
            Notification.patient_id == patient.id,
            Notification.notification_type == "REASSESSMENT_OVERDUE",
            Notification.acknowledged.is_(False),
        )
    ).all()
    for notif in open_reassess_notifs:
        notif.acknowledged = True
        notif.acknowledged_by_staff_id = actor.id
        notif.acknowledged_by_name = actor.full_name
        notif.acknowledged_at = now

    record_audit_event(
        db,
        event_type="REASSESSMENT_COMPLETED",
        target_type="reassessment",
        staff_id=actor.id,
        actor_username=actor.username,
        actor_role=actor.role,
        target_id=patient.patient_code,
        patient_id=patient.id,
        details={
            "outcome": payload.outcome,
            "previous_review_category": prev_category,
            "new_review_category": new_category,
            "reason": payload.notes,
        },
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(reassessment)
    return reassessment


def list_patient_reassessments(db: Session, *, patient_identifier: str) -> dict:
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    items = list(
        db.scalars(
            select(Reassessment)
            .where(Reassessment.patient_id == patient.id)
            .order_by(Reassessment.completed_at.desc(), Reassessment.id.desc())
        ).all()
    )
    schedule = compute_reassessment_schedule(
        review_category=patient.review_category,
        arrival_time=patient.arrival_time,
        last_reassessment_at=patient.last_reassessment_at,
    )
    return {
        "patient_code": patient.patient_code,
        "schedule": schedule,
        "items": items,
    }


def sync_overdue_notifications(db: Session) -> None:
    """Ensure active overdue patients and incomplete records have persistent alerts."""
    now = datetime.now(timezone.utc)
    active_patients = db.scalars(
        select(Patient).where(Patient.is_archived.is_(False))
    ).all()

    created_any = False
    for patient in active_patients:
        schedule = compute_reassessment_schedule(
            review_category=patient.review_category,
            arrival_time=patient.arrival_time,
            last_reassessment_at=patient.last_reassessment_at,
            now=now,
        )
        if schedule["status"] == "overdue":
            n = create_notification_if_absent(
                db,
                patient=patient,
                notification_type="REASSESSMENT_OVERDUE",
                title=f"Reassessment Overdue — {patient.patient_code}",
                message=(
                    f"{patient.review_category} reassessment window ({schedule['interval_minutes']}m) "
                    f"exceeded ({schedule['label']})."
                ),
                severity="high" if patient.review_category == "Immediate review" else "medium",
                commit=False,
            )
            if n is not None:
                created_any = True

        missing = compute_missing_patient_fields(patient)
        if missing:
            n = create_notification_if_absent(
                db,
                patient=patient,
                notification_type="INCOMPLETE_RECORD",
                title=f"Incomplete Intake Record — {patient.patient_code}",
                message=f"{len(missing)} missing field(s): {', '.join(missing[:4])}.",
                severity="medium",
                commit=False,
            )
            if n is not None:
                created_any = True

    if created_any:
        db.commit()


def list_notifications(db: Session, *, acknowledged: bool | None = None) -> dict:
    sync_overdue_notifications(db)
    stmt = select(Notification)
    if acknowledged is not None:
        stmt = stmt.where(Notification.acknowledged.is_(acknowledged))
    items = list(
        db.scalars(
            stmt.order_by(Notification.acknowledged.asc(), Notification.created_at.desc(), Notification.id.desc())
        ).all()
    )
    unread_count = db.scalar(
        select(func.count(Notification.id)).where(Notification.acknowledged.is_(False))
    ) or 0
    return {"items": items, "unread_count": unread_count, "total": len(items)}


def acknowledge_notification(
    db: Session,
    *,
    notification_id: int,
    actor: Staff,
    ip_address: str | None = None,
) -> Notification:
    notif = db.scalar(select(Notification).where(Notification.id == notification_id))
    if notif is None:
        raise DomainError(
            status_code=404,
            code="NOTIFICATION_NOT_FOUND",
            message=f"Notification '{notification_id}' was not found.",
        )

    if not notif.acknowledged:
        notif.acknowledged = True
        notif.acknowledged_by_staff_id = actor.id
        notif.acknowledged_by_name = actor.full_name
        notif.acknowledged_at = datetime.now(timezone.utc)

        record_audit_event(
            db,
            event_type="NOTIFICATION_ACKNOWLEDGED",
            target_type="notification",
            staff_id=actor.id,
            actor_username=actor.username,
            actor_role=actor.role,
            target_id=notif.patient_code or str(notif.id),
            patient_id=notif.patient_id,
            details={
                "notification_id": notif.id,
                "notification_type": notif.notification_type,
                "severity": notif.severity,
                "title": notif.title,
                "reason": notif.message,
            },
            ip_address=ip_address,
            commit=False,
        )
        db.commit()
        db.refresh(notif)

    return notif


def acknowledge_all_notifications(
    db: Session,
    *,
    actor: Staff,
    ip_address: str | None = None,
) -> int:
    now = datetime.now(timezone.utc)
    unread = db.scalars(
        select(Notification).where(Notification.acknowledged.is_(False))
    ).all()
    for notif in unread:
        notif.acknowledged = True
        notif.acknowledged_by_staff_id = actor.id
        notif.acknowledged_by_name = actor.full_name
        notif.acknowledged_at = now

    if unread:
        record_audit_event(
            db,
            event_type="NOTIFICATIONS_ACKNOWLEDGED_ALL",
            target_type="notification",
            staff_id=actor.id,
            actor_username=actor.username,
            actor_role=actor.role,
            target_id="ALL",
            details={"count": len(unread)},
            ip_address=ip_address,
            commit=False,
        )
        db.commit()
    return len(unread)


def get_live_queue_snapshot(db: Session) -> dict:
    """Return active queue patients enriched with latest vitals, reassessment status, and KPI metrics."""
    now = datetime.now(timezone.utc)
    active_patients = db.scalars(
        select(Patient)
        .where(Patient.is_archived.is_(False))
        .order_by(Patient.arrival_time.desc(), Patient.id.desc())
    ).all()

    metrics = {
        "total_patients": len(active_patients),
        "awaiting_review": 0,
        "awaiting_assessment": 0,
        "under_review": 0,
        "immediate": 0,
        "urgent": 0,
        "reassessment_required": 0,
        "emergency_warnings": 0,
        "completed_records": 0,
        "incomplete_records": 0,
    }

    priority_rank_map = {
        entry["level"]: entry["rank"] for entry in INSTITUTIONAL_PRIORITY_PROTOCOLS
    }

    enriched_items = []
    for patient in active_patients:
        latest_vital = db.scalar(
            select(VitalSign)
            .where(VitalSign.patient_id == patient.id)
            .order_by(VitalSign.recorded_at.desc(), VitalSign.id.desc())
            .limit(1)
        )
        reassessments = db.scalars(
            select(Reassessment)
            .where(Reassessment.patient_id == patient.id)
            .order_by(Reassessment.completed_at.desc(), Reassessment.id.desc())
            .limit(10)
        ).all()
        latest_ai = db.scalar(
            select(AISummary)
            .where(AISummary.patient_id == patient.id)
            .order_by(AISummary.created_at.desc(), AISummary.id.desc())
            .limit(1)
        )

        schedule = compute_reassessment_schedule(
            review_category=patient.review_category,
            arrival_time=patient.arrival_time,
            last_reassessment_at=patient.last_reassessment_at,
            now=now,
        )
        missing = compute_missing_patient_fields(patient)

        clin_priority = patient.clinical_priority or "Unassigned"
        rev_status = patient.review_status or "Awaiting Staff Assessment"

        if patient.review_category == "Needs review":
            metrics["awaiting_review"] += 1
        if clin_priority == "Unassigned" or rev_status == "Awaiting Staff Assessment":
            metrics["awaiting_assessment"] += 1
        if rev_status in ("Staff Review Required", "In Progress"):
            metrics["under_review"] += 1
        if patient.review_category == "Immediate review" or clin_priority == "Priority 1 - Immediate":
            metrics["immediate"] += 1
        if patient.review_category == "Urgent review" or clin_priority == "Priority 2 - Urgent":
            metrics["urgent"] += 1
        if schedule["status"] in ("overdue", "due_soon") or rev_status == "Reassessment Due":
            metrics["reassessment_required"] += 1
        if (patient.ai_warning_category or "") == "Potential Emergency Warning":
            metrics["emergency_warnings"] += 1
        if rev_status == "Completed":
            metrics["completed_records"] += 1
        if missing or latest_vital is None or (latest_vital.missing_parameters):
            metrics["incomplete_records"] += 1

        patient_resp = to_patient_response(patient).model_dump()
        patient_resp["last_reassessment_at"] = patient.last_reassessment_at
        patient_resp["reassessment_schedule"] = schedule
        patient_resp["latest_vitals"] = (
            {
                "id": latest_vital.id,
                "recorded_at": latest_vital.recorded_at,
                "recorded_by_name": latest_vital.recorded_by_name,
                "heart_rate": latest_vital.heart_rate,
                "systolic_bp": latest_vital.systolic_bp,
                "diastolic_bp": latest_vital.diastolic_bp,
                "respiratory_rate": latest_vital.respiratory_rate,
                "spo2": latest_vital.spo2,
                "temperature": latest_vital.temperature,
                "pain_score": latest_vital.pain_score,
                "consciousness": latest_vital.consciousness,
                "notes": latest_vital.notes,
                "missing_parameters": latest_vital.missing_parameters,
                "flagged_parameters": latest_vital.flagged_parameters,
            }
            if latest_vital
            else None
        )
        patient_resp["latest_ai_summary"] = (
            {
                "id": latest_ai.id,
                "summary_text": latest_ai.summary_text,
                "documented_facts": latest_ai.documented_facts or [],
                "patient_reported_info": latest_ai.patient_reported_info or [],
                "missing_information": latest_ai.missing_information or [],
                "unclear_or_contradictory": latest_ai.unclear_or_contradictory or [],
                "ai_flags": latest_ai.ai_flags or [],
                "warning_category": latest_ai.warning_category or "AI Analysis Pending/Failed",
                "warning_reason": latest_ai.warning_reason,
                "warning_evidence": latest_ai.warning_evidence or [],
                "suggested_review_rank": latest_ai.suggested_review_rank,
                "job_status": latest_ai.job_status,
                "error_message": latest_ai.error_message,
                "status": latest_ai.status,
                "is_approved": latest_ai.is_approved,
                "version_number": latest_ai.version_number,
                "created_at": latest_ai.created_at,
                "updated_at": latest_ai.updated_at,
            }
            if latest_ai
            else None
        )
        patient_resp["reassessments"] = [
            {
                "id": r.id,
                "staff_name": r.staff_name,
                "outcome": r.outcome,
                "notes": r.notes,
                "previous_review_category": r.previous_review_category,
                "new_review_category": r.new_review_category,
                "completed_at": r.completed_at,
            }
            for r in reassessments
        ]
        enriched_items.append(patient_resp)

    # Compute advisory AI-suggested review position (NEVER overrides staff-assigned clinical priority)
    ai_ordered = sorted(
        enriched_items,
        key=lambda item: (
            1 if item.get("review_status") == "Completed" else 0,
            AI_WARNING_RANK_MAP.get(item.get("ai_warning_category") or "AI Analysis Pending/Failed", 4),
            (ensure_utc(item.get("arrival_time")) or datetime.now(timezone.utc)).timestamp(),
        ),
    )
    ai_pos_map = {item["patient_code"]: idx + 1 for idx, item in enumerate(ai_ordered)}
    for item in enriched_items:
        item["ai_suggested_position"] = ai_pos_map.get(item["patient_code"])

    # Sort default queue cleanly line-wise:
    # Confirmed Priority 1 -> Unassigned Emergency Warning -> Confirmed Priority 2 ->
    # Unassigned Urgent -> Confirmed Priority 3 -> Additional Assessment -> Confirmed Priority 4 / Normal -> Completed
    def _staff_queue_sort_key(item: dict):
        if item.get("review_status") == "Completed":
            tier = 99
        elif item.get("clinical_priority") in priority_rank_map:
            rank = priority_rank_map[item["clinical_priority"]]
            tier = rank * 10
        else:
            warn_cat = item.get("ai_warning_category") or "AI Analysis Pending/Failed"
            if warn_cat == "Potential Emergency Warning":
                tier = 15
            elif warn_cat == "Urgent Staff Review Suggested":
                tier = 25
            elif warn_cat == "Additional Assessment Required":
                tier = 35
            elif warn_cat == "No AI Warning Identified":
                tier = 45
            else:
                tier = 38
        arrival = ensure_utc(item.get("arrival_time")) or datetime.now(timezone.utc)
        return (tier, arrival.timestamp())

    enriched_items.sort(key=_staff_queue_sort_key)

    emergency_warnings = [
        item
        for item in ai_ordered
        if item.get("ai_warning_category") == "Potential Emergency Warning"
        and item.get("review_status") != "Completed"
    ]

    settings = get_settings()
    protocol_configured = settings.approved_protocol_configured
    protocol_notice = (
        f"Institutional protocol active: {settings.approved_protocol_name}. AI warnings remain documentation aids only."
        if protocol_configured
        else (
            "No institutionally validated hospital triage protocol is configured. "
            "AI warning outputs are documentation aids only and must not be treated as validated clinical triage."
        )
    )

    return {
        "metrics": metrics,
        "protocols": INSTITUTIONAL_REASSESSMENT_PROTOCOLS,
        "priority_protocols": INSTITUTIONAL_PRIORITY_PROTOCOLS,
        "approved_protocol_configured": protocol_configured,
        "approved_protocol_name": settings.approved_protocol_name,
        "protocol_notice": protocol_notice,
        "emergency_warnings": emergency_warnings,
        "items": enriched_items,
    }


def get_live_arrival_statistics(db: Session, *, window_minutes: int = 60) -> dict:
    """
    Compute live patient arrival counts across 10-minute intervals over the last window_minutes
    from persisted Patient records.
    """
    now = datetime.now(timezone.utc)
    start_time = now - timedelta(minutes=window_minutes)
    bucket_count = 6
    bucket_size = max(1, window_minutes // bucket_count)

    buckets = [
        {
            "window": f"{i * bucket_size:02d}–{(i + 1) * bucket_size:02d}m",
            "arrivals": 0,
            "immediate": 0,
            "urgent": 0,
            "routine": 0,
            "needsReview": 0,
        }
        for i in range(bucket_count)
    ]

    active_patients = db.scalars(
        select(Patient).where(Patient.is_archived.is_(False))
    ).all()

    total_in_window = 0
    for patient in active_patients:
        arr = ensure_utc(patient.arrival_time)
        if arr is None or arr < start_time or arr > now + timedelta(minutes=1):
            continue
        elapsed_from_start = max(0.0, (arr - start_time).total_seconds() / 60.0)
        idx = min(bucket_count - 1, int(elapsed_from_start // bucket_size))
        buckets[idx]["arrivals"] += 1
        total_in_window += 1

        if patient.review_category == "Immediate review":
            buckets[idx]["immediate"] += 1
        elif patient.review_category == "Urgent review":
            buckets[idx]["urgent"] += 1
        elif patient.review_category == "Routine review":
            buckets[idx]["routine"] += 1
        else:
            buckets[idx]["needsReview"] += 1

    return {
        "window_minutes": window_minutes,
        "total_arrivals": total_in_window,
        "total_active_patients": len(active_patients),
        "buckets": buckets,
        "generated_at": now.isoformat(),
    }
