import { createContext, useCallback, useMemo, useState } from 'react';
import {
  DEMO_ARRIVAL_STATS,
  DEMO_STAFF,
  INITIAL_DEMO_AUDIT_LOGS,
  INITIAL_DEMO_NOTIFICATIONS,
  INITIAL_DEMO_PATIENTS,
} from '../services/mockData';
import {
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';

export const AppContext = createContext(null);

const DRAFT_STORAGE_KEY = 'fp1h_registration_draft_v1';

export function AppProvider({ children }) {
  const [patients, setPatients] = useState(INITIAL_DEMO_PATIENTS);
  const [staffList, setStaffList] = useState(DEMO_STAFF);
  const [currentUser, setCurrentUser] = useState(DEMO_STAFF[1]); // Marcus Reid, RN (Charge Nurse)
  const [notifications, setNotifications] = useState(INITIAL_DEMO_NOTIFICATIONS);
  const [auditLogs, setAuditLogs] = useState(INITIAL_DEMO_AUDIT_LOGS);
  const [arrivalStats] = useState(DEMO_ARRIVAL_STATS);
  const [toasts, setToasts] = useState([]);
  const [sessionLocked, setSessionLocked] = useState(false);

  const [preferences, setPreferences] = useState({
    tableDensity: 'comfortable', // 'comfortable' | 'compact'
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
    ({ title, message, type = 'info', duration = 4200 }) => {
      const id = `TST-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, message, type }]);
      if (duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
    },
    [dismissToast]
  );

  const appendAuditLog = useCallback(
    ({ action, patientId, previousValue, newValue, reason }) => {
      const entry = {
        id: `AUD-${Date.now().toString().slice(-5)}`,
        staffMember: currentUser.name,
        action,
        patientId,
        previousValue: previousValue ?? '—',
        newValue: newValue ?? '—',
        reason: reason || 'Not specified',
        timestamp: new Date().toISOString(),
      };
      setAuditLogs((prev) => [entry, ...prev]);
    },
    [currentUser.name]
  );

  const saveDraft = useCallback(
    (draftData) => {
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftData));
      } catch {
        // Ignore storage quota errors in demo mode
      }
      setRegistrationDraft(draftData);
      addToast({
        title: 'Registration draft saved',
        message: 'Saved locally in demonstration mode. Incomplete fields remain flagged.',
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
    (formData) => {
      const nextNum = 1042 + patients.length;
      const patientId = formData.patientId?.trim() || `PT-${nextNum}`;
      const nowIso = new Date().toISOString();

      const hasAnyVital = [
        formData.heartRate,
        formData.systolicBp,
        formData.diastolicBp,
        formData.respiratoryRate,
        formData.spo2,
        formData.temperature,
        formData.painScore,
      ].some((val) => val !== '' && val !== null && val !== undefined);

      const initialVitals = hasAnyVital
        ? [
            {
              id: `VT-${patientId}-1`,
              recordedAt: nowIso,
              recordedBy: currentUser.name,
              heartRate: formData.heartRate !== '' ? Number(formData.heartRate) : null,
              systolicBp: formData.systolicBp !== '' ? Number(formData.systolicBp) : null,
              diastolicBp: formData.diastolicBp !== '' ? Number(formData.diastolicBp) : null,
              respiratoryRate:
                formData.respiratoryRate !== '' ? Number(formData.respiratoryRate) : null,
              spo2: formData.spo2 !== '' ? Number(formData.spo2) : null,
              temperature: formData.temperature !== '' ? Number(formData.temperature) : null,
              painScore: formData.painScore !== '' ? Number(formData.painScore) : null,
              consciousness: formData.consciousness || 'Not assessed',
              notes: formData.vitalNotes || 'Baseline intake reading.',
            },
          ]
        : [];

      const parsedSymptoms = formData.symptomsText
        ? formData.symptomsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      const parsedMeds = formData.medicationsText
        ? formData.medicationsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      const parsedAllergies = formData.allergiesText
        ? formData.allergiesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      const newPatient = {
        id: patientId,
        displayName: formData.displayName?.trim() || `Synthetic Case #${nextNum}`,
        age: formData.age !== '' ? Number(formData.age) : null,
        sex: formData.sex || '',
        arrivalMode: formData.arrivalMode || 'Walk-in',
        arrivalTime: nowIso,
        chiefComplaint: formData.chiefComplaint?.trim() || '',
        onsetNotes: formData.onsetNotes?.trim() || '',
        reviewCategory: formData.reviewCategory || 'Needs review',
        awaitingReview: true,
        assignedStaff: formData.assignedStaff || '',
        symptoms: parsedSymptoms,
        medicalHistory: formData.medicalHistory?.trim() || '',
        medications: parsedMeds,
        medicationStatus:
          formData.medicationStatus ||
          (parsedMeds.length > 0 ? 'recorded' : 'not_assessed'),
        allergies: parsedAllergies,
        allergyStatus:
          formData.allergyStatus ||
          (parsedAllergies.length > 0 ? 'recorded' : 'not_assessed'),
        allergiesRecorded:
          formData.allergyStatus === 'none_reported' || parsedAllergies.length > 0,
        additionalObservations: formData.additionalObservations?.trim() || '',
        lastReassessmentAt: null,
        vitalsHistory: initialVitals,
        reassessments: [],
        aiSummary: null,
      };

      const missing = getMissingPatientFields(newPatient);
      setPatients((prev) => [newPatient, ...prev]);

      appendAuditLog({
        action: missing.length > 0 ? 'Partial Patient Registration' : 'Patient Registration',
        patientId,
        previousValue: 'None',
        newValue: `${newPatient.reviewCategory}${missing.length > 0 ? ` (${missing.length} missing fields)` : ''}`,
        reason:
          missing.length > 0
            ? `Intake submitted with ${missing.length} incomplete field(s) flagged.`
            : 'Complete baseline intake registration submitted.',
      });

      if (missing.length > 0) {
        setNotifications((prev) => [
          {
            id: `NTF-${Date.now().toString().slice(-5)}`,
            patientId,
            title: `Incomplete Record Flagged — ${patientId}`,
            message: `${missing.length} missing field(s): ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '...' : ''}`,
            severity: 'medium',
            createdAt: nowIso,
            acknowledged: false,
            acknowledgedBy: null,
            acknowledgedAt: null,
          },
          ...prev,
        ]);
      }

      clearDraft();
      addToast({
        title: `Patient ${patientId} registered`,
        message:
          missing.length > 0
            ? `Added to queue with ${missing.length} missing field warning(s).`
            : 'Added to live patient queue.',
        type: missing.length > 0 ? 'warning' : 'success',
      });

      return newPatient;
    },
    [addToast, appendAuditLog, clearDraft, currentUser.name, patients.length]
  );

  const updateReviewCategory = useCallback(
    (patientId, newCategory, reason) => {
      let prevCategory = '';
      setPatients((prev) =>
        prev.map((p) => {
          if (p.id !== patientId) return p;
          prevCategory = p.reviewCategory;
          return {
            ...p,
            reviewCategory: newCategory,
            awaitingReview: newCategory === 'Needs review',
          };
        })
      );

      appendAuditLog({
        action: 'Updated Staff Review Category',
        patientId,
        previousValue: prevCategory,
        newValue: newCategory,
        reason,
      });

      addToast({
        title: 'Review category updated',
        message: `${patientId} moved from ${prevCategory} to ${newCategory}.`,
        type: 'success',
      });
    },
    [addToast, appendAuditLog]
  );

  const assignPatientStaff = useCallback(
    (patientId, staffName, reason = 'Shift workload assignment') => {
      let prevStaff = 'Unassigned';
      setPatients((prev) =>
        prev.map((p) => {
          if (p.id !== patientId) return p;
          prevStaff = p.assignedStaff || 'Unassigned';
          return { ...p, assignedStaff: staffName };
        })
      );

      appendAuditLog({
        action: 'Updated Assigned Staff',
        patientId,
        previousValue: prevStaff,
        newValue: staffName || 'Unassigned',
        reason,
      });

      addToast({
        title: 'Staff assignment updated',
        message: `${patientId} assigned to ${staffName || 'Unassigned'}.`,
        type: 'info',
      });
    },
    [addToast, appendAuditLog]
  );

  const addVitalSigns = useCallback(
    (patientId, vitalInput) => {
      const nowIso = new Date().toISOString();
      const newReading = {
        id: `VT-${patientId}-${Date.now().toString().slice(-4)}`,
        recordedAt: nowIso,
        recordedBy: currentUser.name,
        heartRate: vitalInput.heartRate !== '' ? Number(vitalInput.heartRate) : null,
        systolicBp: vitalInput.systolicBp !== '' ? Number(vitalInput.systolicBp) : null,
        diastolicBp: vitalInput.diastolicBp !== '' ? Number(vitalInput.diastolicBp) : null,
        respiratoryRate:
          vitalInput.respiratoryRate !== '' ? Number(vitalInput.respiratoryRate) : null,
        spo2: vitalInput.spo2 !== '' ? Number(vitalInput.spo2) : null,
        temperature: vitalInput.temperature !== '' ? Number(vitalInput.temperature) : null,
        painScore: vitalInput.painScore !== '' ? Number(vitalInput.painScore) : null,
        consciousness: vitalInput.consciousness || 'Not assessed',
        notes: vitalInput.notes?.trim() || '',
      };

      let prevSummary = 'No prior vitals';
      setPatients((prev) =>
        prev.map((p) => {
          if (p.id !== patientId) return p;
          const prevLatest = p.vitalsHistory[0];
          if (prevLatest) {
            prevSummary = `HR ${prevLatest.heartRate ?? '—'}, BP ${prevLatest.systolicBp ?? '—'}/${prevLatest.diastolicBp ?? '—'}, SpO2 ${prevLatest.spo2 ?? '—'}%`;
          }
          return {
            ...p,
            vitalsHistory: [newReading, ...p.vitalsHistory],
          };
        })
      );

      const newSummary = `HR ${newReading.heartRate ?? '—'}, BP ${newReading.systolicBp ?? '—'}/${newReading.diastolicBp ?? '—'}, SpO2 ${newReading.spo2 ?? '—'}%`;

      appendAuditLog({
        action: 'Recorded Vital Signs',
        patientId,
        previousValue: prevSummary,
        newValue: newSummary,
        reason: vitalInput.notes?.trim() || 'Routine vital signs observation.',
      });

      addToast({
        title: 'Vital signs recorded',
        message: `New observation saved for ${patientId}. Missing fields remain flagged.`,
        type: 'success',
      });
    },
    [addToast, appendAuditLog, currentUser.name]
  );

  const addReassessment = useCallback(
    (patientId, { outcome, notes, newCategory }) => {
      const nowIso = new Date().toISOString();
      let prevCategory = '';
      setPatients((prev) =>
        prev.map((p) => {
          if (p.id !== patientId) return p;
          prevCategory = p.reviewCategory;
          const check = {
            id: `RA-${patientId}-${Date.now().toString().slice(-4)}`,
            timestamp: nowIso,
            staffName: currentUser.name,
            outcome,
            notes,
          };
          return {
            ...p,
            lastReassessmentAt: nowIso,
            awaitingReview: false,
            reviewCategory: newCategory || p.reviewCategory,
            reassessments: [check, ...p.reassessments],
          };
        })
      );

      appendAuditLog({
        action: 'Logged Reassessment Check',
        patientId,
        previousValue: prevCategory,
        newValue: `${newCategory || prevCategory} (${outcome})`,
        reason: notes || 'Scheduled reassessment completed.',
      });

      addToast({
        title: 'Reassessment logged',
        message: `${patientId} reassessment timer reset.`,
        type: 'success',
      });
    },
    [addToast, appendAuditLog, currentUser.name]
  );

  const generateDemoAISummary = useCallback(
    (patientId) => {
      const patient = patients.find((p) => p.id === patientId);
      if (!patient) return;

      const missing = getMissingPatientFields(patient);
      const latest = patient.vitalsHistory[0];
      const vitalsText = latest
        ? `Latest recorded vitals: HR ${latest.heartRate ?? 'not recorded'} bpm, BP ${latest.systolicBp ?? '—'}/${latest.diastolicBp ?? '—'} mmHg, RR ${latest.respiratoryRate ?? 'not recorded'}/min, SpO2 ${latest.spo2 ?? 'not recorded'}%, Temp ${latest.temperature ?? 'not recorded'}°C.`
        : 'No baseline vital signs have been recorded yet.';

      const summary = {
        generatedAt: new Date().toISOString(),
        structuredNotes: `[Synthetic Prototype Output] ${patient.age ?? 'Age unknown'} y/o ${patient.sex || 'sex unrecorded'} (${patient.arrivalMode}) presenting with "${patient.chiefComplaint || 'chief complaint missing'}". Reported symptoms: ${patient.symptoms.length ? patient.symptoms.join(', ') : 'none documented'}. ${vitalsText} Intake notes: ${patient.additionalObservations || 'None.'}`,
        missingHighlights:
          missing.length > 0
            ? missing
            : ['All baseline structured intake fields are currently populated.'],
        staffReviewed: false,
        reviewedBy: null,
        reviewedAt: null,
      };

      setPatients((prev) =>
        prev.map((p) => (p.id === patientId ? { ...p, aiSummary: summary } : p))
      );

      appendAuditLog({
        action: 'Generated Prototype AI Summary',
        patientId,
        previousValue: patient.aiSummary ? 'Prior AI summary' : 'None',
        newValue: 'Unreviewed AI draft (Synthetic Demo)',
        reason: 'Requested structured intake summary.',
      });

      addToast({
        title: 'Prototype AI summary generated',
        message: 'Staff review and confirmation required before relying on intake notes.',
        type: 'info',
      });
    },
    [addToast, appendAuditLog, patients]
  );

  const confirmAISummaryReview = useCallback(
    (patientId, notes = 'Verified against patient chart') => {
      const nowIso = new Date().toISOString();
      setPatients((prev) =>
        prev.map((p) =>
          p.id === patientId && p.aiSummary
            ? {
                ...p,
                aiSummary: {
                  ...p.aiSummary,
                  staffReviewed: true,
                  reviewedBy: currentUser.name,
                  reviewedAt: nowIso,
                },
              }
            : p
        )
      );

      appendAuditLog({
        action: 'Confirmed AI Summary Review',
        patientId,
        previousValue: 'Unreviewed AI draft',
        newValue: `Confirmed by ${currentUser.name}`,
        reason: notes,
      });

      addToast({
        title: 'AI summary confirmed by staff',
        message: `Recorded confirmation for ${patientId}.`,
        type: 'success',
      });
    },
    [addToast, appendAuditLog, currentUser.name]
  );

  const acknowledgeNotification = useCallback(
    (notifId) => {
      const nowIso = new Date().toISOString();
      let targetPatient = 'SYSTEM';
      setNotifications((prev) =>
        prev.map((n) => {
          if (n.id !== notifId) return n;
          targetPatient = n.patientId || 'SYSTEM';
          return {
            ...n,
            acknowledged: true,
            acknowledgedBy: currentUser.name,
            acknowledgedAt: nowIso,
          };
        })
      );

      appendAuditLog({
        action: 'Acknowledged Notification',
        patientId: targetPatient,
        previousValue: 'Unread alert',
        newValue: 'Acknowledged',
        reason: `Acknowledged by ${currentUser.name}`,
      });
    },
    [appendAuditLog, currentUser.name]
  );

  const acknowledgeAllNotifications = useCallback(() => {
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) =>
        n.acknowledged
          ? n
          : {
              ...n,
              acknowledged: true,
              acknowledgedBy: currentUser.name,
              acknowledgedAt: nowIso,
            }
      )
    );
    addToast({
      title: 'All notifications acknowledged',
      message: 'Notification queue cleared for current shift view.',
      type: 'info',
    });
  }, [addToast, currentUser.name]);

  const toggleStaffStatus = useCallback((staffId) => {
    setStaffList((prev) =>
      prev.map((s) =>
        s.id === staffId
          ? {
              ...s,
              status: s.status === 'On Shift' ? 'Break (15m)' : 'On Shift',
            }
          : s
      )
    );
  }, []);

  const resetDemoData = useCallback(() => {
    setPatients(INITIAL_DEMO_PATIENTS);
    setNotifications(INITIAL_DEMO_NOTIFICATIONS);
    setAuditLogs(INITIAL_DEMO_AUDIT_LOGS);
    setStaffList(DEMO_STAFF);
    clearDraft();
    addToast({
      title: 'Demonstration data reset',
      message: 'Restored initial synthetic dataset.',
      type: 'info',
    });
  }, [addToast, clearDraft]);

  const metrics = useMemo(() => {
    const nowMs = Date.now();
    let awaitingReview = 0;
    let immediate = 0;
    let urgent = 0;
    let reassessmentRequired = 0;
    let incompleteRecords = 0;

    patients.forEach((p) => {
      if (p.awaitingReview || p.reviewCategory === 'Needs review') awaitingReview += 1;
      if (p.reviewCategory === 'Immediate review') immediate += 1;
      if (p.reviewCategory === 'Urgent review') urgent += 1;
      if (getMissingPatientFields(p).length > 0) incompleteRecords += 1;
      const reassess = getReassessmentStatus(p, nowMs, preferences.reassessIntervals);
      if (reassess.status === 'overdue' || reassess.status === 'due_soon') {
        reassessmentRequired += 1;
      }
    });

    return {
      totalPatients: patients.length,
      awaitingReview,
      immediate,
      urgent,
      reassessmentRequired,
      incompleteRecords,
    };
  }, [patients, preferences.reassessIntervals]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.acknowledged).length,
    [notifications]
  );

  const value = {
    patients,
    staffList,
    currentUser,
    setCurrentUser,
    notifications,
    unreadNotificationsCount,
    auditLogs,
    arrivalStats,
    metrics,
    preferences,
    setPreferences,
    registrationDraft,
    saveDraft,
    clearDraft,
    registerPatient,
    updateReviewCategory,
    assignPatientStaff,
    addVitalSigns,
    addReassessment,
    generateDemoAISummary,
    confirmAISummaryReview,
    acknowledgeNotification,
    acknowledgeAllNotifications,
    toggleStaffStatus,
    resetDemoData,
    toasts,
    addToast,
    dismissToast,
    sessionLocked,
    setSessionLocked,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
