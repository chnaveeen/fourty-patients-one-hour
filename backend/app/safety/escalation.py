from datetime import datetime, timedelta, timezone
from typing import Any

# Institutionally approved workflow reassessment intervals (minutes) by staff review category.
# Note: Workflow labels remain staff-controlled and are not autonomous triage assignments.
INSTITUTIONAL_REASSESSMENT_PROTOCOLS: dict[str, int] = {
    "Immediate review": 15,
    "Urgent review": 30,
    "Needs review": 20,
    "Routine review": 60,
}

# Configurable institutional clinical triage priority protocol categories (staff-assigned only).
INSTITUTIONAL_PRIORITY_PROTOCOLS: list[dict[str, Any]] = [
    {
        "level": "Priority 1 - Immediate",
        "rank": 1,
        "reassessment_minutes": 15,
        "review_category": "Immediate review",
        "description": "Immediate bedside clinician assessment per institutional protocol.",
    },
    {
        "level": "Priority 2 - Urgent",
        "rank": 2,
        "reassessment_minutes": 30,
        "review_category": "Urgent review",
        "description": "Prompt staff evaluation within approved urgent window.",
    },
    {
        "level": "Priority 3 - Semi-Urgent",
        "rank": 3,
        "reassessment_minutes": 45,
        "review_category": "Needs review",
        "description": "Timely structured assessment and vital observation tracking.",
    },
    {
        "level": "Priority 4 - Standard",
        "rank": 4,
        "reassessment_minutes": 60,
        "review_category": "Routine review",
        "description": "Standard casualty workflow review and observation schedule.",
    },
]

PRIORITY_TO_CATEGORY: dict[str, str] = {
    entry["level"]: entry["review_category"] for entry in INSTITUTIONAL_PRIORITY_PROTOCOLS
}

AI_WARNING_CATEGORIES = (
    "Potential Emergency Warning",
    "Urgent Staff Review Suggested",
    "Additional Assessment Required",
    "No AI Warning Identified",
    "AI Analysis Pending/Failed",
)

AI_WARNING_RANK_MAP: dict[str, int] = {
    "Potential Emergency Warning": 1,
    "Urgent Staff Review Suggested": 2,
    "Additional Assessment Required": 3,
    "AI Analysis Pending/Failed": 4,
    "No AI Warning Identified": 5,
}

# Institutionally validated critical vital thresholds (observational triggers for qualified staff verification)
INSTITUTIONAL_CRITICAL_VITAL_RULES: dict[str, tuple[float, float, str]] = {
    "heart_rate": (45, 125, "Heart Rate"),
    "systolic_bp": (90, 180, "Systolic BP"),
    "respiratory_rate": (10, 26, "Respiratory Rate"),
    "spo2": (92, 100, "SpO2"),
    "temperature": (35.0, 39.0, "Temperature"),
}

DOCUMENTED_EMERGENCY_RED_FLAGS: tuple[tuple[str, str], ...] = (
    ("chest tightness", "Documented chest tightness / cardiac-type presentation"),
    ("chest pain", "Documented chest pain requiring immediate staff evaluation"),
    ("diaphoresis", "Documented diaphoresis alongside presenting complaint"),
    ("shortness of breath", "Documented acute shortness of breath"),
    ("difficulty breathing", "Documented breathing difficulty"),
    ("wheeze", "Documented acute wheeze / respiratory compromise"),
    ("unresponsive", "Documented unresponsiveness"),
    ("seizure", "Documented seizure activity"),
    ("severe bleeding", "Documented active severe haemorrhage"),
    ("anaphylaxis", "Documented potential anaphylaxis indicator"),
    ("stroke", "Documented acute neurological warning sign"),
    ("head injury", "Documented acute head injury requiring clinician check"),
)


def evaluate_documented_warning_signs(patient: Any, latest_vital: Any = None) -> dict[str, Any]:
    """
    Evaluate strictly documented intake & observation records against institutional warning rules.
    Does NOT diagnose, prescribe, or assign staff clinical priority.
    """
    emergency_evidence: list[str] = []
    urgent_evidence: list[str] = []

    if latest_vital is not None:
        spo2 = getattr(latest_vital, "spo2", None)
        hr = getattr(latest_vital, "heart_rate", None)
        sbp = getattr(latest_vital, "systolic_bp", None)
        rr = getattr(latest_vital, "respiratory_rate", None)
        temp = getattr(latest_vital, "temperature", None)
        avpu = getattr(latest_vital, "consciousness", None)

        if spo2 is not None and spo2 < 92:
            emergency_evidence.append(f"Documented SpO2 {spo2}% (below institutional threshold 92%)")
        elif spo2 is not None and spo2 < 94:
            urgent_evidence.append(f"Documented SpO2 {spo2}% (below 94% reference range)")

        if hr is not None and (hr < 45 or hr > 125):
            emergency_evidence.append(f"Documented Heart Rate {hr} bpm outside critical bounds (45–125)")
        elif hr is not None and hr > 120:
            urgent_evidence.append(f"Documented Heart Rate {hr} bpm elevated (>120)")

        if sbp is not None and (sbp < 90 or sbp >= 180):
            emergency_evidence.append(f"Documented Systolic BP {sbp} mmHg outside critical bounds (90–180)")
        elif sbp is not None and sbp > 160:
            urgent_evidence.append(f"Documented Systolic BP {sbp} mmHg elevated (>160)")

        if rr is not None and (rr < 10 or rr > 26):
            emergency_evidence.append(f"Documented Respiratory Rate {rr}/min outside critical bounds (10–26)")
        elif rr is not None and rr > 24:
            urgent_evidence.append(f"Documented Respiratory Rate {rr}/min elevated (>24)")

        if temp is not None and (temp < 35.0 or temp >= 39.0):
            emergency_evidence.append(f"Documented Temperature {temp}°C outside critical bounds (35.0–39.0)")
        elif temp is not None and temp > 38.0:
            urgent_evidence.append(f"Documented Temperature {temp}°C elevated (>38.0)")

        if avpu in ("Pain", "Unresponsive"):
            emergency_evidence.append(f"Documented consciousness level '{avpu}' (AVPU alert criteria)")
        elif avpu == "Voice":
            urgent_evidence.append("Documented reduced responsiveness (responds to Voice)")

    text_blob = " ".join(
        part
        for part in [
            getattr(patient, "chief_complaint", "") or "",
            " ".join(getattr(patient, "symptoms", None) or []),
            getattr(patient, "additional_observations", "") or "",
            getattr(patient, "medical_history", "") or "",
        ]
        if part
    ).lower()

    for keyword, reason_text in DOCUMENTED_EMERGENCY_RED_FLAGS:
        if keyword in text_blob:
            # Chest tightness/pain + diaphoresis or acute dyspnoea/head injury trigger immediate warning
            if keyword in (
                "chest tightness",
                "chest pain",
                "diaphoresis",
                "shortness of breath",
                "difficulty breathing",
                "unresponsive",
                "seizure",
                "severe bleeding",
                "anaphylaxis",
                "stroke",
            ):
                emergency_evidence.append(reason_text)
            else:
                urgent_evidence.append(reason_text)

    if emergency_evidence:
        deduped = list(dict.fromkeys(emergency_evidence + urgent_evidence))
        return {
            "warning_category": "Potential Emergency Warning",
            "warning_reason": deduped[0],
            "warning_evidence": deduped,
            "suggested_review_rank": 1,
        }

    if urgent_evidence:
        deduped = list(dict.fromkeys(urgent_evidence))
        return {
            "warning_category": "Urgent Staff Review Suggested",
            "warning_reason": deduped[0],
            "warning_evidence": deduped,
            "suggested_review_rank": 2,
        }

    has_incomplete_core = (
        getattr(patient, "age", None) is None
        or not getattr(patient, "symptoms", None)
        or getattr(patient, "allergy_status", "not_assessed") == "not_assessed"
        or latest_vital is None
    )
    if has_incomplete_core:
        return {
            "warning_category": "Additional Assessment Required",
            "warning_reason": "Core intake history or baseline vital signs are not yet documented.",
            "warning_evidence": [],
            "suggested_review_rank": 3,
        }

    return {
        "warning_category": "No AI Warning Identified",
        "warning_reason": "No acute warning sign identified in available documentation (does not confirm clinical safety).",
        "warning_evidence": [],
        "suggested_review_rank": 5,
    }

VITAL_REFERENCE_RANGES: dict[str, tuple[float, float, str]] = {
    "heart_rate": (45, 120, "Heart Rate"),
    "systolic_bp": (90, 160, "Systolic BP"),
    "diastolic_bp": (55, 100, "Diastolic BP"),
    "respiratory_rate": (10, 24, "Respiratory Rate"),
    "spo2": (94, 100, "SpO2"),
    "temperature": (35.5, 38.0, "Temperature"),
}


def ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def evaluate_vital_parameters(vital: Any) -> tuple[list[str], list[str]]:
    """
    Evaluate a VitalSign ORM instance or dict for:
    1) missing_parameters: unrecorded baseline fields (never treated as normal)
    2) flagged_parameters: values outside institutional observation reference ranges
    """
    missing: list[str] = []
    flagged: list[str] = []

    for field_key, (low, high, label) in VITAL_REFERENCE_RANGES.items():
        val = vital.get(field_key) if isinstance(vital, dict) else getattr(vital, field_key, None)
        if val is None:
            missing.append(label)
        else:
            num = float(val)
            if num < low or num > high:
                flagged.append(f"{label} ({val})")

    return missing, flagged


def compute_reassessment_schedule(
    *,
    review_category: str,
    arrival_time: datetime,
    last_reassessment_at: datetime | None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Compute reassessment schedule status according to institutional protocol intervals."""
    ref_now = ensure_utc(now) or datetime.now(timezone.utc)
    interval_min = INSTITUTIONAL_REASSESSMENT_PROTOCOLS.get(review_category, 30)

    baseline = ensure_utc(last_reassessment_at) or ensure_utc(arrival_time) or ref_now
    due_at = baseline + timedelta(minutes=interval_min)
    minutes_remaining = int((due_at - ref_now).total_seconds() // 60)
    elapsed_min = max(0, int((ref_now - baseline).total_seconds() // 60))

    if minutes_remaining <= 0:
        status = "overdue"
        label = (
            f"Overdue ({elapsed_min}m since arrival)"
            if last_reassessment_at is None
            else f"Overdue by {abs(minutes_remaining)}m"
        )
    elif minutes_remaining <= 10:
        status = "due_soon"
        label = f"Due in {minutes_remaining}m"
    else:
        status = "on_track"
        label = f"Due in {minutes_remaining}m"

    return {
        "interval_minutes": interval_min,
        "baseline_at": baseline.isoformat(),
        "due_at": due_at.isoformat(),
        "minutes_remaining": minutes_remaining,
        "elapsed_minutes": elapsed_min,
        "status": status,
        "label": label,
    }
