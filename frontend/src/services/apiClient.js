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
  AI_NOT_CONFIGURED: 'The clinical documentation assistant is currently unavailable.',
  AI_AUTH_ERROR: 'The clinical documentation assistant is currently unavailable.',
  AI_QUOTA_EXCEEDED: 'The clinical documentation assistant is busy. Please try again in a moment.',
  AI_PROVIDER_UNAVAILABLE: 'The clinical documentation assistant is temporarily busy. Please try again shortly.',
  AI_NETWORK_ERROR: 'Unable to reach the clinical documentation assistant. Please try again.',
  AI_PROVIDER_ERROR: 'Unable to generate documentation right now. Please try again.',
  AI_RESPONSE_INVALID: 'Unable to process the generated documentation. Please try again.',
  VALIDATION_ERROR: 'Please check the highlighted fields and try again.',
};

export function extractApiError(error, fallbackMessage = 'Unable to complete this request. Please try again.') {
  const status = error?.response?.status ?? null;
  const payload = error?.response?.data?.error;
  if (payload) {
    const code = payload.code || 'API_ERROR';
    return {
      status,
      code,
      message: FRIENDLY_ERROR_MESSAGES[code] || payload.message || fallbackMessage,
      details: payload.details || null,
    };
  }
  if (error?.code === 'ERR_NETWORK' || !error?.response) {
    return {
      status: null,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the hospital system. Please check your connection and try again.',
      details: null,
    };
  }
  return {
    status,
    code: 'UNKNOWN_ERROR',
    message: fallbackMessage,
    details: null,
  };
}

export function getApiConnectionInfo() {
  return {
    prototypeMode: IS_PROTOTYPE_MODE,
    baseUrl: API_BASE_URL,
    statusLabel: 'Hospital Casualty Operations',
  };
}
