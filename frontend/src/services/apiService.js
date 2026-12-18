import { apiClient } from './apiClient';

export const healthApi = {
  async check() {
    const res = await apiClient.get('/health');
    return res.data;
  },
};

export const authApi = {
  async login({ username, password }) {
    const res = await apiClient.post('/auth/login', { username, password });
    return res.data;
  },
  async me() {
    const res = await apiClient.get('/auth/me');
    return res.data;
  },
  async logout() {
    const res = await apiClient.post('/auth/logout');
    return res.data;
  },
};

export const patientsApi = {
  async list(params = {}) {
    const res = await apiClient.get('/patients', { params });
    return res.data;
  },
  async get(patientId, includeArchived = false) {
    const res = await apiClient.get(`/patients/${encodeURIComponent(patientId)}`, {
      params: includeArchived ? { include_archived: true } : undefined,
    });
    return res.data;
  },
  async create(payload) {
    const res = await apiClient.post('/patients', payload);
    return res.data;
  },
  async update(patientId, payload) {
    const res = await apiClient.put(`/patients/${encodeURIComponent(patientId)}`, payload);
    return res.data;
  },
  async archive(patientId, reason) {
    const res = await apiClient.delete(`/patients/${encodeURIComponent(patientId)}`, {
      params: { reason },
    });
    return res.data;
  },
};

export const staffApi = {
  async list(params = {}) {
    const res = await apiClient.get('/staff', { params });
    return res.data;
  },
  async create(payload) {
    const res = await apiClient.post('/staff', payload);
    return res.data;
  },
};

export const auditApi = {
  async list(params = {}) {
    const res = await apiClient.get('/audit-logs', { params });
    return res.data;
  },
};

export const aiApi = {
  async summarize(patientId, payload) {
    const res = await apiClient.post(
      `/ai/patients/${encodeURIComponent(patientId)}/summarize`,
      payload
    );
    return res.data;
  },
  async retry(patientId) {
    const res = await apiClient.post(
      `/ai/patients/${encodeURIComponent(patientId)}/retry`
    );
    return res.data;
  },
  async listForPatient(patientId, approvedOnly = false) {
    const res = await apiClient.get(
      `/ai/patients/${encodeURIComponent(patientId)}/summaries`,
      { params: approvedOnly ? { approved_only: true } : undefined }
    );
    return res.data;
  },
  async get(summaryId) {
    const res = await apiClient.get(`/ai/summaries/${summaryId}`);
    return res.data;
  },
  async edit(summaryId, payload) {
    const res = await apiClient.put(`/ai/summaries/${summaryId}`, payload);
    return res.data;
  },
  async translate(summaryId, targetLanguage) {
    const res = await apiClient.post(`/ai/summaries/${summaryId}/translate`, {
      target_language: targetLanguage,
    });
    return res.data;
  },
  async approve(summaryId, { approved, reviewNotes }) {
    const res = await apiClient.post(`/ai/summaries/${summaryId}/approve`, {
      approved,
      review_notes: reviewNotes || null,
    });
    return res.data;
  },
};

export const queueApi = {
  async snapshot() {
    const res = await apiClient.get('/queue');
    return res.data;
  },
  async arrivalStats(windowMinutes = 60) {
    const res = await apiClient.get('/queue/arrival-stats', {
      params: { window_minutes: windowMinutes },
    });
    return res.data;
  },
  async protocols() {
    const res = await apiClient.get('/queue/protocols');
    return res.data;
  },
};

export const vitalsApi = {
  async list(patientId) {
    const res = await apiClient.get(`/patients/${encodeURIComponent(patientId)}/vitals`);
    return res.data;
  },
  async record(patientId, payload) {
    const res = await apiClient.post(`/patients/${encodeURIComponent(patientId)}/vitals`, payload);
    return res.data;
  },
};

export const reassessmentsApi = {
  async list(patientId) {
    const res = await apiClient.get(`/patients/${encodeURIComponent(patientId)}/reassessments`);
    return res.data;
  },
  async record(patientId, payload) {
    const res = await apiClient.post(
      `/patients/${encodeURIComponent(patientId)}/reassessments`,
      payload
    );
    return res.data;
  },
  async assignPriority(patientId, { clinical_priority, review_status, assigned_staff_id, reason }) {
    const res = await apiClient.put(
      `/patients/${encodeURIComponent(patientId)}/priority`,
      { clinical_priority, review_status, assigned_staff_id, reason }
    );
    return res.data;
  },
  async updateCategory(patientId, { review_category, reason }) {
    const res = await apiClient.put(
      `/patients/${encodeURIComponent(patientId)}/review-category`,
      { review_category, reason }
    );
    return res.data;
  },
};

export const notificationsApi = {
  async list(acknowledged = null) {
    const res = await apiClient.get('/notifications', {
      params: acknowledged !== null ? { acknowledged } : undefined,
    });
    return res.data;
  },
  async acknowledge(notificationId) {
    const res = await apiClient.post(`/notifications/${notificationId}/acknowledge`);
    return res.data;
  },
  async acknowledgeAll() {
    const res = await apiClient.post('/notifications/acknowledge-all');
    return res.data;
  },
};
