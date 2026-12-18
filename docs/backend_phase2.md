# Phase 2 Authentication, RBAC & Audit Logging Documentation
**Project:** Forty Patients, One Hour

Phase 2 adds JWT-based staff authentication, role-based access control (RBAC), and immutable audit logging on top of the Phase 1 foundation while preserving the existing folder structure and frontend unchanged.

---

## 1. Environment Variables

Defined in `.env.example` (loaded via `backend/app/config.py`):
- `JWT_SECRET_KEY`: Cryptographic signing key for HS256 JWT tokens (falls back to `SECRET_KEY` if omitted in local development).
- `JWT_ALGORITHM`: `HS256` (default).
- `ACCESS_TOKEN_EXPIRE_MINUTES`: Token lifetime in minutes (default `60`).

> Never commit `.env`, database files, secret keys, password hashes, or real patient data.

---

## 2. Authentication Endpoints

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Public | Verify `username` + `password` against bcrypt hash; returns `{ access_token, token_type, expires_in, staff }`. |
| `GET` | `/api/v1/auth/me` | Authenticated (any active role) | Returns the authenticated staff profile (`StaffResponse`, never exposing `password_hash`). |
| `POST` | `/api/v1/auth/logout` | Authenticated (any active role) | Records `AUTH_LOGOUT` in `audit_logs` and instructs the client to discard the bearer token. |

### Error Codes
- `401 NOT_AUTHENTICATED`: Missing `Authorization: Bearer <token>` header.
- `401 INVALID_CREDENTIALS`: Unknown username or incorrect password.
- `401 TOKEN_EXPIRED`: JWT `exp` timestamp has elapsed.
- `401 INVALID_TOKEN`: Malformed token, wrong signature, or missing required claims.
- `403 ACCOUNT_INACTIVE`: Inactive or suspended staff account.
- `403 INSUFFICIENT_PERMISSIONS`: Authenticated role lacks permission for the requested operation.

---

## 3. Role-Based Access Control (RBAC) Matrix

Implemented in `backend/app/security/authorization.py` (`require_roles`):

| Endpoint | Administrator | Doctor | Nurse | Intake Staff |
| :--- | :---: | :---: | :---: | :---: |
| `GET /api/v1/health` | Public | Public | Public | Public |
| `POST /api/v1/auth/login` | Public | Public | Public | Public |
| `GET /api/v1/auth/me`, `POST /api/v1/auth/logout` | Yes | Yes | Yes | Yes |
| `GET /api/v1/patients`, `GET /api/v1/patients/{patient_id}` | Yes | Yes | Yes | Yes |
| `POST /api/v1/patients`, `PUT /api/v1/patients/{patient_id}` | Yes | Yes | Yes | Yes |
| `DELETE /api/v1/patients/{patient_id}` (Controlled Archival) | Yes | Yes | No (`403`) | No (`403`) |
| `GET /api/v1/staff` | Yes | Yes | Yes | No (`403`) |
| `POST /api/v1/staff` | Yes | No (`403`) | No (`403`) | No (`403`) |
| `GET /api/v1/audit-logs` | Yes | Yes | No (`403`) | No (`403`) |

---

## 4. Audit Logging (`audit_logs` table)

Implemented in `backend/app/models/audit_log.py`, `backend/app/services/audit_service.py`, and `backend/app/routes/audit.py`:
- Authentication events: `AUTH_LOGIN_SUCCESS`, `AUTH_LOGIN_FAILED`, `AUTH_LOGOUT`
- Staff events: `STAFF_CREATED`
- Patient events: `PATIENT_CREATED`, `PATIENT_UPDATED` (tracks changed fields with previous/new values), `PATIENT_ARCHIVED` (records archival reason)
- Passwords, JWT tokens, and secret keys are never recorded in `audit_logs`.

---

## 5. Running the Full Test Suite

```powershell
cd D:\forty-patients-one-hour
.\backend\venv\Scripts\python.exe -m pytest tests\backend -v
```
