import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import {
  extractApiError,
  getStoredToken,
  setAuthFailureHandler,
  setStoredToken,
} from '../services/apiClient';
import {
  aiApi,
  auditApi,
  authApi,
  healthApi,
  notificationsApi,
  patientsApi,
  queueApi,
  reassessmentsApi,
  staffApi,
  vitalsApi,
} from '../services/apiService';
import {
  mapBackendAISummaryToUi,
  mapBackendAuditToUi,
  mapBackendNotificationToUi,
  mapBackendPatientToUi,
  mapBackendReassessmentToUi,
  mapBackendStaffToUi,
  mapBackendVitalToUi,
  mapUiPatientCreateToBackend,
  mapUiVitalToBackend,
} from '../services/mappers';
import {
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';
import {
  canArchivePatient,
  canViewAuditLogs,
  canViewStaff,
} from '../utils/permissions';

export const AppContext = createContext(null);

const DRAFT_STORAGE_KEY = 'fp1h_registration_draft_v1';

export function AppProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const [patients, setPatients] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [arrivalStats, setArrivalStats] = useState([]);
  const [backendHealth, setBackendHealth] = useState(null);
  const [protocolStatus, setProtocolStatus] = useState({
    approvedProtocolConfigured: false,
    approvedProtocolName: null,
    protocolNotice:
      'No institutionally validated hospital triage protocol is configured. AI warning outputs are documentation aids only and must not be treated as validated clinical triage.',
  });

  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [toasts, setToasts] = useState([]);

  const [preferences, setPreferences] = useState({
    tableDensity: 'comfortable',
    reassessIntervals: {
      'Immediate review': 15,
      'Urgent review': 30,
      'Routine review': 60,
      'Needs review': 20,
    },
  });

  const [registrationDraft, setRegistrationDraft] = useState(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    ({ title, message, type = 'info', duration = 3800 }) => {
      const id = `TST-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, title, message, type }]);
      if (duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
    },
    [dismissToast]
  );

  const clearAuthError = useCallback(() => setAuthError(''), []);

  const refreshNotificationsAndStats = useCallback(async () => {
    try {
      const [notifRes, statsRes] = await Promise.all([
        notificationsApi.list(),
        queueApi.arrivalStats(60),
      ]);
        const mapped = (notifRes?.items || []).map(mapBackendNotificationToUi);
        setNotifications(mapped);
        setArrivalStats(statsRes?.buckets || []);
      } catch {
        // Ignore background refresh error when primary operation succeeded
      }
    }, []);

  const loadWorkspaceData = useCallback(
    async (userObj) => {
      if (!userObj) return;
      setDataLoading(true);
      setDataError('');
      try {
        const [healthRes, queueRes, statsRes, notifRes, staffRes, auditRes] = await Promise.all([
          healthApi.check().catch(() => null),
          queueApi.snapshot(),
          queueApi.arrivalStats(60).catch(() => ({ buckets: [] })),
          notificationsApi.list().catch(() => ({ items: [] })),
          canViewStaff(userObj.role)
            ? staffApi.list({ page: 1, page_size: 100 }).catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] }),
          canViewAuditLogs(userObj.role)
            ? auditApi.list({ page: 1, page_size: 50 }).catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] }),
        ]);

        if (healthRes) setBackendHealth(healthRes);
        if (queueRes?.protocols) {
          setPreferences((prev) => ({
            ...prev,
            reassessIntervals: { ...prev.reassessIntervals, ...queueRes.protocols },
          }));
        }
        if (queueRes && 'approved_protocol_configured' in queueRes) {
          setProtocolStatus({
            approvedProtocolConfigured: Boolean(queueRes.approved_protocol_configured),
            approvedProtocolName: queueRes.approved_protocol_name || null,
            protocolNotice: queueRes.protocol_notice || '',
          });
        }

        const mappedStaff = (staffRes?.items || []).map(mapBackendStaffToUi);
        setStaffList(mappedStaff);

        setPatients((prev) => {
          const prevMap = new Map(prev.map((p) => [p.id, p]));
          return (queueRes?.items || []).map((bp) =>
            mapBackendPatientToUi(bp, mappedStaff, prevMap.get(bp.patient_code))
          );
        });

        setArrivalStats(statsRes?.buckets || []);
        setNotifications((notifRes?.items || []).map(mapBackendNotificationToUi));
        setAuditLogs((auditRes?.items || []).map(mapBackendAuditToUi));
      } catch (err) {
        const parsed = extractApiError(err, 'Unable to load patient records right now.');
        setDataError(parsed.message);
      } finally {
        setDataLoading(false);
      }
    },
    []
  );

  // Register global 401 handler for expired / invalid session
  useEffect(() => {
    setAuthFailureHandler(({ message }) => {
      setCurrentUser(null);
      setPatients([]);
      setStaffList([]);
      setAuditLogs([]);
      setAuthError(message);
    });
    return () => setAuthFailureHandler(null);
  }, []);

  // Restore session on mount if JWT exists
  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const token = getStoredToken();
      if (!token) {
        if (active) setAuthLoading(false);
        return;
      }
      try {
        const me = await authApi.me();
        if (!active) return;
        const mappedUser = mapBackendStaffToUi(me);
        setCurrentUser(mappedUser);
        await loadWorkspaceData(mappedUser);
      } catch (err) {
        if (!active) return;
        setStoredToken(null);
        setCurrentUser(null);
        setAuthError('Your session has ended. Please sign in again.');
      } finally {
        if (active) setAuthLoading(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, [loadWorkspaceData]);

  const login = useCallback(
    async (username, password) => {
      try {
        const data = await authApi.login({ username, password });
        setStoredToken(data.access_token);
        const mappedUser = mapBackendStaffToUi(data.staff);
        setCurrentUser(mappedUser);
        setAuthError('');
        await loadWorkspaceData(mappedUser);
        addToast({
          title: 'Signed in',
          message: `Welcome, ${mappedUser.name} (${mappedUser.role}).`,
          type: 'success',
        });
        return mappedUser;
      } catch (err) {
        const parsed = extractApiError(err, 'Invalid username or password.');
        setAuthError(parsed.message);
        throw new Error(parsed.message);
      }
    },
    [addToast, loadWorkspaceData]
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await authApi.logout();
      }
    } catch {
      // Ignore network/401 errors during logout cleanup
    } finally {
      setStoredToken(null);
      setCurrentUser(null);
      setPatients([]);
      setStaffList([]);
      setAuditLogs([]);
      setNotifications([]);
      setToasts([]);
      addToast({
        title: 'Signed out',
        message: 'You have been signed out safely.',
        type: 'info',
      });
    }
  }, [addToast]);

  const refreshData = useCallback(async () => {
    if (!currentUser) return;
    await loadWorkspaceData(currentUser);
  }, [currentUser, loadWorkspaceData]);

  const saveDraft = useCallback(
    (draftData) => {
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftData));
      } catch {
        // Ignore storage errors
      }
      setRegistrationDraft(draftData);
      addToast({
        title: 'Registration draft saved locally',
        message: 'You can resume and submit this intake draft anytime.',
        type: 'info',
      });
    },
    [addToast]
  );

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setRegistrationDraft(null);
  }, []);

  const registerPatient = useCallback(
    async (formData) => {
      try {
        const payload = mapUiPatientCreateToBackend(formData, staffList);
        const created = await patientsApi.create(payload);
        const mapped = mapBackendPatientToUi(created, staffList);
        setPatients((prev) => [mapped, ...prev]);

        refreshNotificationsAndStats();
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((res) => setAuditLogs((res?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }

        clearDraft();
        addToast({
          title: `Patient ${mapped.id} saved`,
          message: 'Patient added to the queue. AI intake analysis is running in the background.',
          type: 'success',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Unable to save patient details. Please check your entries and try again.');
        addToast({ title: 'Unable to save patient', message: parsed.message, type: 'error' });
        const wrapped = new Error(parsed.message);
        wrapped.fieldErrors = parsed.fieldErrors || {};
        throw wrapped;
      }
    },
    [addToast, clearDraft, currentUser, refreshNotificationsAndStats, staffList]
  );

  const updatePatientRecord = useCallback(
    async (patientId, backendPayload, successTitle = 'Patient record updated') => {
      try {
        const updated = await patientsApi.update(patientId, backendPayload);
        let updatedMapped = null;
        setPatients((prev) => {
          const next = prev.map((p) => {
            if (p.id !== patientId && String(p.numericId) !== String(patientId)) return p;
            updatedMapped = mapBackendPatientToUi(updated, staffList, p);
            return updatedMapped;
          });
          if (!updatedMapped) {
            updatedMapped = mapBackendPatientToUi(updated, staffList);
            next.unshift(updatedMapped);
          }
          return next;
        });

        refreshNotificationsAndStats();
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((res) => setAuditLogs((res?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }

        addToast({
          title: successTitle,
          message: `Saved changes for ${updated.patient_code}.`,
          type: 'success',
        });
        return updatedMapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Failed to update patient record.');
        addToast({ title: 'Update failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser, refreshNotificationsAndStats, staffList]
  );

  const assignClinicalPriority = useCallback(
    async (patientId, { clinicalPriority, reviewStatus, assignedStaffId, reason }) => {
      try {
        const updated = await reassessmentsApi.assignPriority(patientId, {
          clinical_priority: clinicalPriority,
          review_status: reviewStatus || null,
          assigned_staff_id: assignedStaffId ? Number(assignedStaffId) : null,
          reason,
        });
        let updatedMapped = null;
        setPatients((prev) =>
          prev.map((p) => {
            if (p.id !== patientId && String(p.numericId) !== String(patientId)) return p;
            updatedMapped = mapBackendPatientToUi(updated, staffList, p);
            return updatedMapped;
          })
        );
        refreshNotificationsAndStats();
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((r) => setAuditLogs((r?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }
        addToast({
          title: 'Clinical priority updated',
          message: `${updated.patient_code}: ${updated.clinical_priority}`,
          type: 'success',
        });
        return updatedMapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Unable to update clinical priority.');
        addToast({ title: 'Priority update failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser, refreshNotificationsAndStats, staffList]
  );

  const retryPatientAIAnalysis = useCallback(
    async (patientId) => {
      try {
        const raw = await aiApi.retry(patientId);
        const mapped = mapBackendAISummaryToUi(raw);
        setPatients((prev) =>
          prev.map((p) => {
            if (p.id !== patientId) return p;
            const nextSummaries = [mapped, ...(p.aiSummaries || []).filter((s) => s.jobStatus !== 'Failed')];
            return {
              ...p,
              aiStatus: 'Completed',
              aiFlags: mapped.aiFlags || [],
              aiWarningCategory: mapped.warningCategory || p.aiWarningCategory,
              aiWarningReason: mapped.warningReason || p.aiWarningReason,
              aiWarningEvidence: mapped.warningEvidence || p.aiWarningEvidence,
              aiSuggestedRank: mapped.suggestedReviewRank ?? p.aiSuggestedRank,
              aiSummaries: nextSummaries,
              aiSummary: mapped,
            };
          })
        );
        refreshNotificationsAndStats();
        addToast({
          title: 'AI analysis completed',
          message: `Summary ready for clinical staff review (${patientId}).`,
          type: 'success',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(
          err,
          'AI analysis is temporarily unavailable. Staff can continue patient assessment.'
        );
        addToast({ title: 'AI analysis unavailable', message: parsed.message, type: 'warning' });
        throw new Error(parsed.message);
      }
    },
    [addToast]
  );

  const updateReviewCategory = useCallback(
    async (patientId, newCategory, reason) => {
      try {
        const updated = await reassessmentsApi.updateCategory(patientId, {
          review_category: newCategory,
          reason,
        });
        let updatedMapped = null;
        setPatients((prev) =>
          prev.map((p) => {
            if (p.id !== patientId && String(p.numericId) !== String(patientId)) return p;
            updatedMapped = mapBackendPatientToUi(updated, staffList, p);
            return updatedMapped;
          })
        );
        refreshNotificationsAndStats();
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((r) => setAuditLogs((r?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }
        addToast({
          title: 'Review category updated',
          message: `${updated.patient_code} set to ${newCategory}.`,
          type: 'success',
        });
        return updatedMapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Unable to update review category.');
        addToast({ title: 'Update failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser, refreshNotificationsAndStats, staffList]
  );

  const assignPatientStaff = useCallback(
    async (patientId, staffName) => {
      const matched = staffList.find((s) => s.name === staffName);
      return updatePatientRecord(
        patientId,
        { assigned_staff_id: matched ? matched.numericId : null },
        'Assigned staff updated'
      );
    },
    [staffList, updatePatientRecord]
  );

  const archivePatient = useCallback(
    async (patientId, reason) => {
      if (!currentUser || !canArchivePatient(currentUser.role)) {
        const msg = 'Only Administrator or Doctor roles can archive patient records.';
        addToast({ title: 'Permission denied', message: msg, type: 'error' });
        throw new Error(msg);
      }
      try {
        const res = await patientsApi.archive(patientId, reason);
        setPatients((prev) =>
          prev.filter((p) => p.id !== patientId && String(p.numericId) !== String(patientId))
        );
        refreshNotificationsAndStats();
        if (canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((r) => setAuditLogs((r?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }
        addToast({
          title: `Patient ${res.patient_code} archived`,
          message: res.message,
          type: 'info',
        });
        return res;
      } catch (err) {
        const parsed = extractApiError(err, 'Failed to archive patient.');
        addToast({ title: 'Archival failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser, refreshNotificationsAndStats]
  );

  const fetchPatientDetails = useCallback(
    async (patientId) => {
      const [bp, vitalsList, reassessData, aiList] = await Promise.all([
        patientsApi.get(patientId),
        vitalsApi.list(patientId).catch(() => []),
        reassessmentsApi.list(patientId).catch(() => ({ items: [], schedule: null })),
        aiApi.listForPatient(patientId).catch(() => []),
      ]);
      const mappedSummaries = (aiList || []).map(mapBackendAISummaryToUi);
      const mappedVitals = (vitalsList || []).map(mapBackendVitalToUi);
      const mappedReassessments = (reassessData?.items || []).map(mapBackendReassessmentToUi);
      let finalPatient = null;
      setPatients((prev) => {
        const existing = prev.find((p) => p.id === bp.patient_code);
        finalPatient = mapBackendPatientToUi(bp, staffList, existing);
        finalPatient.vitalsHistory = mappedVitals;
        finalPatient.reassessments = mappedReassessments;
        finalPatient.reassessmentSchedule = reassessData?.schedule || finalPatient.reassessmentSchedule;
        if (mappedReassessments.length > 0) {
          finalPatient.lastReassessmentAt = mappedReassessments[0].timestamp;
        }
        finalPatient.aiSummaries = mappedSummaries;
        finalPatient.aiSummary = mappedSummaries[0] || finalPatient.aiSummary || null;
        if (existing) {
          return prev.map((p) => (p.id === bp.patient_code ? finalPatient : p));
        }
        return [finalPatient, ...prev];
      });
      return finalPatient;
    },
    [staffList]
  );

  // Automatically poll live queue while any recently saved/updated patient has pending or processing background AI analysis
  const hasPendingAI = useMemo(() => {
    const nowMs = Date.now();
    return patients.some((p) => {
      if (p.aiStatus === 'Processing') return true;
      if (p.aiStatus !== 'Pending') return false;
      const updatedMs = new Date(p.updatedAt || p.createdAt || 0).getTime();
      return !Number.isNaN(updatedMs) && nowMs - updatedMs < 120000;
    });
  }, [patients]);

  useEffect(() => {
    if (!currentUser || !hasPendingAI) return undefined;
    const timer = setInterval(async () => {
      try {
        const [queueRes, notifRes] = await Promise.all([
          queueApi.snapshot(),
          notificationsApi.list().catch(() => null),
        ]);
        if (notifRes?.items) {
          const mappedNotifs = notifRes.items.map(mapBackendNotificationToUi);
          setNotifications((prevNotifs) => {
            const prevIds = new Set(prevNotifs.map((n) => n.id));
            mappedNotifs
              .filter(
                (n) =>
                  !prevIds.has(n.id) &&
                  !n.acknowledged &&
                  n.notificationType === 'AI_EMERGENCY_WARNING'
              )
              .forEach((n) => {
                addToast({
                  title: n.title,
                  message: n.message,
                  type: 'error',
                  duration: 6000,
                });
              });
            return mappedNotifs;
          });
        }
        setPatients((prev) => {
          const prevMap = new Map(prev.map((p) => [p.id, p]));
          return (queueRes?.items || []).map((bp) => {
            const existing = prevMap.get(bp.patient_code);
            const mapped = mapBackendPatientToUi(bp, staffList, existing);
            if (bp.latest_ai_summary) {
              const latestUi = mapBackendAISummaryToUi(bp.latest_ai_summary);
              const existingIds = new Set((existing?.aiSummaries || []).map((s) => s.id));
              mapped.aiSummary = latestUi;
              mapped.aiSummaries = existingIds.has(latestUi.id)
                ? existing.aiSummaries.map((s) => (s.id === latestUi.id ? latestUi : s))
                : [latestUi, ...(existing?.aiSummaries || [])];
            }
            return mapped;
          });
        });
      } catch {
        // Silent background poll retry on next tick
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [addToast, currentUser, hasPendingAI, staffList]);

  const createStaffMember = useCallback(
    async (staffPayload) => {
      try {
        const created = await staffApi.create(staffPayload);
        const mapped = mapBackendStaffToUi(created);
        setStaffList((prev) => [mapped, ...prev]);
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((res) => setAuditLogs((res?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }
        addToast({
          title: 'Staff account created',
          message: `${mapped.name} (${mapped.role}) added.`,
          type: 'success',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Failed to create staff account.');
        addToast({ title: 'Staff creation failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser]
  );

  // Real Gemini AI integration actions
  const generatePatientAISummary = useCallback(
    async (patientId, { rawNotes = '', sourceLanguage = 'en' } = {}) => {
      try {
        const raw = await aiApi.summarize(patientId, {
          raw_notes: rawNotes.trim() || null,
          source_language: sourceLanguage || 'en',
        });
        const mapped = mapBackendAISummaryToUi(raw);
        setPatients((prev) =>
          prev.map((p) => {
            if (p.id !== patientId) return p;
            const nextSummaries = [mapped, ...(p.aiSummaries || [])];
            return { ...p, aiSummaries: nextSummaries, aiSummary: mapped };
          })
        );
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((r) => setAuditLogs((r?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }
        addToast({
          title: 'Intake summary draft ready',
          message: 'Staff review and approval is required before finalising.',
          type: 'info',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Failed to generate AI intake summary.');
        addToast({ title: 'AI summarisation failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser]
  );

  const editAISummary = useCallback(
    async (patientId, summaryId, { summaryText, translatedSummary, structuredExtraction }) => {
      try {
        const raw = await aiApi.edit(summaryId, {
          summary_text: summaryText,
          translated_summary: translatedSummary,
          structured_extraction: structuredExtraction,
        });
        const mapped = mapBackendAISummaryToUi(raw);
        setPatients((prev) =>
          prev.map((p) => {
            if (p.id !== patientId) return p;
            const nextSummaries = (p.aiSummaries || []).map((s) =>
              s.id === summaryId ? mapped : s
            );
            return {
              ...p,
              aiSummaries: nextSummaries,
              aiSummary: p.aiSummary?.id === summaryId ? mapped : p.aiSummary,
            };
          })
        );
        addToast({
          title: 'AI draft updated',
          message: 'Draft edited; staff approval reset until re-confirmed.',
          type: 'info',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Failed to update AI draft.');
        addToast({ title: 'Edit failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast]
  );

  const translateAISummary = useCallback(
    async (patientId, summaryId, targetLanguage) => {
      try {
        const raw = await aiApi.translate(summaryId, targetLanguage);
        const mapped = mapBackendAISummaryToUi(raw);
        setPatients((prev) =>
          prev.map((p) => {
            if (p.id !== patientId) return p;
            const nextSummaries = (p.aiSummaries || []).map((s) =>
              s.id === summaryId ? mapped : s
            );
            return {
              ...p,
              aiSummaries: nextSummaries,
              aiSummary: p.aiSummary?.id === summaryId ? mapped : p.aiSummary,
            };
          })
        );
        addToast({
          title: `Translated to ${targetLanguage}`,
          message: 'Review translated summary before staff approval.',
          type: 'success',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Failed to translate AI summary.');
        addToast({ title: 'Translation failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast]
  );

  const approveAISummary = useCallback(
    async (patientId, summaryId, { approved = true, reviewNotes = '' } = {}) => {
      try {
        const raw = await aiApi.approve(summaryId, { approved, reviewNotes });
        const mapped = mapBackendAISummaryToUi(raw);
        setPatients((prev) =>
          prev.map((p) => {
            if (p.id !== patientId) return p;
            const nextSummaries = (p.aiSummaries || []).map((s) =>
              s.id === summaryId ? mapped : s
            );
            return {
              ...p,
              aiSummaries: nextSummaries,
              aiSummary: p.aiSummary?.id === summaryId ? mapped : p.aiSummary,
            };
          })
        );
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((r) => setAuditLogs((r?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }
        addToast({
          title: approved ? 'AI summary approved by staff' : 'AI summary rejected',
          message: `Recorded decision for ${patientId}.`,
          type: approved ? 'success' : 'warning',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Failed to record approval decision.');
        addToast({ title: 'Approval failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser]
  );

  // Persistent vital signs, reassessment checks, and notification acknowledgements
  const addVitalSigns = useCallback(
    async (patientId, vitalInput) => {
      try {
        const raw = await vitalsApi.record(patientId, mapUiVitalToBackend(vitalInput));
        const mapped = mapBackendVitalToUi(raw);
        setPatients((prev) =>
          prev.map((p) =>
            p.id === patientId
              ? { ...p, vitalsHistory: [mapped, ...(p.vitalsHistory || [])] }
              : p
          )
        );
        refreshNotificationsAndStats();
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((r) => setAuditLogs((r?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }
        addToast({
          title: 'Vital signs recorded',
          message:
            mapped.flaggedParameters?.length > 0
              ? `Observation saved with ${mapped.flaggedParameters.length} flagged reading(s).`
              : `Vital signs saved for ${patientId}.`,
          type: mapped.flaggedParameters?.length > 0 ? 'warning' : 'success',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Unable to record vital signs.');
        addToast({ title: 'Vital entry failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser, refreshNotificationsAndStats]
  );

  const addReassessment = useCallback(
    async (patientId, { outcome, notes, newCategory }) => {
      try {
        const raw = await reassessmentsApi.record(patientId, {
          outcome,
          notes,
          new_review_category: newCategory || null,
        });
        const mapped = mapBackendReassessmentToUi(raw);
        setPatients((prev) =>
          prev.map((p) =>
            p.id === patientId
              ? {
                  ...p,
                  lastReassessmentAt: mapped.timestamp,
                  reviewCategory: mapped.newReviewCategory || p.reviewCategory,
                  awaitingReview: (mapped.newReviewCategory || p.reviewCategory) === 'Needs review',
                  reassessments: [mapped, ...(p.reassessments || [])],
                }
              : p
          )
        );
        refreshNotificationsAndStats();
        if (currentUser && canViewAuditLogs(currentUser.role)) {
          auditApi
            .list({ page: 1, page_size: 50 })
            .then((r) => setAuditLogs((r?.items || []).map(mapBackendAuditToUi)))
            .catch(() => {});
        }
        addToast({
          title: 'Reassessment completed',
          message: `${patientId} reassessment timer updated.`,
          type: 'success',
        });
        return mapped;
      } catch (err) {
        const parsed = extractApiError(err, 'Unable to record reassessment.');
        addToast({ title: 'Reassessment failed', message: parsed.message, type: 'error' });
        throw new Error(parsed.message);
      }
    },
    [addToast, currentUser, refreshNotificationsAndStats]
  );

  const acknowledgeNotification = useCallback(
    async (notifId) => {
      try {
        const raw = await notificationsApi.acknowledge(notifId);
        const mapped = mapBackendNotificationToUi(raw);
        setNotifications((prev) => prev.map((n) => (n.id === notifId ? mapped : n)));
      } catch (err) {
        const parsed = extractApiError(err, 'Unable to acknowledge notification.');
        addToast({ title: 'Action failed', message: parsed.message, type: 'error' });
      }
    },
    [addToast]
  );

  const acknowledgeAllNotifications = useCallback(async () => {
    try {
      await notificationsApi.acknowledgeAll();
      const res = await notificationsApi.list();
      setNotifications((res?.items || []).map(mapBackendNotificationToUi));
      addToast({
        title: 'All notifications acknowledged',
        message: 'Notification queue cleared.',
        type: 'info',
      });
    } catch (err) {
      const parsed = extractApiError(err, 'Unable to acknowledge notifications.');
      addToast({ title: 'Action failed', message: parsed.message, type: 'error' });
    }
  }, [addToast]);

  const metrics = useMemo(() => {
    const nowMs = Date.now();
    let awaitingReview = 0;
    let awaitingAssessment = 0;
    let underReview = 0;
    let immediate = 0;
    let urgent = 0;
    let reassessmentRequired = 0;
    let completedRecords = 0;
    let incompleteRecords = 0;

    patients.forEach((p) => {
      if (p.awaitingReview || p.reviewCategory === 'Needs review') awaitingReview += 1;
      if (
        (p.clinicalPriority || 'Unassigned') === 'Unassigned' ||
        p.reviewStatus === 'Awaiting Staff Assessment'
      ) {
        awaitingAssessment += 1;
      }
      if (['Staff Review Required', 'In Progress'].includes(p.reviewStatus)) {
        underReview += 1;
      }
      if (p.reviewStatus === 'Completed') {
        completedRecords += 1;
      }
      if (p.reviewCategory === 'Immediate review') immediate += 1;
      if (p.reviewCategory === 'Urgent review') urgent += 1;
      if (getMissingPatientFields(p).length > 0) incompleteRecords += 1;
      const reassess = getReassessmentStatus(p, nowMs, preferences.reassessIntervals);
      if (reassess.status === 'overdue' || reassess.status === 'due_soon' || p.reviewStatus === 'Reassessment Due') {
        reassessmentRequired += 1;
      }
    });

    return {
      totalPatients: patients.length,
      awaitingAssessment,
      underReview,
      reassessmentRequired,
      completedRecords,
      awaitingReview,
      immediate,
      urgent,
      incompleteRecords,
    };
  }, [patients, preferences.reassessIntervals]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.acknowledged).length,
    [notifications]
  );

  const value = {
    currentUser,
    isAuthenticated: Boolean(currentUser),
    authLoading,
    authError,
    clearAuthError,
    login,
    logout,
    patients,
    staffList,
    notifications,
    unreadNotificationsCount,
    auditLogs,
    arrivalStats,
    backendHealth,
    protocolStatus,
    dataLoading,
    dataError,
    refreshData,
    metrics,
    preferences,
    setPreferences,
    registrationDraft,
    saveDraft,
    clearDraft,
    registerPatient,
    updatePatientRecord,
    assignClinicalPriority,
    updateReviewCategory,
    assignPatientStaff,
    archivePatient,
    fetchPatientDetails,
    createStaffMember,
    generatePatientAISummary,
    retryPatientAIAnalysis,
    editAISummary,
    translateAISummary,
    approveAISummary,
    addVitalSigns,
    addReassessment,
    acknowledgeNotification,
    acknowledgeAllNotifications,
    toasts,
    addToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
