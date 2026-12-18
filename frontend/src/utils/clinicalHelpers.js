/**
 * Workflow review categories (workflow labels, not clinically validated triage classifications)
 */
export const AI_WARNING_CATEGORIES = {
  EMERGENCY: 'Potential Emergency Warning',
  URGENT: 'Urgent Staff Review Suggested',
  ADDITIONAL: 'Additional Assessment Required',
  NONE: 'No AI Warning Identified',
  PENDING_FAILED: 'AI Analysis Pending/Failed',
};

export const AI_WARNING_META = {
  'Potential Emergency Warning': {
    label: 'Potential Emergency Warning',
    shortLabel: 'Potential Emergency Warning',
    badgeClass: 'badge--immediate',
    rank: 1,
    description:
      'Documented information suggests a possible emergency requiring immediate qualified staff assessment.',
  },
  'Urgent Staff Review Suggested': {
    label: 'Urgent Staff Review Suggested',
    shortLabel: 'Urgent Review Suggested',
    badgeClass: 'badge--urgent',
    rank: 2,
    description: 'Documented information requires prompt qualified staff review.',
  },
  'Additional Assessment Required': {
    label: 'Additional Assessment Required',
    shortLabel: 'Additional Assessment Required',
    badgeClass: 'badge--needs',
    rank: 3,
    description: 'More information or clinical observations are needed.',
  },
  'AI Analysis Pending/Failed': {
    label: 'AI Analysis Pending/Failed',
    shortLabel: 'AI Analysis Pending/Failed',
    badgeClass: 'badge--neutral',
    rank: 4,
    description: 'AI analysis is incomplete or unavailable; continue standard clinical assessment.',
  },
  'No AI Warning Identified': {
    label: 'No AI Warning Identified',
    shortLabel: 'No AI Warning Identified',
    badgeClass: 'badge--routine',
    rank: 5,
    description:
      'No warning was identified in the available documentation. This does NOT mean the patient is clinically safe or non-urgent.',
  },
};

export function getAIWarningMeta(category) {
  return AI_WARNING_META[category] || AI_WARNING_META['AI Analysis Pending/Failed'];
}

/**
 * Computes deterministic line-wise queue ordering:
 * Emergency -> Urgent -> Additional Assessment -> Normal/Routine -> Completed.
 * Explicit Staff Clinical Priority always takes precedence over AI-suggested warning order.
 */
export function sortQueuePatients(patients = [], orderMode = 'staff') {
  return [...patients].sort((a, b) => {
    const aDone = a.reviewStatus === 'Completed' ? 1 : 0;
    const bDone = b.reviewStatus === 'Completed' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    if (orderMode === 'ai_suggested') {
      const aWarnRank = getAIWarningMeta(a.aiWarningCategory).rank;
      const bWarnRank = getAIWarningMeta(b.aiWarningCategory).rank;
      if (aWarnRank !== bWarnRank) return aWarnRank - bWarnRank;
      return new Date(a.arrivalTime).getTime() - new Date(b.arrivalTime).getTime();
    }

    const aMeta = getPriorityMeta(a.clinicalPriority);
    const bMeta = getPriorityMeta(b.clinicalPriority);

    const getLineRank = (p, pMeta) => {
      if (pMeta.rank >= 1) return pMeta.rank * 10;
      const warnCat = p.aiWarningCategory || 'AI Analysis Pending/Failed';
      if (warnCat === 'Potential Emergency Warning') return 15;
      if (warnCat === 'Urgent Staff Review Suggested') return 25;
      if (warnCat === 'Additional Assessment Required') return 35;
      if (warnCat === 'No AI Warning Identified') return 45;
      return 38;
    };

    const aTier = getLineRank(a, aMeta);
    const bTier = getLineRank(b, bMeta);
    if (aTier !== bTier) return aTier - bTier;

    return new Date(a.arrivalTime).getTime() - new Date(b.arrivalTime).getTime();
  });
}

export const REVIEW_STATUSES = [
  'Awaiting Staff Assessment',
  'Staff Review Required',
  'In Progress',
  'Reassessment Due',
  'Completed',
];

export const CLINICAL_PRIORITY_OPTIONS = [
  {
    level: 'Priority 1 - Immediate',
    shortLabel: 'P1 · Immediate',
    badgeClass: 'badge--immediate',
    rank: 1,
    reassessIntervalMin: 15,
  },
  {
    level: 'Priority 2 - Urgent',
    shortLabel: 'P2 · Urgent',
    badgeClass: 'badge--urgent',
    rank: 2,
    reassessIntervalMin: 30,
  },
  {
    level: 'Priority 3 - Semi-Urgent',
    shortLabel: 'P3 · Semi-Urgent',
    badgeClass: 'badge--needs',
    rank: 3,
    reassessIntervalMin: 45,
  },
  {
    level: 'Priority 4 - Standard',
    shortLabel: 'P4 · Standard',
    badgeClass: 'badge--routine',
    rank: 4,
    reassessIntervalMin: 60,
  },
];

export function getPriorityMeta(priority) {
  const found = CLINICAL_PRIORITY_OPTIONS.find((p) => p.level === priority);
  if (found) return found;
  return {
    level: 'Unassigned',
    shortLabel: 'Awaiting Assessment',
    badgeClass: 'badge--neutral',
    rank: 0,
    reassessIntervalMin: 20,
  };
}

export const REVIEW_CATEGORIES = {
  IMMEDIATE: 'Immediate review',
  URGENT: 'Urgent review',
  ROUTINE: 'Routine review',
  NEEDS_REVIEW: 'Needs review',
};

export const REVIEW_CATEGORY_META = {
  'Immediate review': {
    label: 'Immediate review',
    badgeClass: 'badge--immediate',
    color: '#DC2626',
    rank: 1,
    reassessIntervalMin: 15,
    description: 'Flagged for immediate clinician visibility (workflow label only)',
  },
  'Urgent review': {
    label: 'Urgent review',
    badgeClass: 'badge--urgent',
    color: '#EA580C',
    rank: 2,
    reassessIntervalMin: 30,
    description: 'Flagged for urgent staff review (workflow label only)',
  },
  'Routine review': {
    label: 'Routine review',
    badgeClass: 'badge--routine',
    color: '#2563EB',
    rank: 3,
    reassessIntervalMin: 60,
    description: 'Standard review cadence (workflow label only)',
  },
  'Needs review': {
    label: 'Needs review',
    badgeClass: 'badge--needs',
    color: '#D97706',
    rank: 0,
    reassessIntervalMin: 20,
    description: 'Awaiting initial staff review or incomplete intake classification',
  },
};

export const VITAL_DEFINITIONS = [
  { key: 'heartRate', label: 'Heart Rate', shortLabel: 'HR', unit: 'bpm', min: 45, max: 120 },
  { key: 'systolicBp', label: 'Systolic BP', shortLabel: 'SBP', unit: 'mmHg', min: 90, max: 160 },
  { key: 'diastolicBp', label: 'Diastolic BP', shortLabel: 'DBP', unit: 'mmHg', min: 55, max: 100 },
  { key: 'respiratoryRate', label: 'Resp. Rate', shortLabel: 'RR', unit: '/min', min: 10, max: 24 },
  { key: 'spo2', label: 'SpO2', shortLabel: 'SpO2', unit: '%', min: 94, max: 100 },
  { key: 'temperature', label: 'Temperature', shortLabel: 'Temp', unit: '°C', min: 35.5, max: 38.0 },
];

/**
 * Computes missing information fields for a patient record.
 * Never treats missing fields or unrecorded vitals as normal.
 */
export function getMissingPatientFields(patient) {
  const missing = Array.isArray(patient.missingFieldLabels)
    ? [...patient.missingFieldLabels]
    : [];

  if (!Array.isArray(patient.missingFieldLabels)) {
    if (!patient.age && patient.age !== 0) missing.push('Age');
    if (!patient.sex) missing.push('Sex');
    if (!patient.chiefComplaint || !patient.chiefComplaint.trim()) missing.push('Chief complaint');
    if (!patient.symptoms || patient.symptoms.length === 0) missing.push('Symptoms');
    if (patient.allergyStatus === 'not_assessed' || !patient.allergiesRecorded) {
      missing.push('Allergy status not assessed');
    }
    if (patient.medicationStatus === 'not_assessed') {
      missing.push('Medication history not assessed');
    }
    if (!patient.assignedStaff) missing.push('Assigned staff');
  }

  const latestVitals = patient.vitalsHistory?.[0];
  if (!latestVitals) {
    missing.push('Baseline vital signs not recorded');
  } else {
    VITAL_DEFINITIONS.forEach((v) => {
      if (latestVitals[v.key] === null || latestVitals[v.key] === undefined || latestVitals[v.key] === '') {
        missing.push(`${v.shortLabel} not recorded`);
      }
    });
  }

  return missing;
}

export function getMissingVitalsList(vitalRecord) {
  if (!vitalRecord) {
    return VITAL_DEFINITIONS.map((v) => v.label);
  }
  return VITAL_DEFINITIONS.filter(
    (v) => vitalRecord[v.key] === null || vitalRecord[v.key] === undefined || vitalRecord[v.key] === ''
  ).map((v) => v.label);
}

export function isVitalOutOfReference(key, value) {
  if (value === null || value === undefined || value === '') return false;
  const def = VITAL_DEFINITIONS.find((v) => v.key === key);
  if (!def) return false;
  const num = Number(value);
  if (Number.isNaN(num)) return false;
  return num < def.min || num > def.max;
}

/**
 * Evaluates reassessment status against current reference time.
 */
export function getReassessmentStatus(patient, nowMs = Date.now(), customIntervals = null) {
  const intervalMin =
    customIntervals?.[patient.reviewCategory] ??
    REVIEW_CATEGORY_META[patient.reviewCategory]?.reassessIntervalMin ??
    30;

  const baselineIso = patient.lastReassessmentAt || patient.arrivalTime;
  const baselineMs = new Date(baselineIso).getTime();
  const elapsedMin = Math.max(0, Math.floor((nowMs - baselineMs) / 60000));
  const dueInMin = intervalMin - elapsedMin;

  if (!patient.lastReassessmentAt && elapsedMin >= intervalMin) {
    return {
      status: 'overdue',
      label: `Overdue (${elapsedMin}m since arrival)`,
      elapsedMin,
      dueInMin,
      intervalMin,
    };
  }

  if (dueInMin <= 0) {
    return {
      status: 'overdue',
      label: `Overdue by ${Math.abs(dueInMin)}m`,
      elapsedMin,
      dueInMin,
      intervalMin,
    };
  }

  if (dueInMin <= 10) {
    return {
      status: 'due_soon',
      label: `Due in ${dueInMin}m`,
      elapsedMin,
      dueInMin,
      intervalMin,
    };
  }

  return {
    status: 'on_track',
    label: `Due in ${dueInMin}m`,
    elapsedMin,
    dueInMin,
    intervalMin,
  };
}

export function formatTimeShort(isoString) {
  if (!isoString) return 'Not recorded';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Invalid time';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function formatDateTimeShort(isoString) {
  if (!isoString) return 'Not recorded';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatRelativeMinutes(isoString, nowMs = Date.now()) {
  if (!isoString) return 'Never';
  const diffMin = Math.max(0, Math.floor((nowMs - new Date(isoString).getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
}

export function formatVitalCompact(vital) {
  if (!vital) return 'No vitals recorded';
  const hr = vital.heartRate ?? '—';
  const bp =
    vital.systolicBp != null && vital.diastolicBp != null
      ? `${vital.systolicBp}/${vital.diastolicBp}`
      : vital.systolicBp != null
        ? `${vital.systolicBp}/—`
        : '—/—';
  const spo2 = vital.spo2 != null ? `${vital.spo2}%` : '—';
  const temp = vital.temperature != null ? `${vital.temperature}°C` : '—';
  return `HR ${hr} · BP ${bp} · SpO2 ${spo2} · ${temp}`;
}
