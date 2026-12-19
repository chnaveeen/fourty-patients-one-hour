from datetime import datetime, timezone
import json
import logging
import threading
import time
from typing import Any
from fastapi import BackgroundTasks
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
import httpx
try:
    import requests
except ImportError:
    requests = None
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from backend.app.config import get_settings
from backend.app.dependencies import DomainError
from backend.app.models.ai_summary import AISummary
from backend.app.models.patient import Patient
from backend.app.models.user import Staff
from backend.app.models.vital_sign import VitalSign
from backend.app.safety.escalation import (
    AI_WARNING_RANK_MAP,
    evaluate_documented_warning_signs,
)
from backend.app.safety.missing_data import compute_missing_patient_fields
from backend.app.safety.protocol_adapter import (
    AI_SAFETY_DISCLAIMER,
    merge_missing_information,
    normalize_warning_category,
    pick_stricter_warning,
    redact_identifiable_fields,
    sanitize_analysis_items,
    sanitize_structured_extraction,
)
from backend.app.services.audit_service import record_audit_event
from backend.app.services.patient_service import get_patient_by_identifier
from backend.app.services.queue_service import create_notification_if_absent

logger = logging.getLogger("forty_patients_api.gemini")

_IN_FLIGHT_LOCK = threading.Lock()
_IN_FLIGHT_PATIENTS: set[int] = set()

AI_TEMPORARY_UNAVAILABLE_MSG = (
    "AI analysis is temporarily unavailable. Staff can continue patient assessment."
)

INTAKE_SYSTEM_INSTRUCTION = (
    "You are a hospital administrative intake documentation and warning-recognition assistant. "
    "Analyse ONLY the de-identified documented patient information provided across chief complaint, "
    "symptoms, onset/duration, available vital signs, documented changes in condition, medical history, "
    "allergies, medications, and observation notes. "
    "STRICT SAFETY RULES: "
    "1. Do NOT diagnose conditions, confirm a clinical emergency diagnosis, or suggest differential diagnoses. "
    "2. Do NOT prescribe or recommend medications or clinical treatments. "
    "3. Do NOT assign clinical urgency, confirm triage priority, replace clinical assessment, or override approved protocols. "
    "4. Do NOT treat missing or unassessed information as negative or normal; explicitly list missing details. "
    "5. A lack of warning signs does NOT mean the patient is clinically safe or non-urgent. "
    "6. Do NOT invent information or emergency thresholds; rely strictly on documented facts and validated rules. "
    "Return valid JSON only with keys: "
    "summary_text (string), "
    "warning_category (one of exactly: 'Potential Emergency Warning', 'Urgent Staff Review Suggested', 'Additional Assessment Required', 'No AI Warning Identified'), "
    "warning_reason (short factual sentence explaining the documented basis for the warning_category), "
    "warning_evidence (array of specific documented observations/facts supporting the warning), "
    "documented_facts (array of short strings strictly from recorded intake/vitals fields), "
    "patient_reported_info (array of short strings explicitly reported by patient/carer), "
    "missing_information (array of short strings), "
    "unclear_or_contradictory (array of short strings highlighting vague or conflicting notes), "
    "ai_flags (array of short neutral strings noting documented findings warranting prompt staff review), "
    "structured_extraction (object with keys: documented_symptoms, onset_and_duration, "
    "documented_history, documented_allergies, documented_medications, additional_context)."
)

TRANSLATION_SYSTEM_INSTRUCTION = (
    "You are a clinical intake documentation translator. "
    "Translate the provided intake summary accurately into the requested target language. "
    "Do NOT add diagnoses, treatment advice, clinical urgency, or priority labels. "
    "Preserve all statements about missing or unrecorded information faithfully. "
    "Return ONLY the translated text."
)


def get_genai_client() -> genai.Client:
    """Create a Google GenAI SDK client using backend-only environment configuration."""
    settings = get_settings()
    if not settings.gemini_api_key or not settings.gemini_api_key.strip():
        raise DomainError(
            status_code=503,
            code="AI_NOT_CONFIGURED",
            message="Gemini AI integration is not configured on this server.",
        )
    return genai.Client(
        api_key=settings.gemini_api_key.strip(),
        http_options=types.HttpOptions(timeout=15000),
    )


def _map_genai_exception(exc: Exception, operation: str) -> DomainError:
    """Map Gemini SDK, quota, auth, and network errors to sanitized HTTP responses."""
    if isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", None)
        raw_json = getattr(exc, "response_json", None)
        raw_str = json.dumps(raw_json) if isinstance(raw_json, dict) else str(exc)
        upper_msg = raw_str.upper()

        if code == 429 or "RESOURCE_EXHAUSTED" in upper_msg or "QUOTA" in upper_msg:
            return DomainError(
                status_code=429,
                code="AI_QUOTA_EXCEEDED",
                message="Gemini API quota or rate limit exceeded. Please retry later.",
            )
        if code in (401, 403) or "API_KEY_INVALID" in upper_msg or "API KEY NOT VALID" in upper_msg:
            return DomainError(
                status_code=502,
                code="AI_AUTH_ERROR",
                message="Gemini API authentication failed. Check server-side GEMINI_API_KEY configuration.",
            )
        if code == 503 or "UNAVAILABLE" in upper_msg:
            return DomainError(
                status_code=503,
                code="AI_PROVIDER_UNAVAILABLE",
                message="Gemini service is temporarily unavailable due to high demand. Please retry shortly.",
            )
        return DomainError(
            status_code=502,
            code="AI_PROVIDER_ERROR",
            message=f"Gemini API returned an error during {operation}.",
        )

    network_errors: tuple[type[BaseException], ...] = (
        ConnectionError,
        TimeoutError,
        OSError,
        httpx.HTTPError,
    )
    if requests is not None:
        network_errors = (*network_errors, requests.RequestException)

    if isinstance(exc, network_errors):
        return DomainError(
            status_code=503,
            code="AI_NETWORK_ERROR",
            message=f"Network failure while contacting Gemini service during {operation}.",
        )

    return DomainError(
        status_code=502,
        code="AI_PROVIDER_ERROR",
        message=f"Failed to complete {operation} via Gemini service.",
    )


def _call_generate_content(client: Any, *, model: str, contents: str, config: Any) -> Any:
    """Invoke Gemini generate_content with bounded retry on transient 503 ServerError."""
    max_attempts = 3
    for attempt in range(1, max_attempts + 1):
        try:
            return client.models.generate_content(
                model=model,
                contents=contents,
                config=config,
            )
        except genai_errors.ServerError as exc:
            if getattr(exc, "code", None) == 503 and attempt < max_attempts:
                time.sleep(1.5 * attempt)
                continue
            raise


def _extract_json_payload(raw_text: str) -> dict[str, Any]:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise DomainError(
            status_code=502,
            code="AI_RESPONSE_INVALID",
            message="Gemini returned a non-JSON response for intake summarisation.",
        ) from exc

    if not isinstance(parsed, dict) or not str(parsed.get("summary_text", "")).strip():
        raise DomainError(
            status_code=502,
            code="AI_RESPONSE_INVALID",
            message="Gemini response is missing required summary_text content.",
        )
    return parsed


def generate_intake_summary(
    db: Session,
    *,
    patient_identifier: str,
    raw_notes: str | None = None,
    source_language: str = "en",
    actor: Staff,
    ip_address: str | None = None,
    genai_client: Any | None = None,
) -> AISummary:
    """
    Generate an unapproved draft AI intake summary, structured extraction,
    and missing-information report for a synthetic patient record.
    """
    settings = get_settings()
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    deterministic_missing = compute_missing_patient_fields(patient)

    recent_vitals = list(
        db.scalars(
            select(VitalSign)
            .where(VitalSign.patient_id == patient.id)
            .order_by(VitalSign.recorded_at.desc(), VitalSign.id.desc())
            .limit(3)
        ).all()
    )
    latest_vital = recent_vitals[0] if recent_vitals else None

    combined_notes = raw_notes
    if not combined_notes and patient.additional_observations:
        combined_notes = patient.additional_observations
    deidentified_notes = redact_identifiable_fields(combined_notes, patient)
    deidentified_complaint = redact_identifiable_fields(patient.chief_complaint, patient) or patient.chief_complaint
    deidentified_history = redact_identifiable_fields(patient.medical_history, patient)

    vitals_history_ctx = [
        {
            "recorded_at": v.recorded_at.isoformat() if v.recorded_at else None,
            "heart_rate": v.heart_rate,
            "systolic_bp": v.systolic_bp,
            "diastolic_bp": v.diastolic_bp,
            "respiratory_rate": v.respiratory_rate,
            "spo2": v.spo2,
            "temperature": v.temperature,
            "pain_score": v.pain_score,
            "consciousness": v.consciousness,
            "flagged_parameters": v.flagged_parameters or [],
            "missing_parameters": v.missing_parameters or [],
        }
        for v in recent_vitals
    ]
    vitals_context = vitals_history_ctx[0] if vitals_history_ctx else None

    intake_context = {
        "patient_code": patient.patient_code,
        "age": patient.age if patient.age is not None else "NOT RECORDED",
        "sex": patient.sex or "NOT RECORDED",
        "chief_complaint": deidentified_complaint,
        "onset_and_duration": patient.onset_duration or "NOT RECORDED",
        "symptoms": patient.symptoms or [],
        "medical_history": deidentified_history or "NOT RECORDED",
        "allergy_status": patient.allergy_status,
        "allergies": patient.allergies or [],
        "medication_status": patient.medication_status,
        "current_medications": patient.current_medications or [],
        "latest_vitals": vitals_context or "NOT RECORDED",
        "recent_vitals_history": vitals_history_ctx,
        "source_language": source_language,
        "additional_intake_notes": deidentified_notes,
        "known_missing_fields": deterministic_missing,
    }

    prompt = (
        "Analyse documented intake facts, vital observations, and documented changes in condition "
        "from the following de-identified patient intake payload. "
        "Classify warning_category using validated documentation warning categories, cite warning_evidence, "
        "and distinguish documented_facts, patient_reported_info, missing_information, unclear_or_contradictory, and ai_flags. "
        "Do not infer unrecorded values as normal and never assign clinical priority or diagnosis.\n\n"
        f"{json.dumps(intake_context, ensure_ascii=False)}"
    )

    client = genai_client or get_genai_client()
    try:
        response = _call_generate_content(
            client,
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=INTAKE_SYSTEM_INSTRUCTION,
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
    except DomainError:
        raise
    except Exception as exc:
        logger.warning("Gemini SDK generate_content failed (%s): %s", type(exc).__name__, exc)
        raise _map_genai_exception(exc, "intake summarisation") from exc

    parsed = _extract_json_payload(getattr(response, "text", "") or "")
    sanitized_extraction = sanitize_structured_extraction(parsed.get("structured_extraction"))
    if not sanitized_extraction.get("onset_and_duration") and patient.onset_duration:
        sanitized_extraction["onset_and_duration"] = patient.onset_duration

    merged_missing = merge_missing_information(
        deterministic_missing,
        parsed.get("missing_information")
        if isinstance(parsed.get("missing_information"), list)
        else None,
    )

    documented_facts = sanitize_analysis_items(parsed.get("documented_facts"))
    if not documented_facts:
        if patient.age is not None:
            documented_facts.append(f"Age recorded: {patient.age} years")
        if patient.sex:
            documented_facts.append(f"Sex recorded: {patient.sex}")
        if patient.medical_history:
            documented_facts.append(f"Medical history: {deidentified_history}")
        if latest_vital is not None and latest_vital.flagged_parameters:
            documented_facts.append(
                f"Flagged observation parameters: {', '.join(latest_vital.flagged_parameters)}"
            )

    patient_reported_info = sanitize_analysis_items(parsed.get("patient_reported_info"))
    if not patient_reported_info and patient.chief_complaint:
        patient_reported_info.append(f"Presenting complaint: {deidentified_complaint}")
        if patient.symptoms:
            patient_reported_info.append(f"Reported symptoms: {', '.join(patient.symptoms)}")

    unclear_or_contradictory = sanitize_analysis_items(parsed.get("unclear_or_contradictory"))
    ai_flags = sanitize_analysis_items(parsed.get("ai_flags"))
    if latest_vital is not None and latest_vital.flagged_parameters:
        for param in latest_vital.flagged_parameters:
            flag_text = f"Vital parameter outside reference range: {param} (staff verification required)"
            if flag_text not in ai_flags:
                ai_flags.append(flag_text)

    # Combine validated institutional warning rules with sanitized Gemini warning recognition
    protocol_eval = evaluate_documented_warning_signs(patient, latest_vital)
    gemini_warning_cat = normalize_warning_category(parsed.get("warning_category"))
    final_warning_category = pick_stricter_warning(
        gemini_warning_cat, protocol_eval["warning_category"]
    )
    gemini_evidence = sanitize_analysis_items(parsed.get("warning_evidence"))
    merged_evidence = list(
        dict.fromkeys((protocol_eval.get("warning_evidence") or []) + gemini_evidence)
    )
    gemini_reason_raw = str(parsed.get("warning_reason") or "").strip()
    if final_warning_category == protocol_eval["warning_category"] and protocol_eval.get("warning_reason"):
        final_warning_reason = protocol_eval["warning_reason"]
        if gemini_reason_raw and gemini_reason_raw not in merged_evidence:
            final_warning_reason = gemini_reason_raw if gemini_evidence else protocol_eval["warning_reason"]
    else:
        final_warning_reason = gemini_reason_raw or protocol_eval.get("warning_reason")

    if final_warning_category == "Potential Emergency Warning":
        for ev in merged_evidence[:2]:
            if ev not in ai_flags:
                ai_flags.insert(0, ev)

    suggested_rank = AI_WARNING_RANK_MAP.get(final_warning_category, 4)

    prev_max_ver = db.scalar(
        select(func.max(AISummary.version_number)).where(AISummary.patient_id == patient.id)
    ) or 0

    summary = AISummary(
        patient_id=patient.id,
        summary_text=str(parsed["summary_text"]).strip(),
        structured_extraction=sanitized_extraction,
        documented_facts=documented_facts,
        patient_reported_info=patient_reported_info,
        missing_information=merged_missing,
        unclear_or_contradictory=unclear_or_contradictory,
        ai_flags=ai_flags,
        warning_category=final_warning_category,
        warning_reason=final_warning_reason,
        warning_evidence=merged_evidence,
        suggested_review_rank=suggested_rank,
        source_language=source_language.strip() or "en",
        model_name=settings.gemini_model,
        safety_disclaimer=AI_SAFETY_DISCLAIMER,
        job_status="Completed",
        error_message=None,
        version_number=prev_max_ver + 1,
        status="draft",
        is_approved=False,
        created_by_staff_id=actor.id if actor else None,
    )
    db.add(summary)
    patient.ai_status = "Completed"
    patient.ai_flags = ai_flags
    patient.ai_warning_category = final_warning_category
    patient.ai_warning_reason = final_warning_reason
    patient.ai_warning_evidence = merged_evidence
    patient.ai_suggested_rank = suggested_rank
    db.flush()

    if final_warning_category in ("Potential Emergency Warning", "Urgent Staff Review Suggested"):
        is_emerg = final_warning_category == "Potential Emergency Warning"
        notif_type = "AI_EMERGENCY_WARNING" if is_emerg else "AI_URGENT_WARNING"
        notif_title = (
            f"Potential Emergency Warning — {patient.patient_code}"
            if is_emerg
            else f"Urgent Staff Review Suggested — {patient.patient_code}"
        )
        notif_msg = final_warning_reason or (
            merged_evidence[0]
            if merged_evidence
            else "Documented intake findings require immediate clinical staff verification."
        )
        create_notification_if_absent(
            db,
            patient=patient,
            notification_type=notif_type,
            title=notif_title,
            message=notif_msg,
            severity="high" if is_emerg else "medium",
            commit=False,
        )
        record_audit_event(
            db,
            event_type="AI_EMERGENCY_WARNING_RAISED" if is_emerg else "AI_URGENT_WARNING_RAISED",
            target_type="patient",
            staff_id=actor.id if actor else None,
            actor_username=actor.username if actor else "system",
            actor_role=actor.role if actor else "System",
            target_id=patient.patient_code,
            patient_id=patient.id,
            details={
                "warning_category": final_warning_category,
                "warning_reason": final_warning_reason,
                "evidence": merged_evidence,
            },
            ip_address=ip_address,
            commit=False,
        )

    record_audit_event(
        db,
        event_type="AI_SUMMARY_GENERATED",
        target_type="ai_summary",
        staff_id=actor.id if actor else None,
        actor_username=actor.username if actor else "system",
        actor_role=actor.role if actor else "System",
        target_id=str(summary.id),
        patient_id=patient.id,
        details={
            "patient_code": patient.patient_code,
            "model_name": summary.model_name,
            "status": summary.status,
            "job_status": "Completed",
            "warning_category": final_warning_category,
            "version_number": summary.version_number,
            "is_approved": summary.is_approved,
            "missing_count": len(merged_missing),
            "flags_count": len(ai_flags),
        },
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(summary)
    return summary


def _run_background_ai_job(
    *,
    bind_engine: Any,
    patient_id: int,
    actor_id: int | None,
    trigger_reason: str,
    ip_address: str | None = None,
) -> None:
    """Execute automatic background Gemini intake analysis safely without blocking workflows."""
    SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=bind_engine, future=True)
    db = SessionFactory()
    try:
        patient = db.scalar(select(Patient).where(Patient.id == patient_id, Patient.is_archived.is_(False)))
        if patient is None:
            return
        actor = db.scalar(select(Staff).where(Staff.id == actor_id)) if actor_id else None

        patient.ai_status = "Processing"
        db.commit()

        generate_intake_summary(
            db,
            patient_identifier=patient.patient_code,
            raw_notes=patient.additional_observations,
            source_language="en",
            actor=actor,
            ip_address=ip_address,
        )
    except Exception as exc:
        db.rollback()
        err_msg = AI_TEMPORARY_UNAVAILABLE_MSG
        try:
            patient = db.scalar(select(Patient).where(Patient.id == patient_id))
            actor = db.scalar(select(Staff).where(Staff.id == actor_id)) if actor_id else None
            if patient is not None:
                patient.ai_status = "Failed"
                patient.ai_warning_category = "AI Analysis Pending/Failed"
                patient.ai_warning_reason = err_msg
                patient.ai_suggested_rank = 4
                existing_failed = db.scalar(
                    select(AISummary)
                    .where(AISummary.patient_id == patient.id, AISummary.job_status == "Failed")
                    .order_by(AISummary.id.desc())
                    .limit(1)
                )
                prev_max_ver = db.scalar(
                    select(func.max(AISummary.version_number)).where(AISummary.patient_id == patient.id)
                ) or 0
                if existing_failed is not None:
                    existing_failed.error_message = err_msg
                    existing_failed.updated_at = datetime.now(timezone.utc)
                else:
                    failed_record = AISummary(
                        patient_id=patient.id,
                        summary_text=err_msg,
                        structured_extraction=sanitize_structured_extraction(None),
                        documented_facts=[],
                        patient_reported_info=[],
                        missing_information=compute_missing_patient_fields(patient),
                        unclear_or_contradictory=[],
                        ai_flags=[],
                        warning_category="AI Analysis Pending/Failed",
                        warning_reason=err_msg,
                        warning_evidence=[],
                        suggested_review_rank=4,
                        source_language="en",
                        model_name=get_settings().gemini_model,
                        safety_disclaimer=AI_SAFETY_DISCLAIMER,
                        job_status="Failed",
                        error_message=err_msg,
                        version_number=prev_max_ver + 1,
                        status="failed",
                        is_approved=False,
                        created_by_staff_id=actor.id if actor else None,
                    )
                    db.add(failed_record)

                record_audit_event(
                    db,
                    event_type="AI_ANALYSIS_FAILED",
                    target_type="patient",
                    staff_id=actor.id if actor else None,
                    actor_username=actor.username if actor else "system",
                    actor_role=actor.role if actor else "System",
                    target_id=patient.patient_code,
                    patient_id=patient.id,
                    details={"trigger_reason": trigger_reason, "reason": str(exc)[:240]},
                    ip_address=ip_address,
                    commit=False,
                )
                db.commit()
        except Exception:
            logger.exception("Failed persisting AI failure status for patient %s", patient_id)
    finally:
        with _IN_FLIGHT_LOCK:
            _IN_FLIGHT_PATIENTS.discard(patient_id)
        db.close()


def enqueue_background_ai_analysis(
    db: Session,
    *,
    patient: Patient,
    actor: Staff | None,
    background_tasks: BackgroundTasks | None,
    trigger_reason: str = "patient_saved",
    ip_address: str | None = None,
) -> bool:
    """
    Queue asynchronous Gemini intake analysis on save/update while preventing duplicate concurrent runs.
    """
    with _IN_FLIGHT_LOCK:
        if patient.id in _IN_FLIGHT_PATIENTS:
            return False
        _IN_FLIGHT_PATIENTS.add(patient.id)

    try:
        patient.ai_status = "Pending"
        db.commit()
        db.refresh(patient)

        bind_engine = db.get_bind()
        actor_id = actor.id if actor else None

        if background_tasks is not None:
            background_tasks.add_task(
                _run_background_ai_job,
                bind_engine=bind_engine,
                patient_id=patient.id,
                actor_id=actor_id,
                trigger_reason=trigger_reason,
                ip_address=ip_address,
            )
        else:
            _run_background_ai_job(
                bind_engine=bind_engine,
                patient_id=patient.id,
                actor_id=actor_id,
                trigger_reason=trigger_reason,
                ip_address=ip_address,
            )
        return True
    except Exception:
        with _IN_FLIGHT_LOCK:
            _IN_FLIGHT_PATIENTS.discard(patient.id)
        raise


def retry_failed_ai_analysis(
    db: Session,
    *,
    patient_identifier: str,
    actor: Staff,
    ip_address: str | None = None,
    genai_client: Any | None = None,
) -> AISummary:
    """
    Retry Gemini analysis ONLY when the patient's latest analysis failed,
    preventing duplicate completed records.
    """
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    if patient.ai_status != "Failed":
        raise DomainError(
            status_code=409,
            code="AI_RETRY_NOT_ALLOWED",
            message="Retry is only permitted when the previous AI analysis failed.",
        )

    # Remove the failed placeholder before running a clean retry so no duplicate failed stub lingers
    failed_stubs = db.scalars(
        select(AISummary).where(AISummary.patient_id == patient.id, AISummary.job_status == "Failed")
    ).all()
    for stub in failed_stubs:
        db.delete(stub)
    db.flush()

    try:
        patient.ai_status = "Processing"
        db.flush()
        return generate_intake_summary(
            db,
            patient_identifier=patient.patient_code,
            raw_notes=patient.additional_observations,
            source_language="en",
            actor=actor,
            ip_address=ip_address,
            genai_client=genai_client,
        )
    except Exception:
        db.rollback()
        patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
        patient.ai_status = "Failed"
        db.commit()
        raise


def get_ai_summary(db: Session, summary_id: int) -> AISummary:
    summary = db.scalar(select(AISummary).where(AISummary.id == summary_id))
    if summary is None:
        raise DomainError(
            status_code=404,
            code="AI_SUMMARY_NOT_FOUND",
            message=f"AI summary '{summary_id}' was not found.",
        )
    return summary


def list_patient_ai_summaries(
    db: Session,
    *,
    patient_identifier: str,
    approved_only: bool = False,
) -> list[AISummary]:
    patient = get_patient_by_identifier(db, patient_identifier, include_archived=False)
    stmt = select(AISummary).where(AISummary.patient_id == patient.id)
    if approved_only:
        stmt = stmt.where(AISummary.is_approved.is_(True))
    return list(db.scalars(stmt.order_by(AISummary.created_at.desc(), AISummary.id.desc())).all())


def update_ai_summary_draft(
    db: Session,
    *,
    summary_id: int,
    summary_text: str | None = None,
    structured_extraction: dict[str, Any] | None = None,
    translated_summary: str | None = None,
    actor: Staff,
    ip_address: str | None = None,
) -> AISummary:
    """
    Allow staff to edit AI-generated documentation.
    Any edit resets approval status so staff must explicitly approve the revised text.
    """
    summary = get_ai_summary(db, summary_id)
    edited_fields: list[str] = []

    if summary_text is not None:
        cleaned = summary_text.strip()
        if not cleaned:
            raise DomainError(
                status_code=422,
                code="INVALID_AI_EDIT",
                message="summary_text cannot be blank.",
            )
        summary.summary_text = cleaned
        edited_fields.append("summary_text")

    if structured_extraction is not None:
        summary.structured_extraction = sanitize_structured_extraction(structured_extraction)
        edited_fields.append("structured_extraction")

    if translated_summary is not None:
        summary.translated_summary = translated_summary.strip() or None
        edited_fields.append("translated_summary")

    if not edited_fields:
        raise DomainError(
            status_code=422,
            code="NO_CHANGES_PROVIDED",
            message="Provide at least one editable AI documentation field to update.",
        )

    summary.status = "edited_draft"
    summary.is_approved = False
    summary.approved_by_staff_id = None
    summary.approved_at = None
    summary.edited_by_staff_id = actor.id
    summary.edited_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        event_type="AI_SUMMARY_EDITED",
        target_type="ai_summary",
        staff_id=actor.id,
        actor_username=actor.username,
        actor_role=actor.role,
        target_id=str(summary.id),
        patient_id=summary.patient_id,
        details={"edited_fields": edited_fields, "is_approved": False},
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(summary)
    return summary


def translate_ai_summary(
    db: Session,
    *,
    summary_id: int,
    target_language: str,
    actor: Staff,
    ip_address: str | None = None,
    genai_client: Any | None = None,
) -> AISummary:
    """Translate an existing AI intake summary into the requested target language."""
    settings = get_settings()
    summary = get_ai_summary(db, summary_id)

    clean_lang = target_language.strip()
    if not clean_lang:
        raise DomainError(
            status_code=422,
            code="INVALID_TARGET_LANGUAGE",
            message="Target language must not be empty.",
        )

    client = genai_client or get_genai_client()
    prompt = (
        f"Translate the following intake summary from '{summary.source_language}' "
        f"into '{clean_lang}':\n\n{summary.summary_text}"
    )

    try:
        response = _call_generate_content(
            client,
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=TRANSLATION_SYSTEM_INSTRUCTION,
                temperature=0.1,
            ),
        )
    except DomainError:
        raise
    except Exception as exc:
        logger.warning("Gemini SDK translation failed (%s): %s", type(exc).__name__, exc)
        raise _map_genai_exception(exc, "intake translation") from exc

    translated = (getattr(response, "text", "") or "").strip()
    if not translated:
        raise DomainError(
            status_code=502,
            code="AI_RESPONSE_INVALID",
            message="Gemini returned an empty translation.",
        )

    summary.target_language = clean_lang
    summary.translated_summary = translated
    # Adding a new AI translation requires staff re-verification before approval
    summary.is_approved = False
    summary.approved_by_staff_id = None
    summary.approved_at = None
    if summary.status == "approved":
        summary.status = "edited_draft"

    record_audit_event(
        db,
        event_type="AI_SUMMARY_TRANSLATED",
        target_type="ai_summary",
        staff_id=actor.id,
        actor_username=actor.username,
        actor_role=actor.role,
        target_id=str(summary.id),
        patient_id=summary.patient_id,
        details={"target_language": clean_lang, "is_approved": False},
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(summary)
    return summary


def review_ai_summary(
    db: Session,
    *,
    summary_id: int,
    approved: bool,
    review_notes: str | None = None,
    actor: Staff,
    ip_address: str | None = None,
) -> AISummary:
    """Explicit staff approval or rejection gate for AI-generated documentation."""
    summary = get_ai_summary(db, summary_id)
    now = datetime.now(timezone.utc)

    summary.is_approved = approved
    summary.status = "approved" if approved else "rejected"
    summary.approved_by_staff_id = actor.id
    summary.approved_at = now
    summary.staff_review_notes = review_notes.strip() if review_notes and review_notes.strip() else None

    record_audit_event(
        db,
        event_type="AI_SUMMARY_APPROVED" if approved else "AI_SUMMARY_REJECTED",
        target_type="ai_summary",
        staff_id=actor.id,
        actor_username=actor.username,
        actor_role=actor.role,
        target_id=str(summary.id),
        patient_id=summary.patient_id,
        details={
            "status": summary.status,
            "is_approved": summary.is_approved,
            "review_notes": summary.staff_review_notes,
        },
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(summary)
    return summary
