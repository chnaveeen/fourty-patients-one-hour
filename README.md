# Forty Patients, One Hour

A full-stack hospital casualty and emergency department management application built with **React, Vite, FastAPI, SQLAlchemy, and Google Gemini AI**.

## 1. Project Overview

Designed to help hospital staff manage high patient arrivals, including 40+ patients per hour, through faster registration, patient queue management, vital monitoring, and AI-assisted documentation.

## 2. Key Features

- Patient registration with automatic Patient ID generation.
- Partial registration for incomplete patient information.
- Automatic Gemini AI patient summarisation and information extraction.
- Potential emergency warning identification.
- Real-time patient queue management.
- Staff-controlled clinical priority assignment.
- Vital-sign tracking and reassessment reminders.
- AI-generated summaries with staff approval.
- Multilingual patient documentation.
- Staff management and role-based access control.
- Notifications, acknowledgements, and audit logs.
- Responsive dashboard for desktop and mobile.

## 3. Technology Stack

**Frontend:** React 19, Vite, JavaScript, Axios, React Router, CSS.

**Backend:** Python, FastAPI, SQLAlchemy, Pydantic.

**Database:** SQLite, with PostgreSQL support.

**AI:** Google Gemini API.

**Security:** JWT authentication, bcrypt password hashing, and RBAC.

## 4. Project Structure

```text
forty-patients-one-hour/
├── backend/
│   ├── app/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── security/
│   │   └── safety/
│   ├── requirements.txt
│   └── .env
├── frontend/
│   ├── src/
│   ├── package.json
│   └── index.html
├── simulation/
├── tests/
├── main.py
├── .env.example
└── README.md
```

## 5. Installation

**Backend:**

```powershell
python -m venv backend\venv
.\backend\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

**Frontend:**

```powershell
cd frontend
npm install
```

## 6. Environment Configuration

Configure `backend/.env`:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
SECRET_KEY=your_secure_secret
DATABASE_URL=sqlite:///./forty_patients.db
```

Never upload API keys or `.env` files to GitHub.

## 7. Run the Application

**Backend:**

```powershell
cd D:\forty-patients-one-hour
.\backend\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

**Frontend** (open another terminal):

```powershell
cd D:\forty-patients-one-hour
npm --prefix frontend run dev
```

Open: `http://localhost:5173`

API documentation: `http://127.0.0.1:8000/docs`

## 8. Run Tests

**Backend:**

```powershell
.\backend\venv\Scripts\python.exe -m pytest tests\backend -v
```

**Frontend:**

```powershell
npm --prefix frontend test
```

**Production build:**

```powershell
npm --prefix frontend run build
```

## 9. Clinical Safety

This application is a clinical decision-support and documentation tool.

- AI does not diagnose or prescribe treatment.
- AI does not assign confirmed clinical triage priority.
- Qualified hospital staff retain control of clinical decisions.
- AI warnings must be reviewed by authorised staff.
- No AI warning does not mean a patient is safe.
- Missing information must never be treated as normal.
- Emergency assessment must never wait for AI analysis.

## 10. Project Goal

To improve emergency department patient intake, staff coordination, patient visibility, and operational efficiency during high-volume hospital arrivals.