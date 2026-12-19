const MISSING_FIELD_LABELS = {
  age: 'Age',
  sex: 'Sex',
  contact_info: 'Contact information',
  symptoms: 'Symptoms',
  medical_history: 'Medical history',
  allergies_not_assessed: 'Allergy status not assessed',
  medications_not_assessed: 'Medication history not assessed',
  assigned_staff: 'Assigned staff',
};

export function formatBackendMissingFields(missingFields = []) {
  return missingFields.map((key) => MISSING_FIELD_LABELS[key] || key);
}

export function getInitials(fullName = '') {
  const parts = fullName
    .replace(/\([^)]*\)/g, '')
    .replace(/,\s*(RN|MD|DO)$/i, '')
    .replace(/^Dr\.\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function mapBackendStaffToUi(bs) {
  return {
    id: bs.staff_code,
    numericId: bs.id,
    name: bs.full_name,
    username: bs.username,
    email: bs.email,
    role: bs.role,
    accountStatus: bs.account_status,
    initials: getInitials(bs.full_name),
    bay: bs.role,
    status: bs.account_status === 'active' ? 'On Shift' : bs.account_status,
    shiftWindow: 'Active Account',
    createdAt: bs.created_at,
  };
}

export function mapBackendVitalToUi(v) {
  if (!v) return null;
  return {
    id: v.id,
    recordedAt: v.recorded_at,
    recordedBy: v.recorded_by_name || 'Staff',
    heartRate: v.heart_rate,
    systolicBp: v.systolic_bp,
    diastolicBp: v.diastolic_bp,
    respiratoryRate: v.respiratory_rate,
    spo2: v.spo2,
    temperature: v.temperature,
    painScore: v.pain_score,
    consciousness: v.consciousness || 'Not assessed',
    notes: v.notes || '',
    missingParameters: v.missing_parameters || [],
    flaggedParameters: v.flagged_parameters || [],
  };
}

export function mapUiVitalToBackend(vitalInput) {
  return {
    heart_rate: vitalInput.heartRate !== '' && vitalInput.heartRate != null ? Number(vitalInput.heartRate) : null,
    systolic_bp: vitalInput.systolicBp !== '' && vitalInput.systolicBp != null ? Number(vitalInput.systolicBp) : null,
    diastolic_bp: vitalInput.diastolicBp !== '' && vitalInput.diastolicBp != null ? Number(vitalInput.diastolicBp) : null,
    respiratory_rate:
      vitalInput.respiratoryRate !== '' && vitalInput.respiratoryRate != null
        ? Number(vitalInput.respiratoryRate)
        : null,
    spo2: vitalInput.spo2 !== '' && vitalInput.spo2 != null ? Number(vitalInput.spo2) : null,
    temperature: vitalInput.temperature !== '' && vitalInput.temperature != null ? Number(vitalInput.temperature) : null,
    pain_score: vitalInput.painScore !== '' && vitalInput.painScore != null ? Number(vitalInput.painScore) : null,
    consciousness: vitalInput.consciousness || 'Alert',
    notes: vitalInput.notes?.trim() || null,
  };
}

export function mapBackendReassessmentToUi(r) {
  return {
    id: r.id,
    timestamp: r.completed_at,
    staffName: r.staff_name,
    outcome: r.outcome,
    notes: r.notes,
    previousReviewCategory: r.previous_review_category,
    newReviewCategory: r.new_review_category,
  };
}

export function mapBackendNotificationToUi(n) {
  return {
    id: n.id,
    patientId: n.patient_code || 'SYSTEM',
    notificationType: n.notification_type,
    title: n.title,
    message: n.message,
    severity: n.severity,
    acknowledged: Boolean(n.acknowledged),
    acknowledgedBy: n.acknowledged_by_name,
    acknowledgedAt: n.acknowledged_at,
    createdAt: n.created_at,
  };
}

export function mapBackendPatientToUi(bp, staffList = [], existingLocal = null) {
  const assignedObj = staffList.find((s) => s.numericId === bp.assigned_staff_id);
  const mappedLatestVital = bp.latest_vitals ? mapBackendVitalToUi(bp.latest_vitals) : null;
  const vitalsHistory =
    existingLocal?.vitalsHistory?.length > 0
      ? existingLocal.vitalsHistory
      : mappedLatestVital
        ? [mappedLatestVital]
        : [];
  const reassessments =
    Array.isArray(bp.reassessments)
      ? bp.reassessments.map(mapBackendReassessmentToUi)
      : existingLocal?.reassessments || [];

  const latestFromBackend = bp.latest_ai_summary
    ? mapBackendAISummaryToUi(bp.latest_ai_summary)
    : null;
  const existingSummary = existingLocal?.aiSummary || null;
  const resolvedAiSummary =
    latestFromBackend &&
    (!existingSummary ||
      latestFromBackend.id !== existingSummary.id ||
      latestFromBackend.updatedAt !== existingSummary.updatedAt)
      ? latestFromBackend
      : existingSummary || latestFromBackend;

  const existingSummariesList = existingLocal?.aiSummaries || [];
  const resolvedAiSummaries =
    latestFromBackend && !existingSummariesList.some((s) => s.id === latestFromBackend.id)
      ? [latestFromBackend, ...existingSummariesList]
      : existingSummariesList;

  return {
    id: bp.patient_code,
    numericId: bp.id,
    displayName: bp.full_name,
    age: bp.age,
    sex: bp.sex || '',
    contactInfo: bp.contact_info || '',
    arrivalMode: existingLocal?.arrivalMode || 'Intake',
    arrivalTime: bp.arrival_time,
    chiefComplaint: bp.chief_complaint,
    onsetDuration: bp.onset_duration || '',
    onsetNotes: bp.onset_duration || existingLocal?.onsetNotes || '',
    reviewCategory: bp.review_category || 'Needs review',
    clinicalPriority: bp.clinical_priority || 'Unassigned',
    priorityAssignedByName: bp.priority_assigned_by_name || '',
    priorityAssignedAt: bp.priority_assigned_at || null,
    priorityReason: bp.priority_reason || '',
    reviewStatus: bp.review_status || 'Awaiting Staff Assessment',
    aiStatus: bp.ai_status || 'Pending',
    aiFlags: bp.ai_flags || [],
    aiWarningCategory: bp.ai_warning_category || 'AI Analysis Pending/Failed',
    aiWarningReason: bp.ai_warning_reason || '',
    aiWarningEvidence: bp.ai_warning_evidence || [],
    aiSuggestedRank: bp.ai_suggested_rank ?? 4,
    aiSuggestedPosition: bp.ai_suggested_position ?? existingLocal?.aiSuggestedPosition ?? null,
    awaitingReview:
      (bp.clinical_priority || 'Unassigned') === 'Unassigned' ||
      bp.review_status === 'Awaiting Staff Assessment',
    assignedStaffId: bp.assigned_staff_id,
    assignedStaff: assignedObj ? assignedObj.name : '',
    symptoms: bp.symptoms || [],
    medicalHistory: bp.medical_history || '',
    medications: bp.current_medications || [],
    medicationStatus: bp.medication_status || 'not_assessed',
    allergies: bp.allergies || [],
    allergyStatus: bp.allergy_status || 'not_assessed',
    allergiesRecorded: bp.allergy_status !== 'not_assessed',
    additionalObservations: bp.additional_observations || existingLocal?.additionalObservations || '',
    missingFields: bp.missing_fields || [],
    missingFieldLabels: formatBackendMissingFields(bp.missing_fields || []),
    isArchived: Boolean(bp.is_archived),
    archivedAt: bp.archived_at,
    archiveReason: bp.archive_reason,
    createdAt: bp.created_at,
    updatedAt: bp.updated_at,
    lastReassessmentAt: bp.last_reassessment_at ?? existingLocal?.lastReassessmentAt ?? null,
    reassessmentSchedule: bp.reassessment_schedule || null,
    vitalsHistory,
    reassessments,
    aiSummaries: resolvedAiSummaries,
    aiSummary: resolvedAiSummary,
  };
}

export function mapUiPatientCreateToBackend(formData, staffList = []) {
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

  const matchedStaff = staffList.find(
    (s) => s.name === formData.assignedStaff || String(s.numericId) === String(formData.assignedStaff)
  );

  const allergyStatus =
    formData.allergyStatus || (parsedAllergies.length > 0 ? 'recorded' : 'not_assessed');
  const medicationStatus =
    formData.medicationStatus || (parsedMeds.length > 0 ? 'recorded' : 'not_assessed');

  const onsetParts = [];
  if (formData.onset?.trim()) onsetParts.push(`Onset: ${formData.onset.trim()}`);
  if (formData.duration?.trim()) onsetParts.push(`Duration: ${formData.duration.trim()}`);
  const combinedOnsetDuration =
    formData.onsetNotes?.trim() || (onsetParts.length > 0 ? onsetParts.join(' · ') : null);

  let parsedObservationIso = null;
  if (formData.observationTime) {
    const parsedDate = new Date(formData.observationTime);
    if (!Number.isNaN(parsedDate.getTime())) {
      parsedObservationIso = parsedDate.toISOString();
    }
  }

  return {
    patient_code: formData.patientId?.trim() || undefined,
    full_name: formData.displayName?.trim() || '',
    age: formData.age !== '' && formData.age !== null && formData.age !== undefined ? Number(formData.age) : null,
    sex: formData.sex || null,
    contact_info: formData.contactInfo?.trim() || null,
    chief_complaint: formData.chiefComplaint?.trim() || '',
    onset_duration: combinedOnsetDuration,
    symptoms: parsedSymptoms,
    medical_history: formData.medicalHistory?.trim() || null,
    additional_observations: formData.additionalObservations?.trim() || null,
    allergies: allergyStatus === 'recorded' ? parsedAllergies : [],
    allergy_status: allergyStatus,
    current_medications: medicationStatus === 'recorded' ? parsedMeds : [],
    medication_status: medicationStatus,
    review_category: formData.reviewCategory || 'Needs review',
    assigned_staff_id: matchedStaff ? matchedStaff.numericId : null,
    heart_rate: formData.heartRate !== '' && formData.heartRate != null ? Number(formData.heartRate) : null,
    systolic_bp: formData.systolicBp !== '' && formData.systolicBp != null ? Number(formData.systolicBp) : null,
    diastolic_bp: formData.diastolicBp !== '' && formData.diastolicBp != null ? Number(formData.diastolicBp) : null,
    respiratory_rate:
      formData.respiratoryRate !== '' && formData.respiratoryRate != null
        ? Number(formData.respiratoryRate)
        : null,
    spo2: formData.spo2 !== '' && formData.spo2 != null ? Number(formData.spo2) : null,
    temperature: formData.temperature !== '' && formData.temperature != null ? Number(formData.temperature) : null,
    consciousness: formData.consciousness || null,
    observation_time: parsedObservationIso,
    observation_notes: formData.vitalNotes?.trim() || null,
  };
}

export function mapBackendAISummaryToUi(ai) {
  return {
    id: ai.id,
    patientId: ai.patient_id,
    summaryText: ai.summary_text,
    structuredExtraction: ai.structured_extraction || {},
    documentedFacts: ai.documented_facts || [],
    patientReportedInfo: ai.patient_reported_info || [],
    missingInformation: ai.missing_information || [],
    missingInformationLabels: formatBackendMissingFields(ai.missing_information || []),
    unclearOrContradictory: ai.unclear_or_contradictory || [],
    aiFlags: ai.ai_flags || [],
    warningCategory: ai.warning_category || 'AI Analysis Pending/Failed',
    warningReason: ai.warning_reason || '',
    warningEvidence: ai.warning_evidence || [],
    suggestedReviewRank: ai.suggested_review_rank ?? 4,
    sourceLanguage: ai.source_language || 'en',
    targetLanguage: ai.target_language || null,
    translatedSummary: ai.translated_summary || null,
    modelName: ai.model_name,
    safetyDisclaimer: ai.safety_disclaimer,
    jobStatus: ai.job_status || 'Completed',
    errorMessage: ai.error_message || null,
    versionNumber: ai.version_number || 1,
    status: ai.status,
    isApproved: Boolean(ai.is_approved),
    createdByStaffId: ai.created_by_staff_id,
    editedByStaffId: ai.edited_by_staff_id,
    editedAt: ai.edited_at,
    approvedByStaffId: ai.approved_by_staff_id,
    approvedAt: ai.approved_at,
    staffReviewNotes: ai.staff_review_notes,
    createdAt: ai.created_at,
    updatedAt: ai.updated_at,
  };
}

const AUDIT_ACTION_LABELS = {
  AUTH_LOGIN_SUCCESS: 'Staff sign-in',
  AUTH_LOGIN_FAILED: 'Failed sign-in attempt',
  AUTH_LOGOUT: 'Staff sign-out',
  STAFF_CREATED: 'Created staff account',
  PATIENT_CREATED: 'Registered patient',
  PATIENT_UPDATED: 'Updated patient record',
  PATIENT_ARCHIVED: 'Archived patient record',
  AI_SUMMARY_GENERATED: 'Generated intake summary draft',
  AI_SUMMARY_EDITED: 'Edited intake summary draft',
  AI_SUMMARY_TRANSLATED: 'Translated intake summary',
  AI_SUMMARY_APPROVED: 'Approved intake summary',
  AI_SUMMARY_REJECTED: 'Rejected intake summary',
  AI_EMERGENCY_WARNING_RAISED: 'Potential emergency warning raised',
  AI_URGENT_WARNING_RAISED: 'Urgent review suggestion raised',
  AI_ANALYSIS_FAILED: 'AI analysis temporarily unavailable',
  CLINICAL_PRIORITY_ASSIGNED: 'Assigned clinical priority',
  VITAL_RECORDED: 'Recorded vital signs',
  REVIEW_CATEGORY_UPDATED: 'Updated review category',
  REASSESSMENT_COMPLETED: 'Completed reassessment',
  NOTIFICATION_ACKNOWLEDGED: 'Acknowledged notification',
  NOTIFICATIONS_ACKNOWLEDGED_ALL: 'Acknowledged all notifications',
};

const FIELD_DISPLAY_NAMES = {
  full_name: 'Full name',
  age: 'Age',
  sex: 'Sex',
  contact_info: 'Contact',
  chief_complaint: 'Chief complaint',
  symptoms: 'Symptoms',
  medical_history: 'Medical history',
  allergy_status: 'Allergy status',
  allergies: 'Allergies',
  medication_status: 'Medication status',
  current_medications: 'Medications',
  review_category: 'Review category',
  assigned_staff_id: 'Assigned staff',
};

export function mapBackendAuditToUi(al) {
  const details = al.details || {};
  let previousValue = '—';
  let newValue = '—';
  let reason = details.reason || details.review_notes || '—';

  if (details.changed_fields && typeof details.changed_fields === 'object') {
    const entries = Object.entries(details.changed_fields);
    previousValue = entries
      .map(([k, v]) => `${FIELD_DISPLAY_NAMES[k] || k}: ${v?.previous ?? 'Not recorded'}`)
      .join('; ');
    newValue = entries
      .map(([k, v]) => `${FIELD_DISPLAY_NAMES[k] || k}: ${v?.new ?? 'Not recorded'}`)
      .join('; ');
    reason = 'Patient record updated';
  } else if (al.event_type === 'PATIENT_CREATED') {
    newValue = details.review_category || 'Registered';
    reason =
      details.missing_fields_count > 0
        ? `${details.missing_fields_count} incomplete intake field(s)`
        : 'Baseline intake complete';
  } else if (al.event_type === 'STAFF_CREATED') {
    newValue = `${details.created_username || ''} (${details.assigned_role || ''})`;
    reason = 'New staff account added';
  } else if (al.event_type === 'AUTH_LOGIN_SUCCESS') {
    newValue = details.role || al.actor_role || 'Authenticated';
    reason = 'Staff session started';
  } else if (al.event_type === 'AUTH_LOGIN_FAILED') {
    newValue = 'Sign-in declined';
    reason = 'Invalid credentials or inactive account';
  } else if (al.event_type === 'AUTH_LOGOUT') {
    newValue = 'Signed out';
    reason = 'Staff session ended';
  } else if (al.event_type === 'VITAL_RECORDED') {
    const flagged = details.flagged_parameters || [];
    newValue = flagged.length ? `Flagged: ${flagged.join(', ')}` : 'Vital signs recorded';
    reason =
      details.missing_parameters?.length > 0
        ? `${details.missing_parameters.length} parameter(s) not recorded`
        : 'Complete vital set';
  } else if (al.event_type === 'REVIEW_CATEGORY_UPDATED') {
    const change = details.changed_fields?.review_category;
    previousValue = change?.previous || '—';
    newValue = change?.new || '—';
    reason = details.reason || 'Review category updated';
  } else if (al.event_type === 'REASSESSMENT_COMPLETED') {
    previousValue = details.previous_review_category || '—';
    newValue = details.new_review_category || details.outcome || 'Completed';
    reason = details.reason || details.outcome || 'Reassessment logged';
  } else if (al.event_type === 'NOTIFICATION_ACKNOWLEDGED') {
    newValue = 'Acknowledged';
    reason = details.title || 'Alert acknowledged';
  } else if (al.event_type === 'NOTIFICATIONS_ACKNOWLEDGED_ALL') {
    newValue = `${details.count ?? 0} alert(s) acknowledged`;
    reason = 'Cleared unread notifications';
  } else if (al.event_type?.startsWith('AI_SUMMARY_')) {
    newValue = details.is_approved
      ? 'Approved by clinical staff'
      : details.target_language
        ? `Translated (${details.target_language})`
        : 'Draft updated';
    reason = details.review_notes || 'Clinical documentation workflow';
  }

  return {
    id: `AUD-${al.id}`,
    numericId: al.id,
    staffMember: al.actor_username || 'System',
    actorRole: al.actor_role || '',
    action: AUDIT_ACTION_LABELS[al.event_type] || al.event_type,
    patientId: al.target_id || '—',
    previousValue,
    newValue,
    reason,
    timestamp: al.created_at,
  };
}
