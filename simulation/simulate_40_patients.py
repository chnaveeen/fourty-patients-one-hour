"""
Forty Patients, One Hour — Synthetic Surge Simulation.

Simulates 40 synthetic patient arrivals within a 60-minute emergency window
against the FastAPI backend endpoints (synthetic data only).
"""

from datetime import datetime, timedelta, timezone
import time
from fastapi.testclient import TestClient

CATEGORIES = [
    "Immediate review",
    "Urgent review",
    "Urgent review",
    "Routine review",
    "Routine review",
    "Needs review",
]

COMPLAINTS = [
    "Central chest discomfort",
    "Acute shortness of breath",
    "Right ankle inversion injury",
    "Persistent dizziness",
    "Forearm laceration",
    "Moderate abdominal pain",
    "High fever and earache",
    "Migraine with visual aura",
]


def run_forty_patient_simulation(
    client: TestClient,
    *,
    intake_headers: dict[str, str],
    clinical_headers: dict[str, str],
) -> dict:
    """
    Simulate 40 synthetic arrivals spread across 60 minutes, record baseline vitals
    for 30 patients (leaving 10 partial/missing vitals), and complete 12 reassessments.
    """
    t0 = time.perf_counter()
    now = datetime.now(timezone.utc)
    created_codes: list[str] = []

    for idx in range(40):
        # Spread arrivals evenly across the past 58 minutes (6 buckets of 10m)
        minutes_ago = 57 - int((idx / 40) * 56)
        arrival_iso = (now - timedelta(minutes=minutes_ago)).isoformat()
        category = CATEGORIES[idx % len(CATEGORIES)]
        complaint = COMPLAINTS[idx % len(COMPLAINTS)]
        is_partial = idx % 4 == 0  # 10 partial records intentionally missing fields

        payload = {
            "patient_code": f"PT-SIM-{idx + 1:03d}",
            "full_name": f"Synthetic Surge Case #{idx + 1:03d}",
            "age": None if is_partial else 22 + (idx % 60),
            "sex": None if is_partial else ("Female" if idx % 2 == 0 else "Male"),
            "contact_info": None if is_partial else f"Synthetic ext {100 + idx}",
            "arrival_time": arrival_iso,
            "chief_complaint": complaint,
            "symptoms": [complaint.split()[0], "Discomfort"],
            "allergy_status": "not_assessed" if is_partial else "none_reported",
            "allergies": [],
            "medication_status": "not_assessed" if is_partial else "none_reported",
            "current_medications": [],
            "review_category": category,
        }
        res = client.post("/api/v1/patients", json=payload, headers=intake_headers)
        assert res.status_code == 201, res.text
        code = res.json()["patient_code"]
        created_codes.append(code)

        # Record vitals for 30 patients (including some partial vital sets)
        if idx % 4 != 0:
            vital_payload = {
                "heart_rate": 78 + (idx % 48),
                "systolic_bp": 115 + (idx % 35),
                "diastolic_bp": 72 + (idx % 20),
                "respiratory_rate": 16 + (idx % 8),
                "spo2": 91 if idx % 10 == 1 else 98,
                "temperature": None if idx % 3 == 0 else 36.8,
                "consciousness": "Alert",
                "notes": "Synthetic surge baseline reading",
            }
            v_res = client.post(
                f"/api/v1/patients/{code}/vitals",
                json=vital_payload,
                headers=clinical_headers,
            )
            assert v_res.status_code == 201, v_res.text

        # Complete reassessments on first 12 cases
        if idx < 12:
            ra_res = client.post(
                f"/api/v1/patients/{code}/reassessments",
                json={
                    "outcome": "Condition stable — continue monitoring",
                    "notes": "Synthetic surge reassessment check completed.",
                },
                headers=clinical_headers,
            )
            assert ra_res.status_code == 201, ra_res.text

    stats_res = client.get("/api/v1/queue/arrival-stats?window_minutes=60", headers=clinical_headers)
    assert stats_res.status_code == 200
    stats = stats_res.json()

    queue_res = client.get("/api/v1/queue", headers=clinical_headers)
    assert queue_res.status_code == 200
    queue_data = queue_res.json()

    notif_res = client.get("/api/v1/notifications", headers=clinical_headers)
    assert notif_res.status_code == 200
    notif_data = notif_res.json()

    elapsed_sec = round(time.perf_counter() - t0, 3)
    return {
        "patients_registered": len(created_codes),
        "elapsed_seconds": elapsed_sec,
        "arrival_stats": stats,
        "queue_metrics": queue_data["metrics"],
        "notifications_generated": notif_data["total"],
        "unread_notifications": notif_data["unread_count"],
    }
