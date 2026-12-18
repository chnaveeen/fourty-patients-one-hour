import re
from typing import Any

AI_SAFETY_DISCLAIMER = (
    "AI-generated intake documentation aid only. It must not be used to diagnose "
    "patients, prescribe treatment, assign clinical urgency, or order the patient queue. "
    "Missing information is never normal; explicit staff approval is required."
)

# Only factual documented-intake keys are permitted in structured extraction
ALLOWED_EXTRACTION_KEYS = (
    "documented_symptoms",
    "onset_and_duration",
    "documented_history",
    "documented_allergies",
    "documented_medications",
    "additional_context",
)

PROHIBITED_DECISION_KEYS = (
    "diagnosis",
    "diagnoses",
    "differential_diagnosis",
    "prescription",
    "prescriptions",
    "recommended_treatment",
    "clinical_priority",
    "triage_level",
    "urgency_score",
    "queue_position",
    "review_category",
)

PROHIBITED_LINE_PATTERNS = re.compile(
    r"\b(?:prescribe|prescription|diagnose|diagnosis|triage category|priority level|urgency score|queue position)\b",
    re.IGNORECASE,
)


from backend.app.safety.escalation import AI_WARNING_RANK_MAP

ALLOWED_CLINICAL_WARNING_CATEGORIES = (
    "Potential Emergency Warning",
    "Urgent Staff Review Suggested",
    "Additional Assessment Required",
    "No AI Warning Identified",
)


def normalize_warning_category(raw_category: Any) -> str | None:
    """Validate AI warning category strictly against the approved non-diagnostic categories."""
    if not raw_category:
        return None
    cleaned = str(raw_category).strip()
    for cat in ALLOWED_CLINICAL_WARNING_CATEGORIES:
        if cleaned.lower() == cat.lower():
            return cat
    return None


def pick_stricter_warning(gemini_cat: str | None, protocol_cat: str) -> str:
    """Combine protocol rule evaluation and Gemini warning output safely without relaxing warnings."""
    if gemini_cat is None:
        return protocol_cat
    g_rank = AI_WARNING_RANK_MAP.get(gemini_cat, 9)
    p_rank = AI_WARNING_RANK_MAP.get(protocol_cat, 9)
    return gemini_cat if g_rank < p_rank else protocol_cat


def sanitize_analysis_items(raw_items: Any, *, max_items: int = 12) -> list[str]:
    """Normalize string arrays from Gemini output, deduplicating and excluding directive/diagnostic lines."""
    if isinstance(raw_items, str):
        candidates = [raw_items]
    elif isinstance(raw_items, list):
        candidates = raw_items
    else:
        return []

    cleaned_list: list[str] = []
    seen: set[str] = set()
    for item in candidates:
        text = str(item).strip()
        if not text:
            continue
        if PROHIBITED_LINE_PATTERNS.search(text):
            continue
        lowered = text.lower()
        if lowered in seen:
            continue
        seen.add(lowered)
        cleaned_list.append(text[:300])
        if len(cleaned_list) >= max_items:
            break
    return cleaned_list


def sanitize_structured_extraction(raw_extraction: dict[str, Any] | None) -> dict[str, Any]:
    """
    Filter AI structured extraction output strictly to documented intake fields,
    stripping any autonomous diagnosis, prescription, or clinical priority keys.
    """
    if not isinstance(raw_extraction, dict):
        return {key: None for key in ALLOWED_EXTRACTION_KEYS}

    sanitized: dict[str, Any] = {}
    for key in ALLOWED_EXTRACTION_KEYS:
        value = raw_extraction.get(key)
        if key in ("documented_symptoms", "documented_allergies", "documented_medications"):
            if isinstance(value, list):
                sanitized[key] = [str(item).strip() for item in value if str(item).strip()]
            elif isinstance(value, str) and value.strip():
                sanitized[key] = [value.strip()]
            else:
                sanitized[key] = []
        else:
            sanitized[key] = str(value).strip() if value else None

    return sanitized


def merge_missing_information(
    deterministic_missing: list[str],
    ai_detected_missing: list[str] | None,
) -> list[str]:
    """
    Merge deterministic backend missing-data flags with AI-detected intake gaps.

    Deterministic flags always remain first-class so missing items are never hidden.
    """
    merged: list[str] = []
    seen: set[str] = set()

    for item in deterministic_missing + (ai_detected_missing or []):
        cleaned = str(item).strip()
        if not cleaned:
            continue
        lowered = cleaned.lower()
        if lowered not in seen:
            seen.add(lowered)
            merged.append(cleaned)

    return merged


def redact_identifiable_fields(raw_notes: str | None, patient: Any) -> str | None:
    """
    Strip direct patient identifiers (full_name, contact_info, phone/email patterns)
    from free-text notes before transmitting intake context to external Gemini APIs.
    """
    if not raw_notes or not raw_notes.strip():
        return None

    sanitized = raw_notes.strip()
    full_name = getattr(patient, "full_name", None)
    if full_name and len(full_name.strip()) >= 3:
        sanitized = re.sub(re.escape(full_name.strip()), "[PATIENT]", sanitized, flags=re.IGNORECASE)

    contact_info = getattr(patient, "contact_info", None)
    if contact_info and len(contact_info.strip()) >= 4:
        sanitized = re.sub(
            re.escape(contact_info.strip()), "[CONTACT REDACTED]", sanitized, flags=re.IGNORECASE
        )

    sanitized = re.sub(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", "[EMAIL REDACTED]", sanitized)
    sanitized = re.sub(r"\b(?:\+?\d[\d\s\-().]{6,}\d)\b", "[PHONE REDACTED]", sanitized)
    return sanitized
