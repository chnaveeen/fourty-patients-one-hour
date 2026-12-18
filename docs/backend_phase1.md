# Phase 1 Backend Foundation Documentation
**Project:** Forty Patients, One Hour

This backend establishes the FastAPI, SQLAlchemy, and Pydantic foundation for the Forty Patients, One Hour casualty department operations system. It is designed strictly as a **staff decision-support backend** — it does not diagnose patients, prescribe treatment, or run autonomous clinical triage algorithms.

---

## 1. Python Dependencies & Installation

Dependencies are declared in `backend/requirements.txt`:
- `fastapi` — REST API framework & OpenAPI/Swagger generation
- `uvicorn[standard]` — ASGI server
- `sqlalchemy` — ORM & database engine abstraction (SQLite dev / PostgreSQL-compatible)
- `pydantic` & `pydantic-settings` — strict request/response validation & `.env` configuration
- `python-dotenv` — environment variable loading
- `email-validator` — email format validation for staff accounts
- `bcrypt` — password hashing (plain-text passwords are never stored or returned)
- `pytest` & `httpx` — automated backend API & database test suite

Install inside the existing backend virtual environment:
```powershell
cd D:\forty-patients-one-hour
.\backend\venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
```

For future PostgreSQL deployments, install `psycopg[binary]` as well.

---

## 2. Environment Configuration

1. Copy `.env.example` to `.env` at the project root (`D:\forty-patients-one-hour\.env`).
2. Never commit `.env` files or real credentials (`.gitignore` excludes `.env` and `*.db`).

Key variables:
- `DATABASE_URL`: Defaults to `sqlite:///./forty_patients.db` for development. Accepts PostgreSQL URLs (e.g., `postgresql+psycopg://postgres:<password>@localhost:5432/forty_patients`).
- `CORS_ORIGINS`: Comma-separated allowed origins (defaults to `http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://localhost:3000`).
- `API_V1_PREFIX`: `/api/v1`.
- `SECRET_KEY`: Replace with a random secret in real deployment environments.

---

## 3. Database Setup & Models

Tables are initialized automatically on application startup via `init_db()` in `backend/app/database.py`:

- **`patients`** (`backend/app/models/patient.py`):
  - `id` (Integer PK), `patient_code` (unique string, e.g., `PT-1001`), `full_name`, `age` (nullable), `sex` (nullable), `contact_info` (nullable), `arrival_time`, `chief_complaint`, `symptoms` (JSON list), `medical_history`, `allergies` (JSON list), `allergy_status` (`not_assessed | none_reported | recorded`), `current_medications` (JSON list), `medication_status` (`not_assessed | none_reported | recorded`), `review_category` (staff-controlled workflow label), `assigned_staff_id` (FK to `staff.id`), controlled archival flags (`is_archived`, `archived_at`, `archive_reason`), `created_at`, `updated_at`.
- **`staff`** (`backend/app/models/user.py`):
  - `id` (Integer PK), `staff_code` (unique string), `full_name`, `username` (unique), `email` (unique), `password_hash` (bcrypt hash), `role` (`Administrator`, `Doctor`, `Nurse`, `Intake Staff`), `account_status` (`active`, `inactive`, `suspended`), `created_at`, `updated_at`, and `assigned_patients` relationship.

---

## 4. Running the Backend & Swagger Documentation

Start the FastAPI server from the project root:
```powershell
cd D:\forty-patients-one-hour
.\backend\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive API documentation:
- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **ReDoc:** `http://127.0.0.1:8000/redoc`
- **OpenAPI JSON:** `http://127.0.0.1:8000/openapi.json`

---

## 5. Phase 1 & Phase 2 API Endpoints

> **Phase 2 Security Note:** Except for `/api/v1/health` and `/api/v1/auth/login`, all patient, staff, and audit endpoints now require a valid `Authorization: Bearer <token>` JWT header and are enforced by role-based access control. See `docs/backend_phase2.md` for full auth & RBAC details.

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Service health & live database connectivity check |
| `GET` | `/api/v1/patients` | Paginated patient list (`page`, `page_size`, `search`, `review_category`, `include_archived`) |
| `GET` | `/api/v1/patients/{patient_id}` | Retrieve patient by numeric `id` or `patient_code` |
| `POST` | `/api/v1/patients` | Register patient (supports partial registration; flags `missing_fields`) |
| `PUT` | `/api/v1/patients/{patient_id}` | Update patient fields & staff workflow category |
| `DELETE` | `/api/v1/patients/{patient_id}` | Controlled archival (`is_archived=true`, preserves clinical records) |
| `GET` | `/api/v1/staff` | Paginated staff listing (`page`, `page_size`, `role`, `account_status`) |
| `POST` | `/api/v1/staff` | Create staff account with bcrypt password hashing |

---

## 6. Running Automated Tests

Tests run against an isolated temporary SQLite database per test case via `tests/backend/conftest.py`:

```powershell
cd D:\forty-patients-one-hour
.\backend\venv\Scripts\python.exe -m pytest tests\backend -v
```

---

## 7. Frontend Compatibility & Phase 2 Integration Notes

Inspection of `frontend/src/services/apiClient.js`, `frontend/src/services/mockData.js`, and `frontend/src/context/AppContext.jsx` shows the following alignment items to address in Phase 2 without redesigning the completed UI:

1. **API Base URL Prefix**:
   - `frontend/src/services/apiClient.js` defaults `API_BASE_URL` to `http://localhost:8000/api` (overridable via `VITE_API_BASE_URL`).
   - Phase 2 frontend integration should either set `VITE_API_BASE_URL=http://localhost:8000/api/v1` or call `/v1/...` paths on `apiClient`, and switch `IS_PROTOTYPE_MODE` to `false` once live endpoints are wired.
2. **Field Naming Convention (`snake_case` vs `camelCase`)**:
   - The backend exposes standard Python/JSON `snake_case` fields (`patient_code`, `full_name`, `chief_complaint`, `arrival_time`, `review_category`, `allergy_status`, `medication_status`, `missing_fields`).
   - The Phase 0 frontend state (`mockData.js`) currently uses `camelCase` (`id: 'PT-1042'`, `chiefComplaint`, `arrivalTime`, `reviewCategory`, `allergyStatus`, `medicationStatus`, `assignedStaff`).
   - In Phase 2, add a thin response/request mapper in `frontend/src/services/` (recommended) or Pydantic camelCase aliases so existing UI components require zero redesign.
3. **Paginated Envelope**:
   - `GET /api/v1/patients` and `GET /api/v1/staff` return `{ items, total, page, page_size, total_pages }` rather than a raw array. Frontend service adapters should unwrap `response.data.items` and pass server pagination metadata.
4. **Deferred Phase 2+ Entities**:
   - Vital signs (`vitalsHistory`), reassessments, audit logs, notifications, and Gemini AI summaries have scaffolded files in `backend/app/models/`, `backend/app/routes/`, and `backend/app/services/` ready for Phase 2+ implementation.
