from datetime import datetime, timezone
import json
import logging
import time
from typing import Any
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
import httpx
import httpx2
import requests
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.config import get_settings
from backend.app.dependencies import DomainError
from backend.app.models.ai_summary import AISummary
from backend.app.models.user import Staff
from backend.app.safety.missing_data import compute_missing_patient_fields
from backend.app.safety.protocol_adapter import (
    AI_SAFETY_DISCLAIMER,
    merge_missing_information,
    redact_identifiable_fields,
    sanitize_structured_extraction,
)
from backend.app.services.audit_service import record_audit_event
from backend.app.services.patient_service import get_patient_by_identifier

logger = logging.getLogger("forty_patients_api.gemini")

INTAKE_SYSTEM_INSTRUCTION = (
    "You are a hospital administrative intake documentation assistant. "
    "Summarise ONLY the documented patient information provided. "
    "STRICT SAFETY RULES: "
    "1. Do NOT diagnose conditions or suggest differential diagnoses. "
    "2. Do NOT prescribe or recommend medications or clinical treatments. "
    "3. Do NOT assign clinical urgency, triage priority, or queue ordering. "
    "4. Do NOT treat missing or unassessed information as normal; explicitly list missing details. "
    "Return valid JSON only with keys: summary_text (string), "
    "structured_extraction (object with keys: documented_symptoms, onset_and_duration, "
    "documented_history, documented_allergies, documented_medications, additional_context), "
    "and missing_information (array of short strings)."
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
    return genai.Client(api_key=settings.gemini_api_key.strip())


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

    if isinstance(
        exc,
        (
            ConnectionError,
            TimeoutError,
            OSError,
            httpx.HTTPError,
            httpx2.HTTPError,
            requests.RequestException,
        ),
    ):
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
    """Invoke Gemini generate_content with brief retry on transient 503 ServerError."""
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

    deidentified_notes = redact_identifiable_fields(raw_notes, patient)
    intake_context = {
        "patient_code": patient.patient_code,
        "age": patient.age if patient.age is not None else "NOT RECORDED",
        "sex": patient.sex or "NOT RECORDED",
        "chief_complaint": patient.chief_complaint,
        "symptoms": patient.symptoms or [],
        "medical_history": patient.medical_history or "NOT RECORDED",
        "allergy_status": patient.allergy_status,
        "allergies": patient.allergies or [],
        "medication_status": patient.medication_status,
        "current_medications": patient.current_medications or [],
        "source_language": source_language,
        "additional_intake_notes": deidentified_notes,
        "known_missing_fields": deterministic_missing,
    }

    prompt = (
        "Summarise and extract documented intake facts from the following patient intake payload. "
        "Do not infer unrecorded values as normal.\n\n"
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
    merged_missing = merge_missing_information(
        deterministic_missing,
        parsed.get("missing_information")
        if isinstance(parsed.get("missing_information"), list)
        else None,
    )

    summary = AISummary(
        patient_id=patient.id,
        summary_text=str(parsed["summary_text"]).strip(),
        structured_extraction=sanitized_extraction,
        missing_information=merged_missing,
        source_language=source_language.strip() or "en",
        model_name=settings.gemini_model,
        safety_disclaimer=AI_SAFETY_DISCLAIMER,
        status="draft",
        is_approved=False,
        created_by_staff_id=actor.id,
    )
    db.add(summary)
    db.flush()

    record_audit_event(
        db,
        event_type="AI_SUMMARY_GENERATED",
        target_type="ai_summary",
        staff_id=actor.id,
        actor_username=actor.username,
        actor_role=actor.role,
        target_id=str(summary.id),
        patient_id=patient.id,
        details={
            "patient_code": patient.patient_code,
            "model_name": summary.model_name,
            "status": summary.status,
            "is_approved": summary.is_approved,
            "missing_count": len(merged_missing),
        },
        ip_address=ip_address,
        commit=False,
    )

    db.commit()
    db.refresh(summary)
    return summary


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
