import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  History,
  PlusCircle,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import AISummaryPanel from '../components/AISummaryPanel';
import AIWarningBadge from '../components/AIWarningBadge';
import AuditTable from '../components/AuditTable';
import CategoryEditModal from '../components/CategoryEditModal';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import PriorityBadge from '../components/PriorityBadge';
import VitalSignsCard from '../components/VitalSignsCard';
import { useApp } from '../hooks/useApp';
import { extractApiError } from '../services/apiClient';
import {
  formatDateTimeShort,
  formatRelativeMinutes,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';
import {
  canArchivePatient,
  canAssignClinicalPriority,
  canLogReassessment,
  canViewAuditLogs,
} from '../utils/permissions';

const EMPTY_VITAL_FORM = {
  heartRate: '',
  systolicBp: '',
  diastolicBp: '',
  respiratoryRate: '',
  spo2: '',
  temperature: '',
  consciousness: 'Alert',
  notes: '',
};

export default function PatientDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    currentUser,
    patients,
    staffList,
    auditLogs,
    preferences,
    fetchPatientDetails,
    updatePatientRecord,
    assignClinicalPriority,
    archivePatient,
    addVitalSigns,
    addReassessment,
    editAISummary,
    translateAISummary,
    approveAISummary,
    retryPatientAIAnalysis,
  } = useApp();

  const patient = patients.find((p) => p.id === id || String(p.numericId) === String(id));

  const [loadingPatient, setLoadingPatient] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [priorityModalOpen, setPriorityModalOpen] = useState(false);

  // Mobile collapsible sections (all expanded by default on desktop via clean toggle controls)
  const [showVitalsForm, setShowVitalsForm] = useState(false);
  const [showReassessForm, setShowReassessForm] = useState(false);

  // Edit Patient Record Modal
  const [editRecordOpen, setEditRecordOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    full_name: '',
    age: '',
    sex: '',
    chief_complaint: '',
    onset_duration: '',
    symptoms: '',
    medical_history: '',
    allergy_status: 'not_assessed',
    allergies: '',
    medication_status: 'not_assessed',
    current_medications: '',
  });
  const [editError, setEditError] = useState('');
  const [savingRecord, setSavingRecord] = useState(false);

  // Archive Modal State (Administrator / Doctor only)
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const [archiving, setArchiving] = useState(false);

  // Vital Signs Entry State
  const [vitalForm, setVitalForm] = useState(EMPTY_VITAL_FORM);
  const [vitalError, setVitalError] = useState('');

  // Reassessment Entry State
  const [reassessOutcome, setReassessOutcome] = useState('Condition stable — continue monitoring');
  const [reassessNotes, setReassessNotes] = useState('');
  const [reassessError, setReassessError] = useState('');

  useEffect(() => {
    let active = true;
    setLoadingPatient(true);
    setLoadError('');
    fetchPatientDetails(id)
      .catch((err) => {
        if (active) {
          const parsed = extractApiError(err, `Patient ${id} could not be loaded.`);
          setLoadError(parsed.message);
        }
      })
      .finally(() => {
        if (active) setLoadingPatient(false);
      });
    return () => {
      active = false;
    };
  }, [id, fetchPatientDetails]);

  // Refresh full AI summaries list whenever background status finishes
  useEffect(() => {
    if (!patient) return undefined;
    if (patient.aiStatus === 'Completed' && (!patient.aiSummaries || patient.aiSummaries.length === 0)) {
      fetchPatientDetails(id).catch(() => {});
    }
    return undefined;
  }, [patient?.aiStatus, patient?.aiSummaries?.length, id, fetchPatientDetails]);

  const patientAudits = useMemo(
    () =>
      auditLogs.filter(
        (l) => l.patientId === id || (patient && l.patientId === patient.id)
      ),
    [auditLogs, id, patient]
  );

  if (loadingPatient && !patient) {
    return <LoadingSpinner label={`Loading patient record ${id}...`} />;
  }

  if (!patient) {
    return (
      <div className="card">
        <EmptyState
          title={`Patient ${id} not found`}
          description={loadError || 'This identifier is not present or has been archived.'}
          actionLabel="Return to Patient Queue"
          onAction={() => navigate('/queue')}
        />
      </div>
    );
  }

  const latestVitals = patient.vitalsHistory?.[0] || null;
  const reassessStatus = getReassessmentStatus(
    patient,
    Date.now(),
    preferences.reassessIntervals
  );
  const canPrioritise = canAssignClinicalPriority(currentUser?.role);
  const canReassess = canLogReassessment(currentUser?.role);

  const openEditRecordModal = () => {
    setEditForm({
      full_name: patient.displayName || '',
      age: patient.age !== null && patient.age !== undefined ? String(patient.age) : '',
      sex: patient.sex || '',
      chief_complaint: patient.chiefComplaint || '',
      onset_duration: patient.onsetDuration || '',
      symptoms: (patient.symptoms || []).join(', '),
      medical_history: patient.medicalHistory || '',
      allergy_status: patient.allergyStatus || 'not_assessed',
      allergies: (patient.allergies || []).join(', '),
      medication_status: patient.medicationStatus || 'not_assessed',
      current_medications: (patient.medications || []).join(', '),
    });
    setEditError('');
    setEditRecordOpen(true);
  };

  const handleSaveRecordEdit = async (e) => {
    e.preventDefault();
    if (!editForm.full_name.trim() || !editForm.chief_complaint.trim()) {
      setEditError('Patient name and chief complaint are required.');
      return;
    }
    const parsedAllergies = editForm.allergies
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedMeds = editForm.current_medications
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editForm.allergy_status === 'recorded' && parsedAllergies.length === 0) {
      setEditError('Specify allergies or update allergy status.');
      return;
    }
    if (editForm.medication_status === 'recorded' && parsedMeds.length === 0) {
      setEditError('Specify medications or update medication status.');
      return;
    }

    setEditError('');
    setSavingRecord(true);
    try {
      await updatePatientRecord(patient.id, {
        full_name: editForm.full_name.trim(),
        age: editForm.age !== '' ? Number(editForm.age) : null,
        sex: editForm.sex || null,
        chief_complaint: editForm.chief_complaint.trim(),
        onset_duration: editForm.onset_duration.trim() || null,
        symptoms: editForm.symptoms
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        medical_history: editForm.medical_history.trim() || null,
        allergy_status: editForm.allergy_status,
        allergies: editForm.allergy_status === 'recorded' ? parsedAllergies : [],
        medication_status: editForm.medication_status,
        current_medications: editForm.medication_status === 'recorded' ? parsedMeds : [],
      });
      await fetchPatientDetails(patient.id);
      setEditRecordOpen(false);
    } catch (err) {
      setEditError(err.message || 'Unable to save changes.');
    } finally {
      setSavingRecord(false);
    }
  };

  const handleConfirmArchive = async (e) => {
    e.preventDefault();
    if (!archiveReason.trim() || archiveReason.trim().length < 3) {
      setArchiveError('Enter an operational reason (at least 3 characters).');
      return;
    }
    setArchiveError('');
    setArchiving(true);
    try {
      await archivePatient(patient.id, archiveReason.trim());
      setArchiveOpen(false);
      navigate('/queue');
    } catch (err) {
      setArchiveError(err.message || 'Unable to archive patient.');
    } finally {
      setArchiving(false);
    }
  };

  const handleVitalSubmit = async (e) => {
    e.preventDefault();
    const hasNumeric = [
      vitalForm.heartRate,
      vitalForm.systolicBp,
      vitalForm.diastolicBp,
      vitalForm.respiratoryRate,
      vitalForm.spo2,
      vitalForm.temperature,
    ].some((v) => v !== '');

    if (!hasNumeric) {
      setVitalError('Enter at least one measurement.');
      return;
    }
    setVitalError('');
    try {
      await addVitalSigns(patient.id, vitalForm);
      setVitalForm(EMPTY_VITAL_FORM);
      setShowVitalsForm(false);
      await fetchPatientDetails(patient.id);
    } catch (err) {
      setVitalError(err.message || 'Unable to record vital signs.');
    }
  };

  const handleReassessSubmit = async (e) => {
    e.preventDefault();
    if (!reassessNotes.trim() || reassessNotes.trim().length < 3) {
      setReassessError('Document brief reassessment notes (at least 3 characters).');
      return;
    }
    setReassessError('');
    try {
      await addReassessment(patient.id, {
        outcome: reassessOutcome,
        notes: reassessNotes.trim(),
      });
      setReassessNotes('');
      setShowReassessForm(false);
    } catch (err) {
      setReassessError(err.message || 'Unable to log reassessment.');
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '12px' }}>
        <Link to="/queue" className="btn btn-outline btn-sm">
          <ArrowLeft size={15} />
          Back to Patient Queue
        </Link>
      </div>

      {/* Patient Summary Header */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                  {patient.id}
                </span>
                <span style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                  {patient.displayName}
                </span>
                <PriorityBadge priority={patient.clinicalPriority} />
                <AIWarningBadge category={patient.aiWarningCategory} compact />
                <span className="badge badge--neutral">{patient.reviewStatus || 'Awaiting Staff Assessment'}</span>
              </div>

              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--color-primary)', marginTop: '6px' }}>
                {patient.chiefComplaint || 'Main complaint not documented'}
              </div>

              <div className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
                {patient.age !== null && patient.age !== undefined ? `${patient.age} years` : 'Age not recorded'} ·{' '}
                {patient.sex || 'Sex not specified'} · Arrived {formatDateTimeShort(patient.arrivalTime)} ({formatRelativeMinutes(patient.arrivalTime)})
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={openEditRecordModal}>
                <Edit3 size={14} />
                Edit Record
              </button>
              {canPrioritise && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPriorityModalOpen(true)}>
                  <ShieldCheck size={14} />
                  Assign Priority
                </button>
              )}
              {canArchivePatient(currentUser?.role) && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ color: '#B91C1C', borderColor: '#FECACA' }}
                  onClick={() => setArchiveOpen(true)}
                >
                  <Archive size={14} />
                  Archive
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Responsive Two-Column Layout */}
      <div className="patient-details-grid">
        {/* LEFT SECTION: PATIENT INFORMATION */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">Patient Information &amp; History</h3>
            </div>
            <div className="card-body" style={{ display: 'grid', gap: '14px', fontSize: '0.92rem' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                  Chief Complaint &amp; Timeline
                </div>
                <div style={{ marginTop: '4px', fontWeight: 600 }}>
                  {patient.chiefComplaint || 'Not recorded'}
                </div>
                <div style={{ marginTop: '2px', fontSize: '0.86rem', color: 'var(--color-text-secondary)' }}>
                  Onset / duration: {patient.onsetDuration || 'Not confirmed'}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                  Symptoms
                </div>
                <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {patient.symptoms && patient.symptoms.length > 0 ? (
                    patient.symptoms.map((sym) => (
                      <span key={sym} className="badge badge--neutral">
                        {sym}
                      </span>
                    ))
                  ) : (
                    <span className="badge badge--warning">Symptoms not documented</span>
                  )}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                  Medical History
                </div>
                <div style={{ marginTop: '4px' }}>
                  {patient.medicalHistory || <em style={{ color: '#B45309' }}>Not recorded</em>}
                </div>
              </div>

              <div className="grid-2" style={{ gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Allergies
                  </div>
                  <div style={{ marginTop: '4px' }}>
                    {patient.allergyStatus === 'not_assessed' ? (
                      <span className="badge badge--warning">Allergy status unknown</span>
                    ) : patient.allergyStatus === 'none_reported' ? (
                      <span className="badge badge--success">No known allergies</span>
                    ) : (
                      <span>{patient.allergies.join(', ')}</span>
                    )}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Current Medications
                  </div>
                  <div style={{ marginTop: '4px' }}>
                    {patient.medicationStatus === 'not_assessed' ? (
                      <span className="badge badge--warning">Medications unknown</span>
                    ) : patient.medications.length > 0 ? (
                      <span>{patient.medications.join(', ')}</span>
                    ) : (
                      <span>None reported</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Vital Signs & History */}
          <VitalSignsCard latestVitals={latestVitals} title="Latest Clinical Observations" />

          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <Activity size={17} color="#2563EB" />
                  Vital-Sign History ({patient.vitalsHistory.length})
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowVitalsForm((prev) => !prev)}
              >
                <PlusCircle size={15} />
                {showVitalsForm ? 'Hide Form' : 'Record Vitals'}
                {showVitalsForm ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>

            {showVitalsForm && (
              <form
                className="card-body"
                onSubmit={handleVitalSubmit}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  borderBottom: '1px solid var(--color-border)',
                  background: 'var(--color-surface-muted)',
                }}
              >
                {vitalError && (
                  <div className="alert alert--danger" role="alert">
                    <AlertTriangle size={16} />
                    <span>{vitalError}</span>
                  </div>
                )}

                <div className="form-grid-3">
                  <div className="form-field">
                    <label className="form-label" htmlFor="v-hr">HR (bpm)</label>
                    <input
                      id="v-hr"
                      type="number"
                      className="form-input"
                      placeholder="Not recorded"
                      value={vitalForm.heartRate}
                      onChange={(e) => setVitalForm({ ...vitalForm, heartRate: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="v-sbp">Systolic BP</label>
                    <input
                      id="v-sbp"
                      type="number"
                      className="form-input"
                      placeholder="Not recorded"
                      value={vitalForm.systolicBp}
                      onChange={(e) => setVitalForm({ ...vitalForm, systolicBp: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="v-dbp">Diastolic BP</label>
                    <input
                      id="v-dbp"
                      type="number"
                      className="form-input"
                      placeholder="Not recorded"
                      value={vitalForm.diastolicBp}
                      onChange={(e) => setVitalForm({ ...vitalForm, diastolicBp: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="v-rr">Resp. Rate (/m)</label>
                    <input
                      id="v-rr"
                      type="number"
                      className="form-input"
                      placeholder="Not recorded"
                      value={vitalForm.respiratoryRate}
                      onChange={(e) => setVitalForm({ ...vitalForm, respiratoryRate: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="v-spo2">SpO2 (%)</label>
                    <input
                      id="v-spo2"
                      type="number"
                      className="form-input"
                      placeholder="Not recorded"
                      value={vitalForm.spo2}
                      onChange={(e) => setVitalForm({ ...vitalForm, spo2: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="v-temp">Temp (°C)</label>
                    <input
                      id="v-temp"
                      type="number"
                      step="0.1"
                      className="form-input"
                      placeholder="Not recorded"
                      value={vitalForm.temperature}
                      onChange={(e) => setVitalForm({ ...vitalForm, temperature: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-secondary">
                    Save Vital Reading
                  </button>
                </div>
              </form>
            )}

            {patient.vitalsHistory.length === 0 ? (
              <div className="card-body">
                <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>
                  No vital sign measurements recorded yet.
                </p>
              </div>
            ) : (
              <div className="table-container">
                <table className="data-table data-table--compact">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>HR</th>
                      <th>BP</th>
                      <th>SpO2</th>
                      <th>Temp</th>
                      <th>Staff</th>
                    </tr>
                  </thead>
                  <tbody>
                    {patient.vitalsHistory.map((v) => (
                      <tr key={v.id}>
                        <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                          {formatDateTimeShort(v.recordedAt)}
                        </td>
                        <td className="tabular-nums">{v.heartRate ?? '—'}</td>
                        <td className="tabular-nums">
                          {v.systolicBp != null && v.diastolicBp != null
                            ? `${v.systolicBp}/${v.diastolicBp}`
                            : '—'}
                        </td>
                        <td className="tabular-nums">{v.spo2 != null ? `${v.spo2}%` : '—'}</td>
                        <td className="tabular-nums">{v.temperature != null ? `${v.temperature}°C` : '—'}</td>
                        <td>{v.recordedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT SECTION: AI AND STAFF REVIEW */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Staff-Controlled Clinical Prioritisation Card */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <ShieldCheck size={18} color="#2563EB" />
                  Staff-Assigned Clinical Priority
                </h3>
                <p className="card-subtitle">Controlled exclusively by authorised clinical staff</p>
              </div>
              {canPrioritise && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setPriorityModalOpen(true)}
                >
                  {patient.clinicalPriority && patient.clinicalPriority !== 'Unassigned'
                    ? 'Update Priority'
                    : 'Assign Priority'}
                </button>
              )}
            </div>
            <div className="card-body" style={{ display: 'grid', gap: '10px', fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Clinical priority:</span>
                <PriorityBadge priority={patient.clinicalPriority} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Review status:</span>
                <span className="badge badge--neutral">{patient.reviewStatus || 'Awaiting Staff Assessment'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Assigned staff:</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                  <UserCheck size={15} color="#2563EB" />
                  {patient.assignedStaff || 'Unassigned'}
                </span>
              </div>
              {patient.priorityAssignedByName && (
                <div style={{ paddingTop: '8px', borderTop: '1px solid var(--color-border)', fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
                  Assigned by <strong>{patient.priorityAssignedByName}</strong>
                  {patient.priorityAssignedAt ? ` (${formatDateTimeShort(patient.priorityAssignedAt)})` : ''}
                  {patient.priorityReason ? ` — Reason: ${patient.priorityReason}` : ''}
                </div>
              )}
            </div>
          </section>

          {/* Automatic Gemini AI Analysis Panel (NO manual Analyse button) */}
          <AISummaryPanel
            patient={patient}
            currentUser={currentUser}
            onEdit={editAISummary}
            onTranslate={translateAISummary}
            onApprove={approveAISummary}
            onRetry={retryPatientAIAnalysis}
            onEditMissingInfo={openEditRecordModal}
          />

          {/* Reassessment History */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <Clock size={17} color="#2563EB" />
                  Reassessment History ({patient.reassessments.length})
                </h3>
                <p className="card-subtitle">{reassessStatus.label}</p>
              </div>
              {canReassess && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowReassessForm((prev) => !prev)}
                >
                  {showReassessForm ? 'Hide Form' : 'Log Reassessment'}
                </button>
              )}
            </div>

            {showReassessForm && canReassess && (
              <form
                className="card-body"
                onSubmit={handleReassessSubmit}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  borderBottom: '1px solid var(--color-border)',
                  background: 'var(--color-surface-muted)',
                }}
              >
                <div className="form-field">
                  <label className="form-label" htmlFor="ra-outcome">Outcome</label>
                  <select
                    id="ra-outcome"
                    className="form-select"
                    value={reassessOutcome}
                    onChange={(e) => setReassessOutcome(e.target.value)}
                  >
                    <option value="Condition stable — continue monitoring">Condition stable — continue monitoring</option>
                    <option value="Improved — update plan">Improved — update plan</option>
                    <option value="Escalated attention required">Escalated attention required</option>
                    <option value="Awaiting diagnostic / physician review">Awaiting diagnostic / physician review</option>
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ra-notes">
                    Reassessment notes <span className="form-required">*</span>
                  </label>
                  <textarea
                    id="ra-notes"
                    className={`form-textarea ${reassessError ? 'form-textarea--error' : ''}`}
                    placeholder="Document bedside check outcome and next step..."
                    value={reassessNotes}
                    onChange={(e) => {
                      setReassessNotes(e.target.value);
                      if (reassessError) setReassessError('');
                    }}
                  />
                  {reassessError && <span className="form-error">{reassessError}</span>}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-secondary">
                    <CheckCircle2 size={15} />
                    Confirm Reassessment
                  </button>
                </div>
              </form>
            )}

            <div className="card-body">
              {patient.reassessments.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: '0.88rem' }}>
                  No reassessment checks logged yet.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {patient.reassessments.map((r) => (
                    <div
                      key={r.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-surface-muted)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.88rem', color: 'var(--color-primary)' }}>{r.outcome}</strong>
                        <span className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                          {formatDateTimeShort(r.timestamp)}
                        </span>
                      </div>
                      <p style={{ margin: '4px 0', fontSize: '0.86rem' }}>{r.notes}</p>
                      <div style={{ fontSize: '0.76rem', color: 'var(--color-text-secondary)' }}>
                        Recorded by {r.staffName}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Audit History (Administrator Only) */}
          {canViewAuditLogs(currentUser?.role) && (
            <section className="card" style={{ overflow: 'hidden' }}>
              <div className="card-header">
                <h3 className="card-title">
                  <History size={17} color="#2563EB" />
                  Audit History ({patientAudits.length})
                </h3>
              </div>
              <AuditTable logs={patientAudits} compact />
            </section>
          )}
        </div>
      </div>

      {/* Staff-Controlled Clinical Priority Assignment Modal */}
      <CategoryEditModal
        patient={patient}
        staffList={staffList}
        isOpen={priorityModalOpen}
        onClose={() => setPriorityModalOpen(false)}
        onSave={assignClinicalPriority}
      />

      {/* Edit Patient Record Modal (automatically triggers Gemini reanalysis on relevant changes) */}
      <Modal
        isOpen={editRecordOpen}
        onClose={() => setEditRecordOpen(false)}
        title={`Update Patient Information — ${patient.id}`}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setEditRecordOpen(false)} disabled={savingRecord}>
              Cancel
            </button>
            <button type="submit" form="edit-patient-form" className="btn btn-secondary" disabled={savingRecord}>
              {savingRecord ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id="edit-patient-form" onSubmit={handleSaveRecordEdit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {editError && (
            <div className="alert alert--danger" role="alert">
              <AlertTriangle size={16} />
              <span>{editError}</span>
            </div>
          )}

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="ep-name">
                Patient name <span className="form-required">*</span>
              </label>
              <input
                id="ep-name"
                type="text"
                className="form-input"
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="ep-age">Age</label>
              <input
                id="ep-age"
                type="number"
                min={0}
                max={125}
                className="form-input"
                value={editForm.age}
                onChange={(e) => setEditForm({ ...editForm, age: e.target.value })}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="ep-sex">Sex</label>
              <select
                id="ep-sex"
                className="form-select"
                value={editForm.sex}
                onChange={(e) => setEditForm({ ...editForm, sex: e.target.value })}
              >
                <option value="">Not specified</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="ep-onset">Onset &amp; duration</label>
              <input
                id="ep-onset"
                type="text"
                className="form-input"
                value={editForm.onset_duration}
                onChange={(e) => setEditForm({ ...editForm, onset_duration: e.target.value })}
              />
            </div>

            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="ep-complaint">
                Main complaint <span className="form-required">*</span>
              </label>
              <input
                id="ep-complaint"
                type="text"
                className="form-input"
                value={editForm.chief_complaint}
                onChange={(e) => setEditForm({ ...editForm, chief_complaint: e.target.value })}
                required
              />
            </div>

            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="ep-symptoms">Symptoms</label>
              <input
                id="ep-symptoms"
                type="text"
                className="form-input"
                placeholder="Comma-separated symptoms"
                value={editForm.symptoms}
                onChange={(e) => setEditForm({ ...editForm, symptoms: e.target.value })}
              />
            </div>

            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="ep-history">Medical history</label>
              <textarea
                id="ep-history"
                className="form-textarea"
                value={editForm.medical_history}
                onChange={(e) => setEditForm({ ...editForm, medical_history: e.target.value })}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="ep-allergy-status">Allergy status</label>
              <select
                id="ep-allergy-status"
                className="form-select"
                value={editForm.allergy_status}
                onChange={(e) => setEditForm({ ...editForm, allergy_status: e.target.value })}
              >
                <option value="not_assessed">Unknown / Not assessed</option>
                <option value="none_reported">No known allergies</option>
                <option value="recorded">Allergies recorded</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="ep-allergies">Allergies</label>
              <input
                id="ep-allergies"
                type="text"
                className="form-input"
                disabled={editForm.allergy_status === 'none_reported'}
                value={editForm.allergies}
                onChange={(e) => setEditForm({ ...editForm, allergies: e.target.value })}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="ep-med-status">Medication status</label>
              <select
                id="ep-med-status"
                className="form-select"
                value={editForm.medication_status}
                onChange={(e) => setEditForm({ ...editForm, medication_status: e.target.value })}
              >
                <option value="not_assessed">Unknown / Not assessed</option>
                <option value="none_reported">No regular medications</option>
                <option value="recorded">Medications recorded</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="ep-meds">Current medications</label>
              <input
                id="ep-meds"
                type="text"
                className="form-input"
                disabled={editForm.medication_status === 'none_reported'}
                value={editForm.current_medications}
                onChange={(e) => setEditForm({ ...editForm, current_medications: e.target.value })}
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Controlled Archival Modal */}
      <Modal
        isOpen={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        title={`Archive Patient Record — ${patient.id}`}
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setArchiveOpen(false)} disabled={archiving}>
              Cancel
            </button>
            <button type="submit" form="archive-patient-form" className="btn btn-danger" disabled={archiving}>
              {archiving ? 'Archiving...' : 'Confirm Archival'}
            </button>
          </>
        }
      >
        <form id="archive-patient-form" onSubmit={handleConfirmArchive} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="alert alert--warning">
            <AlertTriangle size={17} style={{ flexShrink: 0 }} />
            <span>Records are safely archived and preserved for audit traceability rather than deleted.</span>
          </div>
          {archiveError && (
            <div className="alert alert--danger" role="alert">
              <span>{archiveError}</span>
            </div>
          )}
          <div className="form-field">
            <label className="form-label" htmlFor="archive-reason">
              Reason for archival <span className="form-required">*</span>
            </label>
            <textarea
              id="archive-reason"
              className="form-textarea"
              placeholder="e.g. Discharged following clinical assessment"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              required
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
