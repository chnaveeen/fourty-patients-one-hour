from sqlalchemy import text

from backend.app.database import check_database_connection
from backend.app.security.authentication import verify_password


def test_fastapi_startup_and_swagger_docs(client):
    """FastAPI app starts cleanly and exposes Swagger/OpenAPI documentation."""
    docs_res = client.get("/docs")
    assert docs_res.status_code == 200

    schema_res = client.get("/openapi.json")
    assert schema_res.status_code == 200
    schema = schema_res.json()
    assert "/api/v1/health" in schema["paths"]
    assert "/api/v1/auth/login" in schema["paths"]
    assert "/api/v1/patients" in schema["paths"]
    assert "/api/v1/staff" in schema["paths"]
    assert "/api/v1/audit-logs" in schema["paths"]


def test_database_connection_fixture(db_session):
    """Database session executes connectivity probe cleanly."""
    assert check_database_connection(db_session) is True
    val = db_session.execute(text("SELECT 1")).scalar()
    assert val == 1


def test_health_endpoint(client):
    """GET /api/v1/health reports healthy status and database connectivity."""
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["database"] == "connected"
    assert data["clinical_safety_mode"] == "staff-decision-support-only"


def test_create_patient_full_and_partial(client, admin_headers):
    """
    POST /api/v1/patients creates synthetic records and flags missing fields
    without treating missing information as normal.
    """
    partial_payload = {
        "full_name": "Synthetic Case Alpha",
        "chief_complaint": "Acute right ankle pain",
    }
    res = client.post("/api/v1/patients", json=partial_payload, headers=admin_headers)
    assert res.status_code == 201
    created = res.json()
    assert created["patient_code"].startswith("PT-")
    assert created["age"] is None
    assert created["allergy_status"] == "not_assessed"
    assert created["medication_status"] == "not_assessed"
    assert created["review_category"] == "Needs review"
    assert "age" in created["missing_fields"]
    assert "allergies_not_assessed" in created["missing_fields"]

    full_payload = {
        "patient_code": "PT-9001",
        "full_name": "Synthetic Case Beta",
        "age": 61,
        "sex": "Female",
        "contact_info": "Carer ext 404 (synthetic)",
        "chief_complaint": "Shortness of breath",
        "symptoms": ["Dyspnoea", "Mild wheeze"],
        "medical_history": "Mild asthma (synthetic)",
        "allergies": ["Penicillin"],
        "allergy_status": "recorded",
        "current_medications": ["Salbutamol inhaler"],
        "medication_status": "recorded",
        "review_category": "Urgent review",
    }
    res_full = client.post("/api/v1/patients", json=full_payload, headers=admin_headers)
    assert res_full.status_code == 201
    full_data = res_full.json()
    assert full_data["patient_code"] == "PT-9001"
    assert full_data["review_category"] == "Urgent review"
    assert "allergies_not_assessed" not in full_data["missing_fields"]


def test_list_and_retrieve_patients(client, admin_headers):
    """GET /api/v1/patients supports pagination, search, and detail retrieval by ID or code."""
    for idx in range(3):
        res = client.post(
            "/api/v1/patients",
            json={
                "patient_code": f"PT-80{idx}",
                "full_name": f"Synthetic Patient {idx}",
                "chief_complaint": "Dizziness" if idx == 1 else "Minor laceration",
            },
            headers=admin_headers,
        )
        assert res.status_code == 201

    list_res = client.get("/api/v1/patients?page=1&page_size=2", headers=admin_headers)
    assert list_res.status_code == 200
    body = list_res.json()
    assert body["total"] == 3
    assert len(body["items"]) == 2
    assert body["total_pages"] == 2

    search_res = client.get("/api/v1/patients?search=Dizziness", headers=admin_headers)
    assert search_res.status_code == 200
    assert search_res.json()["total"] == 1
    assert search_res.json()["items"][0]["patient_code"] == "PT-801"

    by_code = client.get("/api/v1/patients/PT-801", headers=admin_headers)
    assert by_code.status_code == 200
    numeric_id = by_code.json()["id"]

    by_id = client.get(f"/api/v1/patients/{numeric_id}", headers=admin_headers)
    assert by_id.status_code == 200
    assert by_id.json()["patient_code"] == "PT-801"

    missing = client.get("/api/v1/patients/PT-UNKNOWN", headers=admin_headers)
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "PATIENT_NOT_FOUND"


def test_update_and_archive_patient(client, admin_headers):
    """PUT updates patient records and DELETE performs controlled archival rather than hard delete."""
    created = client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-7001",
            "full_name": "Synthetic Case Gamma",
            "chief_complaint": "Headache",
        },
        headers=admin_headers,
    ).json()

    update_res = client.put(
        "/api/v1/patients/PT-7001",
        json={
            "age": 45,
            "sex": "Male",
            "allergy_status": "none_reported",
            "allergies": [],
            "review_category": "Routine review",
        },
        headers=admin_headers,
    )
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["age"] == 45
    assert updated["allergy_status"] == "none_reported"
    assert updated["review_category"] == "Routine review"
    assert "age" not in updated["missing_fields"]

    archive_res = client.delete(
        "/api/v1/patients/PT-7001?reason=Discharged+to+ward",
        headers=admin_headers,
    )
    assert archive_res.status_code == 200
    archive_data = archive_res.json()
    assert archive_data["is_archived"] is True
    assert archive_data["archive_reason"] == "Discharged to ward"

    active_list = client.get("/api/v1/patients", headers=admin_headers).json()
    assert all(item["patient_code"] != "PT-7001" for item in active_list["items"])

    archived_get = client.get(
        f"/api/v1/patients/{created['id']}?include_archived=true",
        headers=admin_headers,
    )
    assert archived_get.status_code == 200
    assert archived_get.json()["is_archived"] is True


def test_invalid_patient_data_rejected(client, admin_headers):
    """Invalid patient payloads return structured 422 validation errors."""
    res1 = client.post(
        "/api/v1/patients",
        json={"full_name": "Synthetic Case", "chief_complaint": "   "},
        headers=admin_headers,
    )
    assert res1.status_code == 422
    assert res1.json()["error"]["code"] == "VALIDATION_ERROR"

    res2 = client.post(
        "/api/v1/patients",
        json={"full_name": "Synthetic Case", "age": 199, "chief_complaint": "Fever"},
        headers=admin_headers,
    )
    assert res2.status_code == 422

    res3 = client.post(
        "/api/v1/patients",
        json={
            "full_name": "Synthetic Case",
            "chief_complaint": "Rash",
            "allergy_status": "recorded",
            "allergies": [],
        },
        headers=admin_headers,
    )
    assert res3.status_code == 422


def test_staff_creation_and_listing(client, db_session, admin_headers):
    """
    POST /api/v1/staff hashes passwords (never returning plain text or hash)
    and GET /api/v1/staff lists accounts with pagination and role filtering.
    """
    staff_payload = {
        "full_name": "Dr. Clara Morgan (Synthetic)",
        "username": "cmorgan",
        "email": "cmorgan.synthetic@hospital.example",
        "password": "SyntheticStrongPass123!",
        "role": "Doctor",
    }
    res = client.post("/api/v1/staff", json=staff_payload, headers=admin_headers)
    assert res.status_code == 201
    data = res.json()
    assert data["username"] == "cmorgan"
    assert data["role"] == "Doctor"
    assert data["account_status"] == "active"
    assert "password" not in data
    assert "password_hash" not in data

    row = db_session.execute(
        text("SELECT password_hash FROM staff WHERE username = :u"),
        {"u": "cmorgan"},
    ).fetchone()
    assert row is not None
    assert row[0] != staff_payload["password"]
    assert verify_password(staff_payload["password"], row[0]) is True

    bad_role = client.post(
        "/api/v1/staff",
        json={
            "full_name": "Invalid Role User",
            "username": "badrole",
            "email": "badrole@hospital.example",
            "password": "SyntheticStrongPass123!",
            "role": "AutonomousTriager",
        },
        headers=admin_headers,
    )
    assert bad_role.status_code == 422

    dup = client.post("/api/v1/staff", json=staff_payload, headers=admin_headers)
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "USERNAME_CONFLICT"

    nurse_res = client.post(
        "/api/v1/staff",
        json={
            "full_name": "Samuel Cho, RN (Synthetic)",
            "username": "scho",
            "email": "scho.synthetic@hospital.example",
            "password": "SyntheticStrongPass123!",
            "role": "Nurse",
        },
        headers=admin_headers,
    )
    assert nurse_res.status_code == 201

    all_staff = client.get("/api/v1/staff", headers=admin_headers).json()
    # Includes the seeded sysadmin_test plus 2 created accounts
    assert all_staff["total"] == 3

    doctors_only = client.get("/api/v1/staff?role=Doctor", headers=admin_headers).json()
    assert doctors_only["total"] == 1
    assert doctors_only["items"][0]["username"] == "cmorgan"
