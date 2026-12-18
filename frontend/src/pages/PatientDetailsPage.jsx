import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  FileText,
  History,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import AISummaryPanel from '../components/AISummaryPanel';
import AuditTable from '../components/AuditTable';
import CategoryEditModal from '../components/CategoryEditModal';
import EmptyState from '../components/EmptyState';
import PriorityBadge from '../components/PriorityBadge';
import VitalSignsCard from '../components/VitalSignsCard';
import VitalTrendsChart from '../components/VitalTrendsChart';
import { useApp } from '../hooks/useApp';
import {
  REVIEW_CATEGORIES,
  formatDateTimeShort,
  formatRelativeMinutes,
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';

const TABS = [
  { id: 'overview', label: 'Overview', icon: ClipboardList },
  { id: 'vitals', label: 'Vital signs', icon: Activity },
  { id: 'history', label: 'Medical history', icon: FileText },
  { id: 'ai', label: 'AI summary', icon: Sparkles },
  { id: 'reassessment', label: 'Reassessment', icon: Clock },
  { id: 'audit', label: 'Audit history', icon: History },
];

const EMPTY_VITAL_FORM = {
  heartRate: '',
  systolicBp: '',
  diastolicBp: '',
  respiratoryRate: '',
  spo2: '',
  temperature: '',
  painScore: '',
  consciousness: 'Alert',
  notes: '',
};

export default function PatientDetailsPage() {
  const { id } = useParams();
  const {
    patients,
    staffList,
    auditLogs,
    preferences,
    updateReviewCategory,
    assignPatientStaff,
    addVitalSigns,
    addReassessment,
    generateDemoAISummary,
    confirmAISummaryReview,
    addToast,
  } = useApp();

  const patient = patients.find((p) => p.id === id);

  const [activeTab, setActiveTab] = useState('overview');
  const [editCategoryOpen, setEditCategoryOpen] = useState(false);

  // Vital Signs Entry Form State
  const [vitalForm, setVitalForm] = useState(EMPTY_VITAL_FORM);
  const [vitalError, setVitalError] = useState('');

  // Reassessment Entry Form State
  const [reassessOutcome, setReassessOutcome] = useState('Condition stable — maintain category');
  const [reassessCategory, setReassessCategory] = useState('');
  const [reassessNotes, setReassessNotes] = useState('');
  const [reassessError, setReassessError] = useState('');

  const patientAudits = useMemo(
    () => auditLogs.filter((l) => l.patientId === id),
    [auditLogs, id]
  );

  if (!patient) {
    return (
      <div className="card">
        <EmptyState
          title={`Patient ${id} not found`}
          description="This identifier is not present in the active demonstration dataset."
          actionLabel="Return to Patient Queue"
          onAction={() => window.history.back()}
        />
      </div>
    );
  }

  const missingFields = getMissingPatientFields(patient);
  const latestVitals = patient.vitalsHistory?.[0] || null;
  const reassessStatus = getReassessmentStatus(
    patient,
    Date.now(),
    preferences.reassessIntervals
  );

  const handleVitalSubmit = (e) => {
    e.preventDefault();
    const hasValue = [
      vitalForm.heartRate,
      vitalForm.systolicBp,
      vitalForm.diastolicBp,
      vitalForm.respiratoryRate,
      vitalForm.spo2,
      vitalForm.temperature,
      vitalForm.painScore,
    ].some((v) => v !== '');

    if (!hasValue) {
      setVitalError('Enter at least one measured vital parameter before saving.');
      return;
    }

    setVitalError('');
    addVitalSigns(patient.id, vitalForm);
    setVitalForm(EMPTY_VITAL_FORM);
  };

  const handleReassessSubmit = (e) => {
    e.preventDefault();
    if (!reassessNotes.trim()) {
      setReassessError('Please record brief reassessment observation notes.');
      return;
    }
    setReassessError('');
    addReassessment(patient.id, {
      outcome: reassessOutcome,
      notes: reassessNotes.trim(),
      newCategory: reassessCategory || patient.reviewCategory,
    });
    setReassessNotes('');
    setReassessCategory('');
  };

  return (
    <div>
      <div style={{ marginBottom: '14px' }}>
        <Link
          to="/queue"
          className="btn btn-ghost btn-sm"
          style={{ paddingLeft: '4px', color: 'var(--color-text-secondary)' }}
        >
          <ArrowLeft size={16} />
          Back to Patient Queue
        </Link>
      </div>

      {/* Patient Summary Header Card */}
      <section className="card" style={{ marginBottom: '20px' }}>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h2 className="page-title tabular-nums" style={{ margin: 0 }}>
                  {patient.id}
                </h2>
                <PriorityBadge category={patient.reviewCategory} />
                <span
                  className={`badge tabular-nums ${
                    reassessStatus.status === 'overdue'
                      ? 'badge--danger'
                      : reassessStatus.status === 'due_soon'
                        ? 'badge--warning'
                        : 'badge--neutral'
                  }`}
                >
                  <Clock size={13} />
                  {reassessStatus.label}
                </span>
                {missingFields.length > 0 && (
                  <span className="badge badge--warning">
                    <AlertTriangle size={13} />
                    {missingFields.length} missing field{missingFields.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>

              <p style={{ margin: '8px 0 4px', fontSize: '1.05rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                {patient.chiefComplaint || 'Chief complaint not recorded'}
              </p>

              <div className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
                {patient.age !== null && patient.age !== undefined ? `${patient.age} years` : 'Age missing'}
                {' · '}
                {patient.sex || 'Sex not recorded'}
                {' · '}
                {patient.arrivalMode} arrival at {formatDateTimeShort(patient.arrivalTime)} ({formatRelativeMinutes(patient.arrivalTime)})
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div className="form-field" style={{ minWidth: '200px' }}>
                <label className="sr-only" htmlFor="detail-staff-assign">
                  Assigned staff member
                </label>
                <select
                  id="detail-staff-assign"
                  className="form-select"
                  style={{ padding: '7px 10px', fontSize: '0.84rem' }}
                  value={patient.assignedStaff}
                  onChange={(e) => assignPatientStaff(patient.id, e.target.value)}
                >
                  <option value="">Unassigned staff</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setEditCategoryOpen(true)}
              >
                <Edit3 size={14} />
                Edit Category
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setActiveTab('vitals')}
              >
                <PlusCircle size={14} />
                Record Vitals
              </button>
            </div>
          </div>

          {missingFields.length > 0 && (
            <div className="alert alert--warning" style={{ padding: '10px 14px' }}>
              <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Incomplete Patient Record:</strong> {missingFields.join(' · ')}. Missing information is flagged explicitly and never treated as normal.
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Tabs Navigation */}
      <div className="tabs-bar" role="tablist" aria-label="Patient chart sections">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`tab-btn ${isActive ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.id === 'audit' && patientAudits.length > 0 && (
                <span className="badge badge--neutral tabular-nums" style={{ padding: '1px 7px', fontSize: '0.72rem' }}>
                  {patientAudits.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && (
        <div className="grid-2">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Intake &amp; Clinical Context</h3>
              </div>
              <div className="card-body" style={{ display: 'grid', gap: '14px', fontSize: '0.9rem' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Chief Complaint
                  </div>
                  <div style={{ marginTop: '3px', fontWeight: 600 }}>
                    {patient.chiefComplaint || 'Not recorded'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Onset &amp; Context
                  </div>
                  <div style={{ marginTop: '3px' }}>
                    {patient.onsetNotes || 'Not recorded'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Reported Symptoms
                  </div>
                  <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {patient.symptoms && patient.symptoms.length > 0 ? (
                      patient.symptoms.map((sym) => (
                        <span key={sym} className="badge badge--neutral">
                          {sym}
                        </span>
                      ))
                    ) : (
                      <span className="badge badge--warning">No symptoms documented</span>
                    )}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Additional Observations
                  </div>
                  <div style={{ marginTop: '3px' }}>
                    {patient.additionalObservations || 'None documented'}
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Allergies &amp; Medications Snapshot</h3>
              </div>
              <div className="card-body" style={{ display: 'grid', gap: '14px', fontSize: '0.9rem' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Allergy Status
                  </div>
                  <div style={{ marginTop: '4px' }}>
                    {patient.allergyStatus === 'not_assessed' ? (
                      <span className="badge badge--warning">Not yet assessed</span>
                    ) : patient.allergyStatus === 'none_reported' ? (
                      <span className="badge badge--success">No known drug allergies reported</span>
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
                      <span className="badge badge--warning">Medication history not assessed</span>
                    ) : patient.medications.length > 0 ? (
                      <span>{patient.medications.join(', ')}</span>
                    ) : (
                      <span>No regular medications reported</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <VitalSignsCard latestVitals={latestVitals} />
        </div>
      )}

      {/* Tab 2: Vital Signs */}
      {activeTab === 'vitals' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="grid-2">
            {/* Latest Readings Panel */}
            <VitalSignsCard latestVitals={latestVitals} title="Latest Readings Panel" />

            {/* Vital Signs Entry Form */}
            <section className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">Record New Vital Signs</h3>
                  <p className="card-subtitle">
                    Partial observations allowed; blank fields remain marked as Not recorded.
                  </p>
                </div>
              </div>
              <form className="card-body" onSubmit={handleVitalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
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

                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label" htmlFor="v-pain">Pain Score (0–10)</label>
                    <input
                      id="v-pain"
                      type="number"
                      min="0"
                      max="10"
                      className="form-input"
                      placeholder="Not assessed"
                      value={vitalForm.painScore}
                      onChange={(e) => setVitalForm({ ...vitalForm, painScore: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="v-avpu">Consciousness (AVPU)</label>
                    <select
                      id="v-avpu"
                      className="form-select"
                      value={vitalForm.consciousness}
                      onChange={(e) => setVitalForm({ ...vitalForm, consciousness: e.target.value })}
                    >
                      <option value="Alert">Alert</option>
                      <option value="Voice">Voice</option>
                      <option value="Pain">Pain</option>
                      <option value="Unresponsive">Unresponsive</option>
                      <option value="Not assessed">Not assessed</option>
                    </select>
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="v-notes">Observation notes</label>
                  <input
                    id="v-notes"
                    type="text"
                    className="form-input"
                    placeholder="e.g., Repeat check on 2L O2 nasal prongs"
                    value={vitalForm.notes}
                    onChange={(e) => setVitalForm({ ...vitalForm, notes: e.target.value })}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary">
                    <PlusCircle size={16} />
                    Save Vital Reading
                  </button>
                </div>
              </form>
            </section>
          </div>

          {/* Trend Chart */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Vital Signs Trend Chart</h3>
                <p className="card-subtitle">
                  Gaps in lines indicate unrecorded parameters (never interpolated as normal)
                </p>
              </div>
              <span className="badge badge--neutral tabular-nums">
                {patient.vitalsHistory.length} reading{patient.vitalsHistory.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="card-body">
              <VitalTrendsChart vitalsHistory={patient.vitalsHistory} />
            </div>
          </section>

          {/* Historical Readings Table */}
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">Historical Readings Table</h3>
            </div>
            {patient.vitalsHistory.length === 0 ? (
              <div className="card-body">
                <p style={{ margin: 0, color: 'var(--color-text-secondary)' }}>
                  No historical vital sign readings recorded yet.
                </p>
              </div>
            ) : (
              <div className="table-container">
                <table className="data-table data-table--compact">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Recorded by</th>
                      <th>HR</th>
                      <th>BP</th>
                      <th>RR</th>
                      <th>SpO2</th>
                      <th>Temp</th>
                      <th>Pain</th>
                      <th>AVPU</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {patient.vitalsHistory.map((v) => (
                      <tr key={v.id}>
                        <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                          {formatDateTimeShort(v.recordedAt)}
                        </td>
                        <td>{v.recordedBy}</td>
                        <td className="tabular-nums">{v.heartRate ?? <em style={{ color: '#B45309' }}>Missing</em>}</td>
                        <td className="tabular-nums">
                          {v.systolicBp != null && v.diastolicBp != null
                            ? `${v.systolicBp}/${v.diastolicBp}`
                            : <em style={{ color: '#B45309' }}>Missing</em>}
                        </td>
                        <td className="tabular-nums">{v.respiratoryRate ?? <em style={{ color: '#B45309' }}>Missing</em>}</td>
                        <td className="tabular-nums">{v.spo2 != null ? `${v.spo2}%` : <em style={{ color: '#B45309' }}>Missing</em>}</td>
                        <td className="tabular-nums">{v.temperature != null ? `${v.temperature}°C` : <em style={{ color: '#B45309' }}>Missing</em>}</td>
                        <td className="tabular-nums">{v.painScore != null ? `${v.painScore}/10` : '—'}</td>
                        <td>{v.consciousness || 'Not assessed'}</td>
                        <td style={{ maxWidth: '220px' }}>{v.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: Medical History */}
      {activeTab === 'history' && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Structured Medical History</h3>
              <p className="card-subtitle">Past conditions, active medications, and allergy assessment</p>
            </div>
          </div>
          <div className="card-body form-grid">
            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: '0.875rem', color: 'var(--color-primary)' }}>
                Past Medical &amp; Surgical History
              </h4>
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--color-text-primary)' }}>
                {patient.medicalHistory || 'Not yet recorded during intake.'}
              </p>
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: '0.875rem', color: 'var(--color-primary)' }}>
                Presenting Symptoms
              </h4>
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--color-text-primary)' }}>
                {patient.symptoms?.length ? patient.symptoms.join(', ') : 'No symptoms listed.'}
              </p>
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: '0.875rem', color: 'var(--color-primary)' }}>
                Current Medications
              </h4>
              {patient.medicationStatus === 'not_assessed' ? (
                <span className="badge badge--warning">Medication history not assessed</span>
              ) : patient.medications?.length ? (
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.9rem' }}>
                  {patient.medications.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              ) : (
                <p style={{ margin: 0, fontSize: '0.9rem' }}>No regular medications reported.</p>
              )}
            </div>

            <div>
              <h4 style={{ margin: '0 0 6px', fontSize: '0.875rem', color: 'var(--color-primary)' }}>
                Allergies &amp; Sensitivities
              </h4>
              {patient.allergyStatus === 'not_assessed' ? (
                <span className="badge badge--warning">Allergy status not yet assessed</span>
              ) : patient.allergyStatus === 'none_reported' ? (
                <span className="badge badge--success">No known drug allergies reported</span>
              ) : (
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.9rem' }}>
                  {patient.allergies.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Tab 4: AI Summary */}
      {activeTab === 'ai' && (
        <AISummaryPanel
          patient={patient}
          onGenerate={generateDemoAISummary}
          onConfirmReview={confirmAISummaryReview}
        />
      )}

      {/* Tab 5: Reassessment */}
      {activeTab === 'reassessment' && (
        <div className="grid-2">
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Log Reassessment Check</h3>
                <p className="card-subtitle">
                  Target cadence for {patient.reviewCategory}: every {reassessStatus.intervalMin} minutes
                </p>
              </div>
              <span
                className={`badge tabular-nums ${
                  reassessStatus.status === 'overdue'
                    ? 'badge--danger'
                    : reassessStatus.status === 'due_soon'
                      ? 'badge--warning'
                      : 'badge--success'
                }`}
              >
                {reassessStatus.label}
              </span>
            </div>

            <form className="card-body" onSubmit={handleReassessSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-field">
                <label className="form-label" htmlFor="ra-outcome">Reassessment outcome</label>
                <select
                  id="ra-outcome"
                  className="form-select"
                  value={reassessOutcome}
                  onChange={(e) => setReassessOutcome(e.target.value)}
                >
                  <option value="Condition stable — maintain category">Condition stable — maintain category</option>
                  <option value="Improved — continue monitoring">Improved — continue monitoring</option>
                  <option value="Escalated attention required">Escalated attention required</option>
                  <option value="Awaiting diagnostic / physician review">Awaiting diagnostic / physician review</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="ra-cat">Update review category (optional)</label>
                <select
                  id="ra-cat"
                  className="form-select"
                  value={reassessCategory}
                  onChange={(e) => setReassessCategory(e.target.value)}
                >
                  <option value="">Keep current ({patient.reviewCategory})</option>
                  {Object.values(REVIEW_CATEGORIES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="ra-notes">
                  Reassessment observations <span className="form-required">*</span>
                </label>
                <textarea
                  id="ra-notes"
                  className={`form-textarea ${reassessError ? 'form-textarea--error' : ''}`}
                  placeholder="Document patient response, comfort level, and next review step..."
                  value={reassessNotes}
                  onChange={(e) => {
                    setReassessNotes(e.target.value);
                    if (reassessError) setReassessError('');
                  }}
                />
                {reassessError && <span className="form-error">{reassessError}</span>}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary">
                  <CheckCircle2 size={16} />
                  Confirm Reassessment
                </button>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="card-header">
              <h3 className="card-title">Reassessment History</h3>
            </div>
            <div className="card-body">
              {patient.reassessments.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>
                  No reassessment checks logged yet since arrival at {formatDateTimeShort(patient.arrivalTime)}.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {patient.reassessments.map((r) => (
                    <div
                      key={r.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-surface-muted)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.875rem', color: 'var(--color-primary)' }}>
                          {r.outcome}
                        </strong>
                        <span className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                          {formatDateTimeShort(r.timestamp)}
                        </span>
                      </div>
                      <p style={{ margin: '6px 0 4px', fontSize: '0.85rem' }}>{r.notes}</p>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                        Logged by {r.staffName}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Tab 6: Audit History */}
      {activeTab === 'audit' && (
        <section className="card" style={{ overflow: 'hidden' }}>
          <div className="card-header">
            <div>
              <h3 className="card-title">Patient Audit History</h3>
              <p className="card-subtitle">
                Chronological record of category changes, vital sign entries, and staff actions for {patient.id}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() =>
                addToast({
                  title: 'Audit log exported (Demo)',
                  message: `Prepared ${patientAudits.length} audit rows for ${patient.id}.`,
                  type: 'info',
                })
              }
            >
              Export CSV (Demo)
            </button>
          </div>
          <AuditTable logs={patientAudits} />
        </section>
      )}

      <CategoryEditModal
        patient={patient}
        isOpen={editCategoryOpen}
        onClose={() => setEditCategoryOpen(false)}
        onSave={updateReviewCategory}
      />
    </div>
  );
}
