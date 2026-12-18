from typing import Any


def compute_missing_patient_fields(patient: Any) -> list[str]:
    """
    Identify incomplete intake fields on a Patient record.

    Clinical safety rule: Missing information must never be interpreted as normal
    or clinically negative; every unrecorded core attribute is surfaced explicitly.
    """
    missing: list[str] = []

    if getattr(patient, "age", None) is None:
        missing.append("age")
    if not getattr(patient, "sex", None):
        missing.append("sex")
    if not getattr(patient, "contact_info", None):
        missing.append("contact_info")
    if not getattr(patient, "symptoms", None):
        missing.append("symptoms")
    if not getattr(patient, "medical_history", None):
        missing.append("medical_history")

    allergy_status = getattr(patient, "allergy_status", "not_assessed")
    if allergy_status == "not_assessed":
        missing.append("allergies_not_assessed")

    medication_status = getattr(patient, "medication_status", "not_assessed")
    if medication_status == "not_assessed":
        missing.append("medications_not_assessed")

    if getattr(patient, "assigned_staff_id", None) is None:
        missing.append("assigned_staff")

    return missing
