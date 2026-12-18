import axios from 'axios';

/**
 * Phase 0 Prototype Marker:
 * Backend endpoints are not active in this UI/UX design phase.
 * All operational state runs in clearly labelled Synthetic Demonstration Mode.
 */
export const IS_PROTOTYPE_MODE = true;

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function getApiConnectionInfo() {
  return {
    prototypeMode: IS_PROTOTYPE_MODE,
    baseUrl: API_BASE_URL,
    statusLabel: IS_PROTOTYPE_MODE
      ? 'Prototype UI · Synthetic Demo Mode (No Live Backend)'
      : 'Connected',
  };
}
