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
