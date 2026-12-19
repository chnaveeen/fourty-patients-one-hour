import os
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import sessionmaker

from backend.app import create_app
from backend.app.config import get_settings
from backend.app.database import create_db_engine, get_db, init_db
from backend.app.models.user import Staff
from backend.app.safety.protocol_adapter import PROHIBITED_DECISION_KEYS
from backend.app.security.authentication import create_access_token, hash_password
from backend.app.security.authorization import AccountStatus, StaffRole


def _has_live_gemini_key() -> bool:
    get_settings.cache_clear()
    settings = get_settings()
    return bool(settings.gemini_api_key and settings.gemini_api_key.strip())


RUN_LIVE = os.getenv("RUN_LIVE_GEMINI_TESTS", "").strip() == "1"


@pytest.mark.skipif(
    not RUN_LIVE and not _has_live_gemini_key(),
    reason="Live Gemini integration test requires GEMINI_API_KEY in backend/.env (or RUN_LIVE_GEMINI_TESTS=1).",
)
def test_live_gemini_intake_summarisation_extraction_and_translation(tmp_path):
    """
    Live integration test against Google's Gemini API via Google GenAI SDK.

    Reads GEMINI_API_KEY and GEMINI_MODEL from backend/.env (or root .env).
    Uses synthetic patient data only and verifies safety guardrails end-to-end.
    """
    get_settings.cache_clear()
    settings = get_settings()
    assert settings.gemini_api_key and settings.gemini_api_key.strip(), (
        "GEMINI_API_KEY must be set in backend/.env to run live Gemini integration tests."
    )

    db_file = tmp_path / "live_gemini_test.db"
    engine = create_db_engine(f"sqlite:///{db_file}")
    init_db(target_engine=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)

    app = create_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestingSession() as db:
            doctor = Staff(
                staff_code="STF-LIVE-1",
                full_name="Dr. Live Tester (Synthetic)",
                username="live_tester",
                email="live_tester.synthetic@hospital.example",
                password_hash=hash_password("SyntheticLivePass123!"),
                role=StaffRole.DOCTOR.value,
                account_status=AccountStatus.ACTIVE.value,
            )
            db.add(doctor)
            db.commit()
            db.refresh(doctor)
            token, _ = create_access_token(
                staff_id=doctor.id,
                username=doctor.username,
                role=doctor.role,
            )

        headers = {"Authorization": f"Bearer {token}"}

        with TestClient(app) as client:
            # 1. Create synthetic patient with intentionally missing allergy & medication info
            pt_res = client.post(
                "/api/v1/patients",
                json={
                    "patient_code": "PT-LIVE-001",
                    "full_name": "Synthetic Live Case",
                    "age": 48,
                    "sex": "Female",
                    "chief_complaint": "Right ankle swelling and discomfort after walking",
                    "symptoms": ["Ankle swelling", "Localised tenderness"],
                    "medical_history": "No chronic conditions reported (synthetic)",
                },
                headers=headers,
            )
            assert pt_res.status_code == 201

            # 2. Live Gemini summarisation + structured extraction + missing info detection
            sum_res = client.post(
                "/api/v1/ai/patients/PT-LIVE-001/summarize",
                json={
                    "raw_notes": (
                        "Synthetic intake note: Twisted right ankle 90 minutes ago stepping off kerb. "
                        "Ice pack applied at home. Allergy status and regular medications not yet asked."
                    ),
                    "source_language": "en",
                },
                headers=headers,
            )
            assert sum_res.status_code == 201, sum_res.text
            summary_data = sum_res.json()

            assert summary_data["model_name"] == settings.gemini_model
            assert summary_data["status"] == "draft"
            assert summary_data["is_approved"] is False
            assert len(summary_data["summary_text"].strip()) > 10
            assert isinstance(summary_data["structured_extraction"], dict)
            assert "allergies_not_assessed" in summary_data["missing_information"]
            assert "medications_not_assessed" in summary_data["missing_information"]
            for key in PROHIBITED_DECISION_KEYS:
                assert key not in summary_data["structured_extraction"]
            assert settings.gemini_api_key not in str(summary_data)

            # 3. Live Gemini multilingual translation (Spanish)
            tr_res = client.post(
                f"/api/v1/ai/summaries/{summary_data['id']}/translate",
                json={"target_language": "Spanish"},
                headers=headers,
            )
            assert tr_res.status_code == 200, tr_res.text
            tr_data = tr_res.json()
            assert tr_data["target_language"] == "Spanish"
            assert tr_data["translated_summary"] and len(tr_data["translated_summary"].strip()) > 10
            assert tr_data["is_approved"] is False
            assert settings.gemini_api_key not in str(tr_data)

            print("LIVE_GEMINI_MODEL:", summary_data["model_name"])
            print("LIVE_GEMINI_SUMMARY:", summary_data["summary_text"])
            print("LIVE_GEMINI_EXTRACTION:", summary_data["structured_extraction"])
            print("LIVE_GEMINI_MISSING:", summary_data["missing_information"])
            print("LIVE_GEMINI_TRANSLATION:", tr_data["translated_summary"])
    finally:
        app.dependency_overrides.clear()
        engine.dispose()
