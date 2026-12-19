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


def test_automatic_background_gemini_on_registration_and_update(
    client, monkeypatch, staff_factory, auth_headers_for
):
    """
    Saving a patient automatically runs Gemini analysis in the background without any manual trigger.
    Relevant updates automatically trigger reanalysis while preserving previous versions.
    """
    intake = staff_factory(username="auto_intake", role=StaffRole.INTAKE_STAFF)
    intake_h = auth_headers_for(intake)

    first_json = json.dumps(
        {
            "summary_text": "Synthetic intake notes 45-year-old with dizziness for 1 hour.",
            "documented_facts": ["Age recorded: 45 years", "Heart rate 108 bpm"],
            "patient_reported_info": ["Reports feeling lightheaded since standing up"],
            "missing_information": ["Allergy status unknown", "Medications not assessed"],
            "unclear_or_contradictory": ["Time of last meal not confirmed"],
            "ai_flags": ["Heart rate 108 bpm documented — verify patient haemodynamics"],
            "structured_extraction": {
                "documented_symptoms": ["Dizziness", "Lightheadedness"],
                "onset_and_duration": "1 hour",
                "documented_history": None,
                "documented_allergies": [],
                "documented_medications": [],
                "additional_context": None,
            },
        }
    )
    second_json = json.dumps(
        {
            "summary_text": "Updated summary: 45-year-old with dizziness (1 hour); Penicillin allergy documented.",
            "documented_facts": ["Age recorded: 45 years", "Allergy: Penicillin"],
            "patient_reported_info": ["Dizziness on standing"],
            "missing_information": ["Medication names not provided"],
            "unclear_or_contradictory": [],
            "ai_flags": ["Allergy to Penicillin documented"],
            "structured_extraction": {
                "documented_symptoms": ["Dizziness"],
                "onset_and_duration": "1 hour",
                "documented_history": None,
                "documented_allergies": ["Penicillin"],
                "documented_medications": [],
                "additional_context": None,
            },
        }
    )

    fake_client = FakeGenAIClient([first_json, second_json])
    monkeypatch.setattr(gemini_service, "get_genai_client", lambda: fake_client)

    create_res = client.post(
        "/api/v1/patients",
        json={
            "full_name": "Synthetic Auto AI Patient",
            "age": 45,
            "chief_complaint": "Sudden dizziness when standing",
            "onset_duration": "1 hour",
            "symptoms": ["Dizziness"],
            "heart_rate": 108,
        },
        headers=intake_h,
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["patient_code"].startswith("PT-")

    # Starlette TestClient runs BackgroundTasks before returning, so analysis v1 is now Completed
    summaries_v1 = client.get(
        f"/api/v1/ai/patients/{created['patient_code']}/summaries", headers=intake_h
    ).json()
    assert len(summaries_v1) == 1
    assert summaries_v1[0]["version_number"] == 1
    assert summaries_v1[0]["job_status"] == "Completed"
    assert "Age recorded: 45 years" in summaries_v1[0]["documented_facts"]
    assert "Reports feeling lightheaded since standing up" in summaries_v1[0]["patient_reported_info"]
    assert "Time of last meal not confirmed" in summaries_v1[0]["unclear_or_contradictory"]
    assert "Heart rate 108 bpm documented — verify patient haemodynamics" in summaries_v1[0]["ai_flags"]

    # Update allergy details -> triggers automatic reanalysis v2 while keeping v1
    upd_res = client.put(
        f"/api/v1/patients/{created['patient_code']}",
        json={"allergy_status": "recorded", "allergies": ["Penicillin"]},
        headers=intake_h,
    )
    assert upd_res.status_code == 200

    summaries_v2 = client.get(
        f"/api/v1/ai/patients/{created['patient_code']}/summaries", headers=intake_h
    ).json()
    assert len(summaries_v2) == 2
    assert {s["version_number"] for s in summaries_v2} == {1, 2}
    assert len(fake_client.models.calls) == 2


def test_ai_failure_handling_and_retry_only_when_failed(
    client, monkeypatch, staff_factory, auth_headers_for
):
    """
    When Gemini fails during background registration analysis, patient creation succeeds cleanly,
    ai_status is Marked Failed, and retry endpoint works strictly on Failed jobs (409 once Completed).
    """
    doc = staff_factory(username="fail_doc", role=StaffRole.DOCTOR)
    doc_h = auth_headers_for(doc)

    # Initial registration runs with no GEMINI_API_KEY (offline fixture), causing graceful Failed status
    res = client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-FAIL-01",
            "full_name": "Synthetic Fail Recovery",
            "chief_complaint": "Mild fever since morning",
        },
        headers=doc_h,
    )
    assert res.status_code == 201

    fetched = client.get("/api/v1/patients/PT-FAIL-01", headers=doc_h).json()
    assert fetched["ai_status"] == "Failed"

    summaries = client.get("/api/v1/ai/patients/PT-FAIL-01/summaries", headers=doc_h).json()
    assert len(summaries) == 1
    assert summaries[0]["job_status"] == "Failed"
    assert "temporarily unavailable" in summaries[0]["error_message"].lower()

    # Configure fake client and call Retry -> should succeed and replace failed stub cleanly
    ok_json = json.dumps(
        {
            "summary_text": "Recovered intake summary for mild fever.",
            "documented_facts": ["Chief complaint: Mild fever since morning"],
            "patient_reported_info": [],
            "missing_information": ["age"],
            "unclear_or_contradictory": [],
            "ai_flags": [],
            "structured_extraction": {"documented_symptoms": ["Fever"]},
        }
    )
    monkeypatch.setattr(gemini_service, "get_genai_client", lambda: FakeGenAIClient([ok_json]))

    retry_res = client.post("/api/v1/ai/patients/PT-FAIL-01/retry", headers=doc_h)
    assert retry_res.status_code == 200
    assert retry_res.json()["job_status"] == "Completed"
    assert retry_res.json()["summary_text"] == "Recovered intake summary for mild fever."

    # Retrying again when already Completed is rejected (prevents duplicate records)
    dup_retry = client.post("/api/v1/ai/patients/PT-FAIL-01/retry", headers=doc_h)
    assert dup_retry.status_code == 409
    assert dup_retry.json()["error"]["code"] == "AI_RETRY_NOT_ALLOWED"


def test_staff_controlled_priority_rbac_queue_sorting_and_audit(
    client, staff_factory, auth_headers_for
):
    """
    Only Doctor and Administrator can assign clinical priority; Nurse & Intake receive 403.
    Queue sorts strictly by staff-assigned priority and arrival time, never AI urgency.
    """
    admin = staff_factory(username="prio_admin", role=StaffRole.ADMINISTRATOR)
    doc = staff_factory(username="prio_doc", role=StaffRole.DOCTOR)
    nurse = staff_factory(username="prio_nurse", role=StaffRole.NURSE)
    intake = staff_factory(username="prio_intake", role=StaffRole.INTAKE_STAFF)

    admin_h = auth_headers_for(admin)
    doc_h = auth_headers_for(doc)
    nurse_h = auth_headers_for(nurse)
    intake_h = auth_headers_for(intake)

    for code, complaint in [
        ("PT-PR-1", "Minor ankle sprain"),
        ("PT-PR-2", "Unassessed new arrival"),
        ("PT-PR-3", "Severe dyspnoea"),
    ]:
        r = client.post(
            "/api/v1/patients",
            json={"patient_code": code, "full_name": f"Case {code}", "chief_complaint": complaint},
            headers=intake_h,
        )
        assert r.status_code == 201

    # Nurse & Intake cannot assign official clinical priority (403)
    for forbidden_h in (nurse_h, intake_h):
        forb = client.put(
            "/api/v1/patients/PT-PR-3/priority",
            json={"clinical_priority": "Priority 1 - Immediate", "reason": "Protocol check"},
            headers=forbidden_h,
        )
        assert forb.status_code == 403

    # Doctor assigns Priority 4 to PT-PR-1 and Priority 1 to PT-PR-3; PT-PR-2 remains Unassigned
    r1 = client.put(
        "/api/v1/patients/PT-PR-1/priority",
        json={
            "clinical_priority": "Priority 4 - Standard",
            "review_status": "In Progress",
            "assigned_staff_id": nurse.id,
            "reason": "Stable vitals and minor sprain per institutional protocol",
        },
        headers=doc_h,
    )
    assert r1.status_code == 200
    assert r1.json()["clinical_priority"] == "Priority 4 - Standard"
    assert r1.json()["priority_assigned_by_name"] == doc.full_name

    r3 = client.put(
        "/api/v1/patients/PT-PR-3/priority",
        json={
            "clinical_priority": "Priority 1 - Immediate",
            "review_status": "Staff Review Required",
            "assigned_staff_id": doc.id,
            "reason": "Immediate bedside clinician evaluation needed",
        },
        headers=doc_h,
    )
    assert r3.status_code == 200

    # Queue snapshot puts Priority 1 first, Unassigned second (awaiting assessment), Priority 4 after
    queue_items = client.get("/api/v1/queue", headers=nurse_h).json()["items"]
    ordered_codes = [item["patient_code"] for item in queue_items]
    assert ordered_codes == ["PT-PR-3", "PT-PR-2", "PT-PR-1"]

    # Audit logs record CLINICAL_PRIORITY_ASSIGNED
    audits = client.get("/api/v1/audit-logs", headers=admin_h).json()["items"]
    assert any(
        a["event_type"] == "CLINICAL_PRIORITY_ASSIGNED" and a["target_id"] == "PT-PR-3"
        for a in audits
    )


def test_numeric_patient_code_lookup_protocol_notice_and_ack_rbac(
    client, staff_factory, auth_headers_for
):
    """
    Numeric patient_code matching another patient's numeric PK does not raise 500;
    queue returns protocol limitation notice; notification acknowledgement requires clinical staff.
    """
    nurse = staff_factory(username="ack_nurse", role=StaffRole.NURSE)
    intake = staff_factory(username="ack_intake", role=StaffRole.INTAKE_STAFF)
    nurse_h = auth_headers_for(nurse)
    intake_h = auth_headers_for(intake)

    r1 = client.post(
        "/api/v1/patients",
        json={"patient_code": "PT-NUM-1", "full_name": "First Case", "chief_complaint": "Sprain"},
        headers=intake_h,
    )
    assert r1.status_code == 201

    # Second patient has numeric patient_code '1' colliding with first patient's PK id=1
    r2 = client.post(
        "/api/v1/patients",
        json={"patient_code": "01", "full_name": "Numeric Code Case", "chief_complaint": "Chest pain"},
        headers=intake_h,
    )
    assert r2.status_code == 201

    lookup_by_code = client.get("/api/v1/patients/01", headers=nurse_h)
    assert lookup_by_code.status_code == 200
    assert lookup_by_code.json()["patient_code"] == "01"

    health = client.get("/api/v1/health").json()
    assert "ai_configured" in health
    assert "approved_protocol_configured" in health

    queue_data = client.get("/api/v1/queue", headers=nurse_h).json()
    assert "approved_protocol_configured" in queue_data
    assert "protocol_notice" in queue_data

    notifs = client.get("/api/v1/notifications", headers=nurse_h).json()["items"]
    assert len(notifs) >= 1
    nid = notifs[0]["id"]

    # Intake Staff cannot acknowledge clinical alerts (403)
    forb = client.post(f"/api/v1/notifications/{nid}/acknowledge", headers=intake_h)
    assert forb.status_code == 403

    ok = client.post(f"/api/v1/notifications/{nid}/acknowledge", headers=nurse_h)
    assert ok.status_code == 200
    assert ok.json()["acknowledged"] is True
