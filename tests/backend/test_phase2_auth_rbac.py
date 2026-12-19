from datetime import timedelta
import jwt

from backend.app.config import get_settings
from backend.app.security.authentication import create_access_token
from backend.app.security.authorization import AccountStatus, StaffRole


def test_staff_login_success_and_me_endpoint(client, staff_factory):
    """Valid username + password issues a JWT token and authenticates /auth/me without exposing secrets."""
    staff_factory(
        username="dr_vance",
        role=StaffRole.DOCTOR,
        password="ValidSyntheticPass99!",
    )

    login_res = client.post(
        "/api/v1/auth/login",
        json={"username": "dr_vance", "password": "ValidSyntheticPass99!"},
    )
    assert login_res.status_code == 200
    body = login_res.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] > 0
    assert body["access_token"]
    assert body["staff"]["username"] == "dr_vance"
    assert body["staff"]["role"] == "Doctor"
    assert "password_hash" not in body["staff"]
    assert "password" not in body["staff"]

    me_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["username"] == "dr_vance"


def test_login_invalid_credentials_and_inactive_account(client, staff_factory):
    """Invalid password, unknown user, and inactive staff accounts are rejected properly."""
    staff_factory(
        username="nurse_reid",
        role=StaffRole.NURSE,
        password="CorrectPassword123!",
    )
    staff_factory(
        username="suspended_intake",
        role=StaffRole.INTAKE_STAFF,
        password="CorrectPassword123!",
        account_status=AccountStatus.SUSPENDED,
    )

    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"username": "nurse_reid", "password": "WrongPassword!"},
    )
    assert bad_pw.status_code == 401
    assert bad_pw.json()["error"]["code"] == "INVALID_CREDENTIALS"

    unknown_user = client.post(
        "/api/v1/auth/login",
        json={"username": "nonexistent_user", "password": "SomePassword123!"},
    )
    assert unknown_user.status_code == 401
    assert unknown_user.json()["error"]["code"] == "INVALID_CREDENTIALS"

    inactive_login = client.post(
        "/api/v1/auth/login",
        json={"username": "suspended_intake", "password": "CorrectPassword123!"},
    )
    assert inactive_login.status_code == 403
    assert inactive_login.json()["error"]["code"] == "ACCOUNT_INACTIVE"


def test_protected_endpoints_reject_missing_and_invalid_tokens(client):
    """Protected routes return 401 for missing, malformed, or wrong-signature JWT tokens."""
    # Missing token
    no_auth = client.get("/api/v1/patients")
    assert no_auth.status_code == 401
    assert no_auth.json()["error"]["code"] == "NOT_AUTHENTICATED"
    assert no_auth.headers.get("www-authenticate") == "Bearer"

    # Malformed token
    bad_auth = client.get(
        "/api/v1/staff",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert bad_auth.status_code == 401
    assert bad_auth.json()["error"]["code"] == "INVALID_TOKEN"

    # Token signed with wrong secret key (>= 32 bytes)
    settings = get_settings()
    forged_token = jwt.encode(
        {"sub": "1", "username": "forged", "role": "Administrator", "exp": 9999999999},
        "completely-wrong-secret-key-for-testing-32bytes",
        algorithm=settings.jwt_algorithm,
    )
    forged_res = client.get(
        "/api/v1/patients",
        headers={"Authorization": f"Bearer {forged_token}"},
    )
    assert forged_res.status_code == 401
    assert forged_res.json()["error"]["code"] == "INVALID_TOKEN"


def test_expired_token_rejected(client, staff_factory):
    """Expired JWT tokens return 401 TOKEN_EXPIRED."""
    doctor = staff_factory(username="doc_expired", role=StaffRole.DOCTOR)
    expired_token, _ = create_access_token(
        staff_id=doctor.id,
        username=doctor.username,
        role=doctor.role,
        expires_delta=timedelta(seconds=-30),
    )

    res = client.get(
        "/api/v1/patients",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "TOKEN_EXPIRED"


def test_role_based_access_control_matrix(client, staff_factory, auth_headers_for):
    """Enforce permissions across Administrator, Doctor, Nurse, and Intake Staff."""
    admin = staff_factory(username="rbac_admin", role=StaffRole.ADMINISTRATOR)
    doctor = staff_factory(username="rbac_doc", role=StaffRole.DOCTOR)
    nurse = staff_factory(username="rbac_nurse", role=StaffRole.NURSE)
    intake = staff_factory(username="rbac_intake", role=StaffRole.INTAKE_STAFF)

    admin_h = auth_headers_for(admin)
    doc_h = auth_headers_for(doctor)
    nurse_h = auth_headers_for(nurse)
    intake_h = auth_headers_for(intake)

    # 1. Staff creation: Administrator ONLY
    new_staff_payload = {
        "full_name": "Synthetic Staff Member",
        "username": "new_nurse_01",
        "email": "new_nurse_01@hospital.example",
        "password": "SyntheticStrongPass123!",
        "role": "Nurse",
    }
    for non_admin_h in (doc_h, nurse_h, intake_h):
        forbidden = client.post("/api/v1/staff", json=new_staff_payload, headers=non_admin_h)
        assert forbidden.status_code == 403
        assert forbidden.json()["error"]["code"] == "INSUFFICIENT_PERMISSIONS"

    allowed_admin = client.post("/api/v1/staff", json=new_staff_payload, headers=admin_h)
    assert allowed_admin.status_code == 201

    # 2. Staff listing: Administrator, Doctor, Nurse allowed; Intake Staff forbidden
    assert client.get("/api/v1/staff", headers=admin_h).status_code == 200
    assert client.get("/api/v1/staff", headers=doc_h).status_code == 200
    assert client.get("/api/v1/staff", headers=nurse_h).status_code == 200
    intake_staff_list = client.get("/api/v1/staff", headers=intake_h)
    assert intake_staff_list.status_code == 403
    assert intake_staff_list.json()["error"]["code"] == "INSUFFICIENT_PERMISSIONS"

    # 3. Patient creation/read/update: all 4 authenticated roles allowed
    created = client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-RBAC-1",
            "full_name": "Synthetic RBAC Patient",
            "chief_complaint": "Wrist sprain",
        },
        headers=intake_h,
    )
    assert created.status_code == 201
    assert client.get("/api/v1/patients/PT-RBAC-1", headers=nurse_h).status_code == 200
    assert (
        client.put(
            "/api/v1/patients/PT-RBAC-1",
            json={"review_category": "Routine review"},
            headers=nurse_h,
        ).status_code
        == 200
    )

    # 4. Patient archival (DELETE): Administrator & Doctor allowed; Nurse & Intake Staff forbidden
    assert (
        client.delete("/api/v1/patients/PT-RBAC-1?reason=Nurse+attempt", headers=nurse_h).status_code
        == 403
    )
    assert (
        client.delete("/api/v1/patients/PT-RBAC-1?reason=Intake+attempt", headers=intake_h).status_code
        == 403
    )
    assert (
        client.delete("/api/v1/patients/PT-RBAC-1?reason=Doctor+completed", headers=doc_h).status_code
        == 200
    )

    # 5. Audit logs: Administrator ONLY; Doctor, Nurse & Intake Staff forbidden
    assert client.get("/api/v1/audit-logs", headers=nurse_h).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=intake_h).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=doc_h).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=admin_h).status_code == 200


def test_audit_logging_for_auth_and_patient_events(client, staff_factory, auth_headers_for):
    """Authentication events and patient mutations create structured audit log entries."""
    admin = staff_factory(
        username="audit_admin",
        role=StaffRole.ADMINISTRATOR,
        password="AuditPassword123!",
    )
    admin_h = auth_headers_for(admin)

    # Failed login + successful login + logout
    client.post(
        "/api/v1/auth/login",
        json={"username": "audit_admin", "password": "WrongPassword!"},
    )
    login_res = client.post(
        "/api/v1/auth/login",
        json={"username": "audit_admin", "password": "AuditPassword123!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    logout_res = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert logout_res.status_code == 200

    # Patient create -> update -> archive
    client.post(
        "/api/v1/patients",
        json={
            "patient_code": "PT-AUD-1",
            "full_name": "Synthetic Audit Case",
            "chief_complaint": "Mild fever",
        },
        headers=admin_h,
    )
    client.put(
        "/api/v1/patients/PT-AUD-1",
        json={"age": 38, "review_category": "Urgent review"},
        headers=admin_h,
    )
    client.delete(
        "/api/v1/patients/PT-AUD-1?reason=Transferred+to+ward",
        headers=admin_h,
    )

    logs_res = client.get("/api/v1/audit-logs?page_size=50", headers=admin_h)
    assert logs_res.status_code == 200
    items = logs_res.json()["items"]
    event_types = {item["event_type"] for item in items}

    assert "AUTH_LOGIN_FAILED" in event_types
    assert "AUTH_LOGIN_SUCCESS" in event_types
    assert "AUTH_LOGOUT" in event_types
    assert "PATIENT_CREATED" in event_types
    assert "PATIENT_UPDATED" in event_types
    assert "PATIENT_ARCHIVED" in event_types

    # Verify update diff recorded and no secrets leaked in audit details
    update_event = next(item for item in items if item["event_type"] == "PATIENT_UPDATED")
    assert update_event["target_id"] == "PT-AUD-1"
    assert "review_category" in update_event["details"]["changed_fields"]
    serialized = str(items)
    assert "AuditPassword123!" not in serialized
    assert token not in serialized
