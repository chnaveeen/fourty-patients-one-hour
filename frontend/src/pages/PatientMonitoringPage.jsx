import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, Clock, PlusCircle } from 'lucide-react';
import Modal from '../components/Modal';
import PriorityBadge from '../components/PriorityBadge';
import { useApp } from '../hooks/useApp';
import {
  formatRelativeMinutes,
  formatVitalCompact,
  getMissingVitalsList,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';

export default function PatientMonitoringPage() {
  const { patients, preferences, addVitalSigns } = useApp();
  const [quickVitalPatient, setQuickVitalPatient] = useState(null);
  const [quickForm, setQuickForm] = useState({
    heartRate: '',
    systolicBp: '',
    diastolicBp: '',
    respiratoryRate: '',
    spo2: '',
    temperature: '',
    painScore: '',
    consciousness: 'Alert',
    notes: '',
  });

  const monitoredList = useMemo(() => {
    const nowMs = Date.now();
    return patients
      .map((p) => {
        const latest = p.vitalsHistory[0] || null;
        const missingVitals = getMissingVitalsList(latest);
        const reassess = getReassessmentStatus(p, nowMs, preferences.reassessIntervals);
        return { patient: p, latest, missingVitals, reassess };
      })
      .sort((a, b) => a.reassess.dueInMin - b.reassess.dueInMin);
  }, [patients, preferences.reassessIntervals]);

  const handleQuickVitalSubmit = async (e) => {
    e.preventDefault();
    if (!quickVitalPatient) return;
    try {
      await addVitalSigns(quickVitalPatient.id, quickForm);
      setQuickVitalPatient(null);
      setQuickForm({
        heartRate: '',
        systolicBp: '',
        diastolicBp: '',
        respiratoryRate: '',
        spo2: '',
        temperature: '',
        painScore: '',
        consciousness: 'Alert',
        notes: '',
      });
    } catch {
      // Error toast displayed by AppContext
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Patient Monitoring &amp; Reassessment Surveillance</h2>
          <p className="page-description">
            Track reassessment countdowns and incomplete baseline vital sets across all active patients.
          </p>
        </div>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="card-header">
          <h3 className="card-title">
            <Activity size={18} color="#2563EB" />
            Active Monitoring Board
          </h3>
          <span className="badge badge--neutral tabular-nums">
            Sorted by earliest reassessment due
          </span>
        </div>

        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Patient</th>
                <th>Review category</th>
                <th>Reassessment status</th>
                <th>Latest recorded vitals</th>
                <th>Missing reading warnings</th>
                <th style={{ textAlign: 'right' }}>Quick action</th>
              </tr>
            </thead>
            <tbody>
              {monitoredList.map(({ patient, latest, missingVitals, reassess }) => (
                <tr key={patient.id}>
                  <td>
                    <Link
                      to={`/patients/${patient.id}`}
                      className="tabular-nums"
                      style={{ fontWeight: 700, color: 'var(--color-primary)' }}
                    >
                      {patient.id}
                    </Link>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                      {patient.chiefComplaint || 'Chief complaint missing'}
                    </div>
                  </td>

                  <td>
                    <PriorityBadge category={patient.reviewCategory} />
                  </td>

                  <td className="tabular-nums">
                    <span
                      className={`badge ${
                        reassess.status === 'overdue'
                          ? 'badge--danger'
                          : reassess.status === 'due_soon'
                            ? 'badge--warning'
                            : 'badge--success'
                      }`}
                    >
                      <Clock size={12} />
                      {reassess.label}
                    </span>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '3px' }}>
                      Last check: {patient.lastReassessmentAt ? formatRelativeMinutes(patient.lastReassessmentAt) : 'Never'}
                    </div>
                  </td>

                  <td className="tabular-nums" style={{ fontSize: '0.825rem' }}>
                    {latest ? (
                      <>
                        <div>{formatVitalCompact(latest)}</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--color-text-secondary)' }}>
                          {formatRelativeMinutes(latest.recordedAt)} by {latest.recordedBy}
                        </div>
                      </>
                    ) : (
                      <span className="badge badge--danger">No vitals recorded</span>
                    )}
                  </td>

                  <td>
                    {missingVitals.length > 0 ? (
                      <span className="badge badge--warning" title={missingVitals.join(', ')}>
                        <AlertTriangle size={12} />
                        Missing: {missingVitals.slice(0, 2).join(', ')}
                        {missingVitals.length > 2 ? ` +${missingVitals.length - 2}` : ''}
                      </span>
                    ) : (
                      <span className="badge badge--success">All 6 core vitals present</span>
                    )}
                  </td>

                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setQuickVitalPatient(patient)}
                      >
                        <PlusCircle size={14} />
                        Record Vitals
                      </button>
                      <Link to={`/patients/${patient.id}`} className="btn btn-outline btn-sm">
                        Chart
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={Boolean(quickVitalPatient)}
        onClose={() => setQuickVitalPatient(null)}
        title={`Record Vital Signs — ${quickVitalPatient?.id || ''}`}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setQuickVitalPatient(null)}>
              Cancel
            </button>
            <button type="submit" form="quick-vitals-form" className="btn btn-primary">
              Save Vital Reading
            </button>
          </>
        }
      >
        <form id="quick-vitals-form" onSubmit={handleQuickVitalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="alert alert--warning" style={{ padding: '10px 14px' }}>
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>Leave unmeasured fields blank. Blank parameters remain flagged as Not recorded.</span>
          </div>

          <div className="form-grid-3">
            <div className="form-field">
              <label className="form-label" htmlFor="qm-hr">HR (bpm)</label>
              <input
                id="qm-hr"
                type="number"
                className="form-input"
                value={quickForm.heartRate}
                onChange={(e) => setQuickForm({ ...quickForm, heartRate: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="qm-sbp">Systolic BP</label>
              <input
                id="qm-sbp"
                type="number"
                className="form-input"
                value={quickForm.systolicBp}
                onChange={(e) => setQuickForm({ ...quickForm, systolicBp: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="qm-dbp">Diastolic BP</label>
              <input
                id="qm-dbp"
                type="number"
                className="form-input"
                value={quickForm.diastolicBp}
                onChange={(e) => setQuickForm({ ...quickForm, diastolicBp: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="qm-rr">Resp. Rate (/m)</label>
              <input
                id="qm-rr"
                type="number"
                className="form-input"
                value={quickForm.respiratoryRate}
                onChange={(e) => setQuickForm({ ...quickForm, respiratoryRate: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="qm-spo2">SpO2 (%)</label>
              <input
                id="qm-spo2"
                type="number"
                className="form-input"
                value={quickForm.spo2}
                onChange={(e) => setQuickForm({ ...quickForm, spo2: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="qm-temp">Temp (°C)</label>
              <input
                id="qm-temp"
                type="number"
                step="0.1"
                className="form-input"
                value={quickForm.temperature}
                onChange={(e) => setQuickForm({ ...quickForm, temperature: e.target.value })}
              />
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="qm-notes">Observation note</label>
            <input
              id="qm-notes"
              type="text"
              className="form-input"
              placeholder="Optional note..."
              value={quickForm.notes}
              onChange={(e) => setQuickForm({ ...quickForm, notes: e.target.value })}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
