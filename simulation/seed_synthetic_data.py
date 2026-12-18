"""
Idempotent synthetic database seeder for local development & Phase 4 verification.

Usage (from project root):
    .\backend\venv\Scripts\python.exe -m simulation.seed_synthetic_data
"""

from datetime import datetime, timedelta, timezone
from sqlalchemy import select

from backend.app.database import SessionLocal, init_db
from backend.app.models.patient import Patient
from backend.app.models.user import Staff
from backend.app.security.authentication import hash_password
from backend.app.security.authorization import AccountStatus, StaffRole


SYNTHETIC_STAFF = [
    {
        "staff_code": "STF-001",
        "full_name": "Alex Rivera (Synthetic Admin)",
        "username": "admin_demo",
        "email": "admin.synthetic@hospital.example",
        "password": "SyntheticAdminPass123!",
        "role": StaffRole.ADMINISTRATOR.value,
    },
    {
        "staff_code": "STF-002",
        "full_name": "Dr. Elena Vance (Synthetic)",
        "username": "doctor_demo",
        "email": "evance.synthetic@hospital.example",
        "password": "SyntheticDoctorPass123!",
        "role": StaffRole.DOCTOR.value,
    },
    {
        "staff_code": "STF-003",
        "full_name": "Marcus Reid, RN (Synthetic)",
        "username": "nurse_demo",
        "email": "mreid.synthetic@hospital.example",
        "password": "SyntheticNursePass123!",
        "role": StaffRole.NURSE.value,
    },
    {
        "staff_code": "STF-004",
        "full_name": "Hannah Okafor (Synthetic Intake)",
        "username": "intake_demo",
        "email": "hokafor.synthetic@hospital.example",
        "password": "SyntheticIntakePass123!",
        "role": StaffRole.INTAKE_STAFF.value,
    },
]


def seed() -> None:
    init_db()
    now = datetime.now(timezone.utc)

    with SessionLocal() as db:
        staff_by_username: dict[str, Staff] = {}
        for entry in SYNTHETIC_STAFF:
            existing = db.scalar(select(Staff).where(Staff.username == entry["username"]))
            if existing is None:
                staff = Staff(
                    staff_code=entry["staff_code"],
                    full_name=entry["full_name"],
                    username=entry["username"],
                    email=entry["email"],
                    password_hash=hash_password(entry["password"]),
                    role=entry["role"],
                    account_status=AccountStatus.ACTIVE.value,
                )
                db.add(staff)
                db.flush()
                staff_by_username[entry["username"]] = staff
            else:
                staff_by_username[entry["username"]] = existing

        synthetic_patients = [
            {
                "patient_code": "PT-1042",
                "full_name": "Synthetic Case #1042",
                "age": 67,
                "sex": "Male",
                "contact_info": "Next of kin ext 412 (synthetic)",
                "arrival_time": now - timedelta(minutes=42),
                "chief_complaint": "Central chest tightness and diaphoresis",
                "symptoms": ["Chest tightness", "Diaphoresis", "Mild dyspnoea"],
                "medical_history": "Hypertension, hyperlipidaemia (synthetic record)",
                "allergies": ["Penicillin (rash)"],
                "allergy_status": "recorded",
                "current_medications": ["Amlodipine 5 mg", "Atorvastatin 20 mg"],
                "medication_status": "recorded",
                "review_category": "Immediate review",
                "assigned_staff_id": staff_by_username["doctor_demo"].id,
            },
            {
                "patient_code": "PT-1043",
                "full_name": "Synthetic Case #1043",
                "age": 41,
                "sex": "Female",
                "contact_info": "Carer mobile 555-0143 (synthetic)",
                "arrival_time": now - timedelta(minutes=34),
                "chief_complaint": "Acute shortness of breath and wheeze",
                "symptoms": ["Wheeze", "Shortness of breath", "Non-productive cough"],
                "medical_history": "Childhood asthma (synthetic)",
                "allergies": [],
                "allergy_status": "none_reported",
                "current_medications": ["Salbutamol inhaler PRN"],
                "medication_status": "recorded",
                "review_category": "Immediate review",
                "assigned_staff_id": staff_by_username["nurse_demo"].id,
            },
            {
                "patient_code": "PT-1044",
                "full_name": "Synthetic Case #1044",
                "age": 29,
                "sex": "Male",
                "contact_info": None,
                "arrival_time": now - timedelta(minutes=26),
                "chief_complaint": "Right forearm laceration after workshop incident",
                "symptoms": ["Forearm laceration", "Localised bleeding"],
                "medical_history": None,
                "allergies": [],
                "allergy_status": "not_assessed",
                "current_medications": [],
                "medication_status": "not_assessed",
                "review_category": "Urgent review",
                "assigned_staff_id": staff_by_username["doctor_demo"].id,
            },
            {
                "patient_code": "PT-1047",
                "full_name": "Synthetic Case #1047",
                "age": None,
                "sex": None,
                "contact_info": None,
                "arrival_time": now - timedelta(minutes=16),
                "chief_complaint": "Acute right lower quadrant abdominal pain",
                "symptoms": ["Abdominal pain", "Nausea"],
                "medical_history": None,
                "allergies": [],
                "allergy_status": "not_assessed",
                "current_medications": [],
                "medication_status": "not_assessed",
                "review_category": "Needs review",
                "assigned_staff_id": None,
            },
            {
                "patient_code": "PT-1048",
                "full_name": "Synthetic Case #1048",
                "age": 53,
                "sex": "Female",
                "contact_info": "Home ext 209 (synthetic)",
                "arrival_time": now - timedelta(minutes=11),
                "chief_complaint": "Right ankle inversion injury, unable to bear weight",
                "symptoms": ["Ankle swelling", "Weight-bearing pain"],
                "medical_history": "Hypothyroidism (synthetic)",
                "allergies": ["Latex (mild contact sensitivity)"],
                "allergy_status": "recorded",
                "current_medications": ["Levothyroxine 75 mcg"],
                "medication_status": "recorded",
                "review_category": "Routine review",
                "assigned_staff_id": staff_by_username["nurse_demo"].id,
            },
        ]

        for p_data in synthetic_patients:
            exists = db.scalar(
                select(Patient).where(Patient.patient_code == p_data["patient_code"])
            )
            if exists is None:
                db.add(Patient(**p_data))

        db.commit()
    print("Synthetic staff and patient records seeded successfully.")


if __name__ == "__main__":
    seed()
