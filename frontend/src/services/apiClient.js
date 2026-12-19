import axios from 'axios';

export const IS_PROTOTYPE_MODE = false;

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1';

export const TOKEN_STORAGE_KEY = 'fp1h_access_token';

let authFailureHandler = null;

export function setAuthFailureHandler(handler) {
  authFailureHandler = handler;
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browser environments
  }
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    const errCode = error?.response?.data?.error?.code;
    const errMsg = error?.response?.data?.error?.message;

    // Trigger global re-auth when a protected call fails due to expired or invalid session
    if (status === 401 && !url.includes('/auth/login')) {
      setStoredToken(null);
      if (typeof authFailureHandler === 'function') {
        authFailureHandler({
          code: errCode || 'SESSION_EXPIRED',
          message: 'Your session has ended. Please sign in again.',
        });
      }
    }

    return Promise.reject(error);
  }
);

const FRIENDLY_ERROR_MESSAGES = {
  INVALID_CREDENTIALS: 'Incorrect username or password. Please try again.',
  ACCOUNT_INACTIVE: 'Your staff account is inactive. Please contact an administrator.',
  NOT_AUTHENTICATED: 'Please sign in to continue.',
  TOKEN_EXPIRED: 'Your session has expired. Please sign in again.',
  INVALID_TOKEN: 'Your session is no longer valid. Please sign in again.',
  INSUFFICIENT_PERMISSIONS: 'You do not have permission to perform this action.',
  PATIENT_NOT_FOUND: 'The requested patient record could not be found.',
  PATIENT_CODE_CONFLICT: 'A patient with this identifier already exists.',
  USERNAME_CONFLICT: 'This username is already assigned to another staff member.',
  EMAIL_CONFLICT: 'This email address is already registered.',
  AI_NOT_CONFIGURED: 'AI analysis is temporarily unavailable. Staff can continue patient assessment.',
  AI_AUTH_ERROR: 'AI analysis is temporarily unavailable. Staff can continue patient assessment.',
  AI_QUOTA_EXCEEDED: 'AI analysis is temporarily unavailable. Staff can continue patient assessment.',
  AI_PROVIDER_UNAVAILABLE: 'AI analysis is temporarily unavailable. Staff can continue patient assessment.',
  AI_NETWORK_ERROR: 'AI analysis is temporarily unavailable. Staff can continue patient assessment.',
  AI_PROVIDER_ERROR: 'AI analysis is temporarily unavailable. Staff can continue patient assessment.',
  AI_RESPONSE_INVALID: 'AI analysis is temporarily unavailable. Staff can continue patient assessment.',
  VALIDATION_ERROR: 'Please check the highlighted fields and try again.',
};

const BACKEND_FIELD_MAP = {
  patient_code: { key: 'patientId', label: 'Patient ID' },
  full_name: { key: 'displayName', label: 'Patient name' },
  age: { key: 'age', label: 'Age' },
  sex: { key: 'sex', label: 'Sex' },
  chief_complaint: { key: 'chiefComplaint', label: 'Main complaint' },
  onset_duration: { key: 'onset', label: 'Onset and duration' },
  symptoms: { key: 'symptomsText', label: 'Symptoms' },
  medical_history: { key: 'medicalHistory', label: 'Medical history' },
  allergies: { key: 'allergiesText', label: 'Allergies' },
  allergy_status: { key: 'allergyStatus', label: 'Allergy status' },
  current_medications: { key: 'medicationsText', label: 'Current medications' },
  medication_status: { key: 'medicationStatus', label: 'Medication status' },
  heart_rate: { key: 'heartRate', label: 'Heart rate' },
  systolic_bp: { key: 'systolicBp', label: 'Systolic BP' },
  diastolic_bp: { key: 'diastolicBp', label: 'Diastolic BP' },
  respiratory_rate: { key: 'respiratoryRate', label: 'Respiratory rate' },
  spo2: { key: 'spo2', label: 'SpO2' },
  temperature: { key: 'temperature', label: 'Temperature (°C)' },
  observation_time: { key: 'observationTime', label: 'Observation time' },
};

function formatValidationDetails(details) {
  if (!Array.isArray(details) || details.length === 0) {
    return { message: null, fieldErrors: {} };
  }
  const fieldErrors = {};
  const messages = [];

  details.forEach((item) => {
    const rawField = String(item?.field || '').split('.').pop() || '';
    const mapped = BACKEND_FIELD_MAP[rawField];
    const cleanMsg = String(item?.message || 'Invalid value')
      .replace(/^Value error,\s*/i, '')
      .trim();
    if (mapped) {
      fieldErrors[mapped.key] = `${mapped.label}: ${cleanMsg}`;
      messages.push(`${mapped.label}: ${cleanMsg}`);
    } else if (cleanMsg) {
      messages.push(cleanMsg);
    }
  });

  return {
    message: messages.length > 0 ? messages.join(' ') : null,
    fieldErrors,
  };
}

export function extractApiError(error, fallbackMessage = 'Unable to complete this request. Please try again.') {
  const status = error?.response?.status ?? null;
  const payload = error?.response?.data?.error;
  if (payload) {
    const code = payload.code || 'API_ERROR';
    if (code === 'VALIDATION_ERROR') {
      const parsedDetails = formatValidationDetails(payload.details);
      return {
        status,
        code,
        message: parsedDetails.message || FRIENDLY_ERROR_MESSAGES.VALIDATION_ERROR,
        details: payload.details || null,
        fieldErrors: parsedDetails.fieldErrors,
      };
    }
    return {
      status,
      code,
      message: FRIENDLY_ERROR_MESSAGES[code] || payload.message || fallbackMessage,
      details: payload.details || null,
      fieldErrors: {},
    };
  }
  if (error?.code === 'ERR_NETWORK' || !error?.response) {
    return {
      status: null,
      code: 'NETWORK_ERROR',
      message: 'Unable to connect to the hospital server. Please verify the service is running and try again.',
      details: null,
      fieldErrors: {},
    };
  }
  return {
    status,
    code: 'UNKNOWN_ERROR',
    message: fallbackMessage,
    details: null,
    fieldErrors: {},
  };
}
