# Phase 4 Full-Stack Integration Documentation
**Project:** Forty Patients, One Hour

Phase 4 connects the existing React + Vite frontend (`frontend/`) to the FastAPI backend (`backend/`), JWT authentication + RBAC, and live Google Gemini AI intake endpoints without altering the UI design or folder structure.

---

## 1. Frontend-to-Backend Wiring

- **Axios Client (`frontend/src/services/apiClient.js`)**:
  - `API_BASE_URL`: `http://127.0.0.1:8000/api/v1` (overridable via `VITE_API_BASE_URL`).
  - Automatically attaches `Authorization: Bearer <token>` on outgoing requests.
  - Intercepts `401` responses on protected calls, clears the token, and prompts re-authentication with the backend error message (`TOKEN_EXPIRED`, `INVALID_TOKEN`, `NOT_AUTHENTICATED`).
- **API Endpoints (`frontend/src/services/apiService.js`)**:
  - `authApi`: `/auth/login`, `/auth/me`, `/auth/logout`
  - `patientsApi`: `/patients`, `/patients/{id}` (`GET`, `POST`, `PUT`, `DELETE` soft archival)
  - `staffApi`: `/staff` (`GET`, `POST`)
  - `auditApi`: `/audit-logs` (`GET`)
  - `aiApi`: `/ai/patients/{id}/summarize`, `/ai/patients/{id}/summaries`, `/ai/summaries/{id}`, `/ai/summaries/{id}/translate`, `/ai/summaries/{id}/approve`
- **Case Conversion (`frontend/src/services/mappers.js`)**:
  - Maps backend `snake_case` (`patient_code`, `full_name`, `chief_complaint`, `review_category`, `allergy_status`, `medication_status`, `missing_fields`, `summary_text`, `structured_extraction`, `translated_summary`, `is_approved`) cleanly to frontend `camelCase` props.
- **Role-Based Frontend Permissions (`frontend/src/utils/permissions.js`)**:
  - `Administrator`: all patient, staff creation/viewing, audit log viewing, and AI generation/editing/translation/approval capabilities.
  - `Doctor`: patient management + archival, staff viewing, audit log viewing, and AI generation/editing/translation/approval.
  - `Nurse`: patient read/create/update, staff viewing, and AI generation/editing/translation/approval (archival and audit logs restricted).
  - `Intake Staff`: patient read/create/update, and AI generation/editing/translation (archival, staff directory, audit logs, and AI clinical approval restricted).

---

## 2. Running Full Stack Locally

1. Seed synthetic staff & patient records (optional for local development):
   ```powershell
   cd D:\forty-patients-one-hour
   .\backend\venv\Scripts\python.exe -m simulation.seed_synthetic_data
   ```
2. Start backend (`backend/.env` holds `GEMINI_API_KEY` & `GEMINI_MODEL`):
   ```powershell
   .\backend\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```
3. Start frontend:
   ```powershell
   cd D:\forty-patients-one-hour\frontend
   npm run dev
   ```

---

## 3. Running Automated Tests

- Backend + Live Gemini tests:
  ```powershell
  cd D:\forty-patients-one-hour
  $env:RUN_LIVE_GEMINI_TESTS="1"
  .\backend\venv\Scripts\python.exe -m pytest tests\backend tests\integration -v
  ```
- Frontend unit & integration tests:
  ```powershell
  cd D:\forty-patients-one-hour\frontend
  npm test
  ```
