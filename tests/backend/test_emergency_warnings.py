import json
from types import SimpleNamespace

from backend.app.security.authorization import StaffRole
from backend.app.services import gemini_service


class FakeModels:
    def __init__(self, responses):
        self._responses = list(responses)
        self.calls = []

    def generate_content(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        nxt = self._responses.pop(0)
        if isinstance(nxt, Exception):
            raise nxt
        return SimpleNamespace(text=nxt)


class FakeGenAIClient:
    def __init__(self, responses):
        self.models = FakeModels(responses)


def test_emergency_warning_detection_notifications_audit_and_suggested_ordering(
    client, monkeypatch, staff_factory, auth_headers_for
):
    """
    Verify Gemini + protocol warning detection raises Potential Emergency Warning,
    creates immediate staff notification, logs audit events, computes AI suggested review order,
    and preserves separate staff-assigned clinical priority.
    """
    admin = staff_factory(username="emg_admin", role=StaffRole.ADMINISTRATOR)
    doctor = staff_factory(username="emg_doctor", role=StaffRole.DOCTOR)
    intake = staff_factory(username="emg_intake", role=StaffRole.INTAKE_STAFF)

    admin_h = auth_headers_for(admin)
    doc_h = auth_headers_for(doctor)
    intake_h = auth_headers_for(intake)

    minor_json = json.dumps(
        {
            "summary_text": "Synthetic 24-year-old with minor sprained finger; full history recorded.",
            "warning_category": "No AI Warning Identified",
            "warning_reason": "No acute warning signs documented in available intake fields.",
            "warning_evidence": [],
            "documented_facts": ["Age recorded: 24 years", "SpO2 99%"],
            "patient_reported_info": ["Mild right finger discomfort"],
            "missing_information": [],
            "unclear_or_contradictory": [],
            "ai_flags": [],
            "structured_extraction": {"documented_symptoms": ["Finger discomfort"]},
        }
    )

    emergency_json = json.dumps(
        {
            "summary_text": "Synthetic 64-year-old with central chest tightness, diaphoresis, and SpO2 89%.",
            "warning_category": "Potential Emergency Warning",
            "warning_reason": "Documented central chest tightness with diaphoresis and SpO2 89%.",
            "warning_evidence": [
                "Chief complaint documents chest tightness and diaphoresis",
                "Recorded SpO2 89% below institutional threshold 92%",
            ],
            "documented_facts": ["Age recorded: 64 years", "SpO2 89%", "Heart Rate 132 bpm"],
            "patient_reported_info": ["Central chest tightness and sweating for 25 minutes"],
            "missing_information": [],
            "unclear_or_contradictory": [],
            "ai_flags": ["SpO2 89% documented — immediate bedside verification needed"],
            "structured_extraction": {
                "documented_symptoms": ["Chest tightness", "Diaphoresis"],
                "onset_and_duration": "25 minutes",
            },
        }
    )

    fake_client = FakeGenAIClient([minor_json, emergency_json])
    monkeypatch.setattr(gemini_service, "get_genai_client", lambda: fake_client)

    # 1. Register complete low-acuity minor case first
    res_minor = client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-EMG-LOW",
            "full_name": "Synthetic Minor Case",
            "age": 24,
            "sex": "Female",
            "contact_info": "ext 102",
            "chief_complaint": "Mild sprained right index finger",
            "symptoms": ["Mild finger tenderness"],
            "medical_history": "None reported",
            "allergy_status": "none_reported",
            "medication_status": "none_reported",
            "heart_rate": 72,
            "systolic_bp": 118,
            "diastolic_bp": 74,
            "respiratory_rate": 16,
            "spo2": 99,
            "temperature": 36.7,
        },
        headers=intake_h,
    )
    assert res_minor.status_code == 201

    # 2. Register documented emergency presentation second (with initial critical vitals)
    res_emg = client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-EMG-HIGH",
            "full_name": "Synthetic Emergency Case",
            "age": 64,
            "sex": "Male",
            "contact_info": "ext 109",
            "chief_complaint": "Central chest tightness with diaphoresis",
            "onset_duration": "25 minutes",
            "symptoms": ["Chest tightness", "Diaphoresis"],
            "medical_history": "Hypertension",
            "allergy_status": "none_reported",
            "medication_status": "recorded",
            "current_medications": ["Ramipril 5 mg"],
            "heart_rate": 132,
            "systolic_bp": 152,
            "diastolic_bp": 94,
            "respiratory_rate": 24,
            "spo2": 89,
            "temperature": 36.9,
        },
        headers=intake_h,
    )
    assert res_emg.status_code == 201

    # 3. Verify immediate AI Emergency Warning status & staff priority remains Unassigned until clinician reviews
    emg_patient = client.get("/api/v1/patients/PT-EMG-HIGH", headers=doc_h).json()
    assert emg_patient["ai_warning_category"] == "Potential Emergency Warning"
    assert "89%" in emg_patient["ai_warning_reason"] or "chest tightness" in emg_patient["ai_warning_reason"].lower()
    assert len(emg_patient["ai_warning_evidence"]) >= 1
    assert emg_patient["clinical_priority"] == "Unassigned"  # AI never replaces staff priority

    # 4. Verify immediate AI_EMERGENCY_WARNING notification was created without manual queue refresh
    notifs = client.get("/api/v1/notifications", headers=doc_h).json()["items"]
    emg_notifs = [
        n
        for n in notifs
        if n["patient_code"] == "PT-EMG-HIGH" and n["notification_type"] == "AI_EMERGENCY_WARNING"
    ]
    assert len(emg_notifs) == 1
    assert emg_notifs[0]["severity"] == "high"
    assert emg_notifs[0]["acknowledged"] is False

    # Acknowledge the notification and verify audit trail
    ack_res = client.post(
        f"/api/v1/notifications/{emg_notifs[0]['id']}/acknowledge", headers=doc_h
    )
    assert ack_res.status_code == 200
    assert ack_res.json()["acknowledged"] is True

    # 5. Verify Queue contains emergency_warnings list & suggested review position #1 for PT-EMG-HIGH
    queue_data = client.get("/api/v1/queue", headers=doc_h).json()
    assert queue_data["metrics"]["emergency_warnings"] == 1
    assert [p["patient_code"] for p in queue_data["emergency_warnings"]] == ["PT-EMG-HIGH"]

    item_map = {item["patient_code"]: item for item in queue_data["items"]}
    assert item_map["PT-EMG-HIGH"]["ai_suggested_position"] == 1
    assert item_map["PT-EMG-LOW"]["ai_suggested_position"] == 2

    # Doctor confirms official clinical priority per protocol
    prio_res = client.put(
        "/api/v1/patients/PT-EMG-HIGH/priority",
        json={
            "clinical_priority": "Priority 1 - Immediate",
            "review_status": "In Progress",
            "reason": "Confirmed SpO2 89% and central chest tightness on arrival",
        },
        headers=doc_h,
    )
    assert prio_res.status_code == 200
    assert prio_res.json()["clinical_priority"] == "Priority 1 - Immediate"

    # Audit log contains both AI_EMERGENCY_WARNING_RAISED, NOTIFICATION_ACKNOWLEDGED, and CLINICAL_PRIORITY_ASSIGNED
    audits = client.get("/api/v1/audit-logs", headers=admin_h).json()["items"]
    event_types = {a["event_type"] for a in audits if a["target_id"] == "PT-EMG-HIGH"}
    assert "AI_EMERGENCY_WARNING_RAISED" in event_types
    assert "NOTIFICATION_ACKNOWLEDGED" in event_types
    assert "CLINICAL_PRIORITY_ASSIGNED" in event_types


def test_incomplete_and_unavailable_ai_patients_remain_visible_without_false_negative_safety(
    client, monkeypatch, staff_factory, auth_headers_for
):
    """
    Missing information triggers Additional Assessment Required (never treated as safe/normal),
    and unavailable/failed Gemini never hides patients or stops emergency clinical priority assignment.
    """
    doc = staff_factory(username="safe_doc", role=StaffRole.DOCTOR)
    doc_h = auth_headers_for(doc)

    # Mock Gemini asserting a relaxed warning on an incomplete chart -> protocol enforces Additional Assessment Required
    lax_json = json.dumps(
        {
            "summary_text": "Synthetic incomplete intake with headache.",
            "warning_category": "No AI Warning Identified",
            "warning_reason": "No immediate vital abnormalities recorded yet.",
            "warning_evidence": [],
            "missing_information": ["allergies_not_assessed", "Baseline vitals not recorded"],
            "ai_flags": [],
            "structured_extraction": {"documented_symptoms": ["Headache"]},
        }
    )
    monkeypatch.setattr(gemini_service, "get_genai_client", lambda: FakeGenAIClient([lax_json]))

    partial = client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-INC-01",
            "full_name": "Synthetic Partial Chart",
            "chief_complaint": "Headache since morning",
        },
        headers=doc_h,
    )
    assert partial.status_code == 201
    fetched_partial = client.get("/api/v1/patients/PT-INC-01", headers=doc_h).json()
    assert fetched_partial["ai_warning_category"] == "Additional Assessment Required"
    assert len(fetched_partial["missing_fields"]) > 0

    # Simulate Gemini unavailable/failing on a critical patient -> patient remains visible & doctor assigns Priority 1
    def _broken_client():
        raise ConnectionError("Simulated Gemini outage")

    monkeypatch.setattr(gemini_service, "get_genai_client", _broken_client)

    failed_res = client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-OUTAGE-01",
            "full_name": "Synthetic Outage Case",
            "chief_complaint": "Sudden shortness of breath during Gemini outage",
            "spo2": 88,
        },
        headers=doc_h,
    )
    assert failed_res.status_code == 201

    queue = client.get("/api/v1/queue", headers=doc_h).json()["items"]
    codes = [item["patient_code"] for item in queue]
    assert "PT-OUTAGE-01" in codes
    assert "PT-INC-01" in codes

    outage_item = next(i for i in queue if i["patient_code"] == "PT-OUTAGE-01")
    assert outage_item["ai_status"] == "Failed"
    assert outage_item["ai_warning_category"] == "AI Analysis Pending/Failed"

    # Emergency workflow continues uninterrupted even when Gemini failed
    prio = client.put(
        "/api/v1/patients/PT-OUTAGE-01/priority",
        json={
            "clinical_priority": "Priority 1 - Immediate",
            "reason": "Normal emergency triage protocol during AI outage",
        },
        headers=doc_h,
    )
    assert prio.status_code == 200
