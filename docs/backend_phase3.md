# Phase 3 Gemini AI Integration Documentation
**Project:** Forty Patients, One Hour

Phase 3 integrates the official **Google GenAI Python SDK** (`google-genai`) for administrative intake note summarisation, structured extraction of documented patient facts, missing-information detection, multilingual translation, and staff-editable draft documentation with an explicit approval gate.

---

## 1. Configuration & Secret Handling

- `GEMINI_API_KEY`: Backend-only environment variable read from `backend/.env` or root `.env` (`backend/app/config.py`). Never exposed to the frontend, logs, or API responses.
- `GEMINI_MODEL`: Defaults to `gemini-3.5-flash-lite`.
- Sanitized error responses:
  - `503 AI_NOT_CONFIGURED`: `GEMINI_API_KEY` missing or empty.
  - `502 AI_AUTH_ERROR`: Upstream Gemini API rejected authentication/key (key is never echoed).
  - `429 AI_QUOTA_EXCEEDED`: Upstream Gemini quota or rate limit exceeded.
  - `503 AI_NETWORK_ERROR`: Network or timeout failure contacting Gemini API.
  - `502 AI_RESPONSE_INVALID` / `AI_PROVIDER_ERROR`: Unparseable or upstream provider failure.

---

## 2. Clinical Safety Guardrails

Implemented in `backend/app/safety/protocol_adapter.py` and `backend/app/services/gemini_service.py`:
- **No autonomous diagnosis, prescribing, urgency scoring, or queue ordering:** System instructions explicitly prohibit these outputs, and `sanitize_structured_extraction()` strips prohibited keys (`diagnosis`, `triage_level`, `clinical_priority`, `prescription`, `queue_position`, etc.) if emitted.
- **Missing information is never normal:** Deterministic flags from `compute_missing_patient_fields()` are merged with AI-detected intake gaps in `merge_missing_information()`.
- **Mandatory staff approval gate:** Every generated or edited summary starts with `is_approved = False` (`status = "draft"` or `"edited_draft"`). Any staff edit or re-translation resets `is_approved` to `False` until confirmed by an `Administrator`, `Doctor`, or `Nurse`.

---

## 3. Protected AI Endpoints (`/api/v1/ai`)

All endpoints require a valid Phase 2 JWT Bearer token:

| Method | Path | Permitted Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/ai/patients/{patient_id}/summarize` | All 4 staff roles | Generate draft summary, structured extraction, and missing-data flags via Gemini SDK |
| `GET` | `/api/v1/ai/patients/{patient_id}/summaries` | All 4 staff roles | List AI summaries for a patient (`?approved_only=true` supported) |
| `GET` | `/api/v1/ai/summaries/{summary_id}` | All 4 staff roles | Retrieve a specific AI summary record |
| `PUT` | `/api/v1/ai/summaries/{summary_id}` | All 4 staff roles | Edit AI summary, structured extraction, or translation (resets approval) |
| `POST` | `/api/v1/ai/summaries/{summary_id}/translate` | All 4 staff roles | Translate summary text into a target language via Gemini SDK |
| `POST` | `/api/v1/ai/summaries/{summary_id}/approve` | `Administrator`, `Doctor`, `Nurse` | Approve or reject AI documentation (`Intake Staff` receives `403`) |

---

## 4. Audit Events

Recorded automatically in `audit_logs`:
- `AI_SUMMARY_GENERATED`
- `AI_SUMMARY_TRANSLATED`
- `AI_SUMMARY_EDITED`
- `AI_SUMMARY_APPROVED` / `AI_SUMMARY_REJECTED`

---

## 5. Testing (Offline Mocked + Live Integration)

Offline unit & API tests in `tests/backend/test_phase3_gemini_ai.py` use a mocked `google.genai.Client` (`FakeGenAIClient`) plus simulated invalid-key, quota-exceeded, and network-failure tests:

```powershell
cd D:\forty-patients-one-hour
.\backend\venv\Scripts\python.exe -m pytest tests\backend -v
```

Separate live integration test in `tests/integration/test_gemini_live.py` (reads `GEMINI_API_KEY` and `GEMINI_MODEL` from `backend/.env`, makes live calls via the Google GenAI SDK):

```powershell
cd D:\forty-patients-one-hour
$env:RUN_LIVE_GEMINI_TESTS="1"
.\backend\venv\Scripts\python.exe -m pytest tests\integration\test_gemini_live.py -v -s
```
