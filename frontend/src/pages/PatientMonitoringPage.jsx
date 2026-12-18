import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, Eye, PlusCircle } from 'lucide-react';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import PriorityBadge from '../components/PriorityBadge';
import SearchBar from '../components/SearchBar';
import { useApp } from '../hooks/useApp';
import {
  formatDateTimeShort,
  formatVitalCompact,
  getMissingPatientFields,
} from '../utils/clinicalHelpers';

export default function PatientMonitoringPage() {
  const { patients, addVitalSigns } = useApp();
  const [search, setSearch] = useState('');
  const [quickVitalPatient, setQuickVitalPatient] = useState(null);
  const [quickForm, setQuickForm] = useState({
    heartRate: '',
    systolicBp: '',
    diastolicBp: '',
    respiratoryRate: '',
    spo2: '',
    temperature: '',
    consciousness: 'Alert',
    notes: '',
  });

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients
      .filter((p) => {
        if (!q) return true;
        return (
          p.id.toLowerCase().includes(q) ||
          (p.displayName || '').toLowerCase().includes(q) ||
          (p.chiefComplaint || '').toLowerCase().includes(q)
        );
      })
      .map((p) => ({
        patient: p,
        latest: p.vitalsHistory[0] || null,
        missing: getMissingPatientFields(p),
      }));
  }, [patients, search]);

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
        consciousness: 'Alert',
        notes: '',
      });
    } catch {
      // Displayed via AppContext toast
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Patient Records</h2>
          <p className="page-description">
            Search active clinical records, review vital-sign completeness, and record bedside observations.
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search patient records by ID, name, or complaint..."
            ariaLabel="Search patient records"
          />
        </div>
      </div>

      {filteredRecords.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Activity}
            title="No patient records found"
            description="Adjust your search query or register a new patient."
          />
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="card queue-table-desktop" style={{ overflow: 'hidden' }}>
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Patient ID</th>
                    <th>Patient name</th>
                    <th>Priority</th>
                    <th>Latest observations</th>
                    <th>Missing fields</th>
                    <th>Recorded</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map(({ patient, latest, missing }) => (
                    <tr key={patient.id}>
                      <td>
                        <Link
                          to={`/patients/${patient.id}`}
                          className="tabular-nums"
                          style={{ fontWeight: 700, color: 'var(--color-primary)' }}
                        >
                          {patient.id}
                        </Link>
                      </td>
                      <td style={{ fontWeight: 600 }}>{patient.displayName}</td>
                      <td>
                        <PriorityBadge priority={patient.clinicalPriority} />
                      </td>
                      <td className="tabular-nums" style={{ fontSize: '0.84rem' }}>
                        {latest ? formatVitalCompact(latest) : 'No vitals recorded'}
                      </td>
                      <td>
                        {missing.length > 0 ? (
                          <span className="badge badge--warning">
                            <AlertTriangle size={12} />
                            {missing.length} missing
                          </span>
                        ) : (
                          <span className="badge badge--success">Complete</span>
                        )}
                      </td>
                      <td className="tabular-nums" style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                        {formatDateTimeShort(patient.arrivalTime)}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setQuickVitalPatient(patient)}
                          >
                            <PlusCircle size={14} />
                            Record Vitals
                          </button>
                          <Link to={`/patients/${patient.id}`} className="btn btn-secondary btn-sm">
                            <Eye size={14} />
                            Open
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="queue-cards-mobile">
            {filteredRecords.map(({ patient, latest, missing }) => (
              <article key={patient.id} className="card" style={{ padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--color-primary)' }}>
                      {patient.id} · {patient.displayName}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                      {patient.chiefComplaint}
                    </div>
                  </div>
                  <PriorityBadge priority={patient.clinicalPriority} />
                </div>

                <div style={{ fontSize: '0.84rem', marginBottom: '12px', display: 'grid', gap: '4px' }}>
                  <div>
                    <strong>Observations:</strong> {latest ? formatVitalCompact(latest) : 'None recorded'}
                  </div>
                  <div>
                    <strong>Completeness:</strong>{' '}
                    {missing.length > 0 ? `${missing.length} missing field(s)` : 'Core intake complete'}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ flex: 1 }}
                    onClick={() => setQuickVitalPatient(patient)}
                  >
                    <PlusCircle size={15} />
                    Record Vitals
                  </button>
                  <Link to={`/patients/${patient.id}`} className="btn btn-secondary" style={{ flex: 1 }}>
                    <Eye size={15} />
                    View Record
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <Modal
        isOpen={Boolean(quickVitalPatient)}
        onClose={() => setQuickVitalPatient(null)}
        title={`Record Observations — ${quickVitalPatient?.id || ''}`}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setQuickVitalPatient(null)}>
              Cancel
            </button>
            <button type="submit" form="quick-vitals-form" className="btn btn-secondary">
              Save Vital Reading
            </button>
          </>
        }
      >
        <form id="quick-vitals-form" onSubmit={handleQuickVitalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="alert alert--warning">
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
              placeholder="Optional observation note..."
              value={quickForm.notes}
              onChange={(e) => setQuickForm({ ...quickForm, notes: e.target.value })}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
