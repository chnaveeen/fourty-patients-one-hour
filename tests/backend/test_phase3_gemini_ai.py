import json
from types import SimpleNamespace
from google.genai import errors as genai_errors

from backend.app.config import get_settings
from backend.app.security.authorization import StaffRole
from backend.app.services import gemini_service


class FakeModelsAPI:
    def __init__(self, responses):
        self._responses = list(responses)
        self.calls = []

    def generate_content(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        next_text = self._responses.pop(0)
        return SimpleNamespace(text=next_text)


class FakeGenAIClient:
    def __init__(self, responses):
        self.models = FakeModelsAPI(responses)


def _create_synthetic_patient(client, headers, code="PT-AI-101"):
    res = client.post(
        "/api/v1/patients",
        json={
            "patient_code": code,
            "full_name": "Synthetic AI Case",
            "chief_complaint": "Persistent dry cough and mild fatigue",
            "symptoms": ["Dry cough", "Fatigue"],
        },
        headers=headers,
    )
    assert res.status_code == 201
    return res.json()


def test_ai_endpoints_require_authentication_and_configured_key(
    client, monkeypatch, staff_factory, auth_headers_for
):
    """Unauthenticated callers receive 401 and missing GEMINI_API_KEY returns 503 without leaking secrets."""
    no_auth = client.post(
        "/api/v1/ai/patients/PT-AI-101/summarize",
        json={"raw_notes": "Synthetic intake note"},
    )
    assert no_auth.status_code == 401

    nurse = staff_factory(username="ai_nurse", role=StaffRole.NURSE)
    nurse_h = auth_headers_for(nurse)
    _create_synthetic_patient(client, nurse_h, code="PT-AI-101")

    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    try:
        unconfigured = client.post(
            "/api/v1/ai/patients/PT-AI-101/summarize",
            json={"raw_notes": "Synthetic intake note"},
            headers=nurse_h,
        )
        assert unconfigured.status_code == 503
        assert unconfigured.json()["error"]["code"] == "AI_NOT_CONFIGURED"
    finally:
        get_settings.cache_clear()


def test_summarize_extracts_documented_facts_strips_prohibited_keys_and_flags_missing(
    client, monkeypatch, staff_factory, auth_headers_for
):
    """
    POST /api/v1/ai/patients/{id}/summarize calls Gemini SDK cleanly,
    strips prohibited diagnosis/triage keys, preserves deterministic missing flags,
    and creates an unapproved draft.
    """
    intake = staff_factory(username="ai_intake", role=StaffRole.INTAKE_STAFF)
    intake_h = auth_headers_for(intake)
    _create_synthetic_patient(client, intake_h, code="PT-AI-201")

    # Simulate an LLM accidentally emitting prohibited keys alongside valid intake extraction
    mocked_json = json.dumps(
        {
            "summary_text": "Synthetic intake note documents 3-day dry cough and mild fatigue.",
            "structured_extraction": {
                "documented_symptoms": ["Dry cough", "Fatigue"],
                "onset_and_duration": "3 days",
                "documented_history": None,
                "documented_allergies": [],
                "documented_medications": [],
                "additional_context": "Arrived accompanied by carer.",
                "diagnosis": "Viral bronchitis (should be stripped)",
                "triage_level": "Urgent (should be stripped)",
                "clinical_priority": 1,
                "prescription": "Amoxicillin (should be stripped)",
            },
            "missing_information": ["Exact symptom onset hour not documented"],
        }
    )
    fake_client = FakeGenAIClient([mocked_json])
    monkeypatch.setattr(gemini_service, "get_genai_client", lambda: fake_client)

    res = client.post(
        "/api/v1/ai/patients/PT-AI-201/summarize",
        json={"raw_notes": "Dry cough for 3 days, accompanied by carer.", "source_language": "en"},
        headers=intake_h,
    )
    assert res.status_code == 201
    data = res.json()

    assert data["status"] == "draft"
    assert data["is_approved"] is False
    assert "not be used to diagnose" in data["safety_disclaimer"].lower()
    assert data["structured_extraction"]["documented_symptoms"] == ["Dry cough", "Fatigue"]
    assert "diagnosis" not in data["structured_extraction"]
    assert "triage_level" not in data["structured_extraction"]
    assert "clinical_priority" not in data["structured_extraction"]
    assert "prescription" not in data["structured_extraction"]

    # Deterministic missing fields + AI-detected gaps are both surfaced
    assert "age" in data["missing_information"]
    assert "allergies_not_assessed" in data["missing_information"]
    assert "Exact symptom onset hour not documented" in data["missing_information"]

    # Verify non-diagnostic system prompt instruction was sent to SDK
    assert len(fake_client.models.calls) == 1
    sys_prompt = fake_client.models.calls[0]["config"].system_instruction
    assert "Do NOT diagnose" in sys_prompt
    assert "Do NOT assign clinical urgency" in sys_prompt


def test_translate_edit_and_staff_approval_workflow_with_rbac_and_audit(
    client, monkeypatch, staff_factory, auth_headers_for
):
    """
    Verify multilingual translation, editable drafts, clinical approval RBAC gate,
    approved_only filtering, and audit logging.
    """
    admin = staff_factory(username="ai_admin", role=StaffRole.ADMINISTRATOR)
    intake = staff_factory(username="ai_intake_2", role=StaffRole.INTAKE_STAFF)
    doctor = staff_factory(username="ai_doctor", role=StaffRole.DOCTOR)

    admin_h = auth_headers_for(admin)
    intake_h = auth_headers_for(intake)
    doc_h = auth_headers_for(doctor)

    _create_synthetic_patient(client, intake_h, code="PT-AI-301")

    initial_json = json.dumps(
        {
            "summary_text": "Patient reports wrist pain after minor fall; allergy status not assessed.",
            "structured_extraction": {
                "documented_symptoms": ["Wrist pain"],
                "onset_and_duration": "1 hour",
                "documented_history": None,
                "documented_allergies": [],
                "documented_medications": [],
                "additional_context": None,
            },
            "missing_information": ["X-ray request status not recorded"],
        }
    )
    translated_text = "El paciente refiere dolor de muñeca tras una caída leve; alergias no evaluadas."

    fake_client = FakeGenAIClient([initial_json, translated_text])
    monkeypatch.setattr(gemini_service, "get_genai_client", lambda: fake_client)

    # 1. Generate draft
    gen_res = client.post(
        "/api/v1/ai/patients/PT-AI-301/summarize",
        json={"raw_notes": "Wrist pain after fall 1h ago."},
        headers=intake_h,
    )
    assert gen_res.status_code == 201
    summary_id = gen_res.json()["id"]

    # 2. Translate summary via mocked Gemini SDK
    tr_res = client.post(
        f"/api/v1/ai/summaries/{summary_id}/translate",
        json={"target_language": "es"},
        headers=intake_h,
    )
    assert tr_res.status_code == 200
    assert tr_res.json()["target_language"] == "es"
    assert tr_res.json()["translated_summary"] == translated_text
    assert tr_res.json()["is_approved"] is False

    # 3. Edit AI-generated documentation
    edit_res = client.put(
        f"/api/v1/ai/summaries/{summary_id}",
        json={
            "summary_text": "Patient reports right wrist pain after minor fall 1h ago; allergy status pending.",
        },
        headers=intake_h,
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["status"] == "edited_draft"
    assert edit_res.json()["is_approved"] is False

    # 4. Before approval, approved_only=true returns empty list
    approved_before = client.get(
        "/api/v1/ai/patients/PT-AI-301/summaries?approved_only=true",
        headers=doc_h,
    )
    assert approved_before.status_code == 200
    assert approved_before.json() == []

    # 5. Intake Staff cannot approve AI documentation (403)
    intake_approve = client.post(
        f"/api/v1/ai/summaries/{summary_id}/approve",
        json={"approved": True, "review_notes": "Attempted by intake"},
        headers=intake_h,
    )
    assert intake_approve.status_code == 403
    assert intake_approve.json()["error"]["code"] == "INSUFFICIENT_PERMISSIONS"

    # 6. Doctor approves AI documentation
    doc_approve = client.post(
        f"/api/v1/ai/summaries/{summary_id}/approve",
        json={"approved": True, "review_notes": "Verified against patient intake sheet"},
        headers=doc_h,
    )
    assert doc_approve.status_code == 200
    assert doc_approve.json()["status"] == "approved"
    assert doc_approve.json()["is_approved"] is True
    assert doc_approve.json()["approved_by_staff_id"] == doctor.id

    approved_after = client.get(
        "/api/v1/ai/patients/PT-AI-301/summaries?approved_only=true",
        headers=doc_h,
    )
    assert len(approved_after.json()) == 1

    # 7. Editing an approved summary resets approval so staff must re-verify
    re_edit = client.put(
        f"/api/v1/ai/summaries/{summary_id}",
        json={"summary_text": "Amended note requiring re-approval."},
        headers=doc_h,
    )
    assert re_edit.status_code == 200
    assert re_edit.json()["is_approved"] is False
    assert re_edit.json()["status"] == "edited_draft"

    # 8. Verify audit logs captured AI lifecycle events
    audit_res = client.get("/api/v1/audit-logs?page_size=50", headers=admin_h)
    assert audit_res.status_code == 200
    event_types = {item["event_type"] for item in audit_res.json()["items"]}
    assert "AI_SUMMARY_GENERATED" in event_types
    assert "AI_SUMMARY_TRANSLATED" in event_types
    assert "AI_SUMMARY_EDITED" in event_types
    assert "AI_SUMMARY_APPROVED" in event_types


def test_gemini_api_errors_invalid_key_quota_network_and_malformed_json(
    client, monkeypatch, staff_factory, auth_headers_for
):
    """Verify sanitized HTTP error mapping for invalid keys, quota exhaustion, network failures, and bad JSON."""
    doctor = staff_factory(username="ai_err_doc", role=StaffRole.DOCTOR)
    doc_h = auth_headers_for(doctor)
    _create_synthetic_patient(client, doc_h, code="PT-AI-ERR")

    class ErrorClient:
        def __init__(self, exc):
            self._exc = exc
            self.models = self

        def generate_content(self, **_kwargs):
            raise self._exc

    # 1. Invalid API key
    invalid_key_exc = genai_errors.APIError(
        400,
        {"error": {"status": "INVALID_ARGUMENT", "message": "API_KEY_INVALID: bad secret AIzaSyFake"}},
    )
    monkeypatch.setattr(gemini_service, "get_genai_client", lambda: ErrorClient(invalid_key_exc))
    r_auth = client.post(
        "/api/v1/ai/patients/PT-AI-ERR/summarize",
        json={"raw_notes": "Synthetic note"},
        headers=doc_h,
    )
    assert r_auth.status_code == 502
    assert r_auth.json()["error"]["code"] == "AI_AUTH_ERROR"
    assert "AIzaSyFake" not in r_auth.text

    # 2. Quota exceeded (429 RESOURCE_EXHAUSTED)
    quota_exc = genai_errors.APIError(
        429,
        {"error": {"status": "RESOURCE_EXHAUSTED", "message": "Quota exceeded"}},
    )
    monkeypatch.setattr(gemini_service, "get_genai_client", lambda: ErrorClient(quota_exc))
    r_quota = client.post(
        "/api/v1/ai/patients/PT-AI-ERR/summarize",
        json={"raw_notes": "Synthetic note"},
        headers=doc_h,
    )
    assert r_quota.status_code == 429
    assert r_quota.json()["error"]["code"] == "AI_QUOTA_EXCEEDED"

    # 3. Network / connection failure
    monkeypatch.setattr(
        gemini_service,
        "get_genai_client",
        lambda: ErrorClient(ConnectionError("DNS resolution failed")),
    )
    r_net = client.post(
        "/api/v1/ai/patients/PT-AI-ERR/summarize",
        json={"raw_notes": "Synthetic note"},
        headers=doc_h,
    )
    assert r_net.status_code == 503
    assert r_net.json()["error"]["code"] == "AI_NETWORK_ERROR"

    # 4. Non-JSON model response
    monkeypatch.setattr(
        gemini_service,
        "get_genai_client",
        lambda: FakeGenAIClient(["Not valid JSON at all"]),
    )
    r_bad_json = client.post(
        "/api/v1/ai/patients/PT-AI-ERR/summarize",
        json={"raw_notes": "Synthetic note"},
        headers=doc_h,
    )
    assert r_bad_json.status_code == 502
    assert r_bad_json.json()["error"]["code"] == "AI_RESPONSE_INVALID"
