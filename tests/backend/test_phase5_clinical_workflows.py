from datetime import datetime, timedelta, timezone
import json
from types import SimpleNamespace
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from backend.app import create_app
from backend.app.database import create_db_engine, get_db, init_db
from backend.app.models.patient import Patient
from backend.app.security.authorization import StaffRole
from backend.app.services import gemini_service
from simulation.simulate_40_patients import run_forty_patient_simulation


def test_persistent_vitals_reassessments_and_notifications(
    client, db_session, staff_factory, auth_headers_for
):
    """Verify vital signs (including partial), reassessments, review-category RBAC, and notifications."""
    nurse = staff_factory(username="p5_nurse", role=StaffRole.NURSE)
    intake = staff_factory(username="p5_intake", role=StaffRole.INTAKE_STAFF)
    nurse_h = auth_headers_for(nurse)
    intake_h = auth_headers_for(intake)

    # Create patient 40m ago with Immediate review so reassessment is overdue
    res = client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-P5-001",
            "full_name": "Synthetic Phase 5 Case",
            "age": 55,
            "sex": "Female",
            "arrival_time": (datetime.now(timezone.utc) - timedelta(minutes=40)).isoformat(),
            "chief_complaint": "Acute wheeze",
            "review_category": "Immediate review",
        },
        headers=intake_h,
    )
    assert res.status_code == 201

    # Record partial vital signs with low SpO2 (90%) and missing Temperature
    v_res = client.post(
        "/api/v1/patients/PT-P5-001/vitals",
        json={
            "heart_rate": 116,
            "systolic_bp": 132,
            "diastolic_bp": 82,
            "respiratory_rate": 25,
            "spo2": 90,
            "temperature": None,
            "consciousness": "Alert",
            "notes": "Temp not measured yet",
        },
        headers=nurse_h,
    )
    assert v_res.status_code == 201
    v_data = v_res.json()
    assert v_data["recorded_by_name"] == nurse.full_name
    assert "Temperature" in v_data["missing_parameters"]
    assert any("SpO2" in item for item in v_data["flagged_parameters"])
    assert any("Respiratory Rate" in item for item in v_data["flagged_parameters"])

    # Historical vitals retrieval
    v_list = client.get("/api/v1/patients/PT-P5-001/vitals", headers=intake_h)
    assert v_list.status_code == 200
    assert len(v_list.json()) == 1

    # Notifications include both overdue reassessment, incomplete record, and vital alert
    n_res = client.get("/api/v1/notifications", headers=nurse_h)
    assert n_res.status_code == 200
    n_data = n_res.json()
    types = {item["notification_type"] for item in n_data["items"]}
    assert "VITAL_ALERT" in types
    assert "REASSESSMENT_OVERDUE" in types
    assert "INCOMPLETE_RECORD" in types

    # Intake Staff cannot change clinical review category or log clinical reassessment (403)
    intake_cat = client.put(
        "/api/v1/patients/PT-P5-001/review-category",
        json={"review_category": "Urgent review", "reason": "Attempted by intake"},
        headers=intake_h,
    )
    assert intake_cat.status_code == 403

    intake_ra = client.post(
        "/api/v1/patients/PT-P5-001/reassessments",
        json={"outcome": "Checked", "notes": "Attempted by intake"},
        headers=intake_h,
    )
    assert intake_ra.status_code == 403

    # Nurse updates review category with reason and completes reassessment
    cat_res = client.put(
        "/api/v1/patients/PT-P5-001/review-category",
        json={"review_category": "Urgent review", "reason": "SpO2 improved after nebuliser"},
        headers=nurse_h,
    )
    assert cat_res.status_code == 200
    assert cat_res.json()["review_category"] == "Urgent review"

    ra_res = client.post(
        "/api/v1/patients/PT-P5-001/reassessments",
        json={
            "outcome": "Condition improving — maintain Urgent review",
            "notes": "Breathing settled; repeat check in 30m.",
        },
        headers=nurse_h,
    )
    assert ra_res.status_code == 201
    assert ra_res.json()["acknowledged"] is True

    # Overdue reassessment notification was auto-acknowledged on reassessment completion
    n_after = client.get("/api/v1/notifications", headers=nurse_h).json()
    overdue_items = [
        item for item in n_after["items"] if item["notification_type"] == "REASSESSMENT_OVERDUE"
    ]
    assert all(item["acknowledged"] is True for item in overdue_items)

    # Acknowledge remaining unread notifications via API
    ack_all = client.post("/api/v1/notifications/acknowledge-all", headers=nurse_h)
    assert ack_all.status_code == 200
    assert ack_all.json()["acknowledged_count"] >= 1


def test_database_persistence_across_application_restarts(tmp_path):
    """Verify patient, vital signs, reassessment, and notification records survive app/engine restart."""
    db_file = tmp_path / "persistent_restart.db"
    db_url = f"sqlite:///{db_file}"

    # --- App Session 1 ---
    engine_1 = create_db_engine(db_url)
    init_db(target_engine=engine_1)
    Session1 = sessionmaker(autocommit=False, autoflush=False, bind=engine_1, future=True)

    app_1 = create_app()

    def override_db_1():
        db = Session1()
        try:
            yield db
        finally:
            db.close()

    app_1.dependency_overrides[get_db] = override_db_1

    with Session1() as db:
        from backend.app.models.user import Staff
        from backend.app.security.authentication import create_access_token, hash_password
        from backend.app.security.authorization import AccountStatus

        doc = Staff(
            staff_code="STF-PERSIST-1",
            full_name="Dr. Persist Test",
            username="persist_doc",
            email="persist_doc@hospital.example",
            password_hash=hash_password("SyntheticPersistPass123!"),
            role=StaffRole.DOCTOR.value,
            account_status=AccountStatus.ACTIVE.value,
        )
        db.add(doc)
        db.commit()
        db.refresh(doc)
        token, _ = create_access_token(staff_id=doc.id, username=doc.username, role=doc.role)

    headers = {"Authorization": f"Bearer {token}"}

    with TestClient(app_1) as client_1:
        assert (
            client_1.post(
                "/api/v1/patients",
                json={
                    "patient_code": "PT-PERSIST-01",
                    "full_name": "Synthetic Persistence Patient",
                    "chief_complaint": "Persistent shoulder pain",
                },
                headers=headers,
            ).status_code
            == 201
        )
        assert (
            client_1.post(
                "/api/v1/patients/PT-PERSIST-01/vitals",
                json={"heart_rate": 84, "spo2": 98, "notes": "Baseline"},
                headers=headers,
            ).status_code
            == 201
        )
        assert (
            client_1.post(
                "/api/v1/patients/PT-PERSIST-01/reassessments",
                json={"outcome": "Stable", "notes": "Persisted check"},
                headers=headers,
            ).status_code
            == 201
        )
        notif_list = client_1.get("/api/v1/notifications", headers=headers).json()["items"]
        assert len(notif_list) >= 1
        assert (
            client_1.post(
                f"/api/v1/notifications/{notif_list[0]['id']}/acknowledge", headers=headers
            ).status_code
            == 200
        )

    app_1.dependency_overrides.clear()
    engine_1.dispose()

    # --- App Session 2 (Fresh FastAPI app + Engine pointing at same SQLite DB) ---
    engine_2 = create_db_engine(db_url)
    Session2 = sessionmaker(autocommit=False, autoflush=False, bind=engine_2, future=True)
    app_2 = create_app()

    def override_db_2():
        db = Session2()
        try:
            yield db
        finally:
            db.close()

    app_2.dependency_overrides[get_db] = override_db_2

    try:
        with TestClient(app_2) as client_2:
            q_res = client_2.get("/api/v1/queue", headers=headers)
            assert q_res.status_code == 200
            items = q_res.json()["items"]
            assert len(items) == 1
            assert items[0]["patient_code"] == "PT-PERSIST-01"
            assert items[0]["latest_vitals"]["heart_rate"] == 84
            assert len(items[0]["reassessments"]) == 1

            v_res = client_2.get("/api/v1/patients/PT-PERSIST-01/vitals", headers=headers)
            assert v_res.status_code == 200
            assert len(v_res.json()) == 1

            n_res = client_2.get("/api/v1/notifications", headers=headers)
            assert n_res.status_code == 200
            assert any(item["acknowledged"] is True for item in n_res.json()["items"])
    finally:
        app_2.dependency_overrides.clear()
        engine_2.dispose()


def test_gemini_pii_redaction_safeguard(client, monkeypatch, staff_factory, auth_headers_for):
    """Ensure identifiable patient full_name, contact_info, phone, and email are never sent to Gemini."""
    doc = staff_factory(username="pii_doc", role=StaffRole.DOCTOR)
    doc_h = auth_headers_for(doc)

    client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-PII-1",
            "full_name": "Jordan Exampleton",
            "contact_info": "555-987-6543",
            "chief_complaint": "Sprained left wrist",
        },
        headers=doc_h,
    )

    captured_prompts = []

    class InspectingModels:
        def generate_content(self, *, model, contents, config):
            captured_prompts.append(contents)
            return SimpleNamespace(
                text=json.dumps(
                    {
                        "summary_text": "Patient presents with left wrist sprain.",
                        "structured_extraction": {"documented_symptoms": ["Wrist pain"]},
                        "missing_information": [],
                    }
                )
            )

    monkeypatch.setattr(
        gemini_service,
        "get_genai_client",
        lambda: SimpleNamespace(models=InspectingModels()),
    )

    res = client.post(
        "/api/v1/ai/patients/PT-PII-1/summarize",
        json={
            "raw_notes": (
                "Jordan Exampleton called from 555-987-6543 and emailed jordan@example.org "
                "prior to arrival with wrist pain."
            )
        },
        headers=doc_h,
    )
    assert res.status_code == 201
    assert len(captured_prompts) == 1
    sent_payload = captured_prompts[0]
    assert "Jordan Exampleton" not in sent_payload
    assert "555-987-6543" not in sent_payload
    assert "jordan@example.org" not in sent_payload
    assert "[PATIENT]" in sent_payload
    assert "[EMAIL REDACTED]" in sent_payload


def test_forty_patients_one_hour_surge_simulation(client, staff_factory, auth_headers_for):
    """Simulate 40 synthetic patient arrivals within 60 minutes and verify live queue & arrival stats."""
    intake = staff_factory(username="sim_intake", role=StaffRole.INTAKE_STAFF)
    doctor = staff_factory(username="sim_doc", role=StaffRole.DOCTOR)
    intake_h = auth_headers_for(intake)
    doc_h = auth_headers_for(doctor)

    report = run_forty_patient_simulation(
        client, intake_headers=intake_h, clinical_headers=doc_h
    )
    assert report["patients_registered"] == 40
    assert report["arrival_stats"]["total_arrivals"] == 40
    assert report["arrival_stats"]["total_active_patients"] == 40
    assert len(report["arrival_stats"]["buckets"]) == 6
    assert sum(b["arrivals"] for b in report["arrival_stats"]["buckets"]) == 40
    assert report["queue_metrics"]["total_patients"] == 40
    assert report["queue_metrics"]["incomplete_records"] >= 10
    assert report["notifications_generated"] >= 10
    print("FORTY_PATIENT_SIMULATION:", json.dumps(report))
