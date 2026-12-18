import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, Clock, Edit3, Eye, UserCheck } from 'lucide-react';
import PriorityBadge from './PriorityBadge';
import {
  formatRelativeMinutes,
  formatTimeShort,
  formatVitalCompact,
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';

export default function PatientCard({
  patient,
  reassessIntervals,
  onEditCategory,
}) {
  const latestVitals = patient.vitalsHistory?.[0];
  const missingFields = getMissingPatientFields(patient);
  const reassess = getReassessmentStatus(patient, Date.now(), reassessIntervals);

  return (
    <article className="card" style={{ padding: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', marginBottom: '10px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Link
              to={`/patients/${patient.id}`}
              className="tabular-nums"
              style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-primary)' }}
            >
              {patient.id}
            </Link>
            <span style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
              {patient.age !== null && patient.age !== undefined ? `${patient.age} y/o` : 'Age missing'}
              {patient.sex ? ` · ${patient.sex}` : ''}
            </span>
          </div>
          <div className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
            Arrived {formatTimeShort(patient.arrivalTime)} ({formatRelativeMinutes(patient.arrivalTime)})
          </div>
        </div>
        <PriorityBadge category={patient.reviewCategory} />
      </div>

      <p style={{ margin: '0 0 12px', fontSize: '0.9375rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>
        {patient.chiefComplaint || 'Chief complaint not recorded'}
      </p>

      <div
        style={{
          display: 'grid',
          gap: '8px',
          padding: '10px 12px',
          background: 'var(--color-surface-muted)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--color-border)',
          fontSize: '0.8125rem',
          marginBottom: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Activity size={14} color="#0D9488" style={{ flexShrink: 0 }} />
          <span className="tabular-nums">{formatVitalCompact(latestVitals)}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <Clock size={14} color={reassess.status === 'overdue' ? '#DC2626' : '#64748B'} />
          <span
            className="tabular-nums"
            style={{
              fontWeight: reassess.status === 'overdue' ? 700 : 500,
              color: reassess.status === 'overdue' ? '#B91C1C' : 'var(--color-text-primary)',
            }}
          >
            {patient.lastReassessmentAt
              ? `Last check ${formatRelativeMinutes(patient.lastReassessmentAt)}`
              : 'No reassessment logged'}{' '}
            · {reassess.label}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <UserCheck size={14} color="#64748B" />
          <span>{patient.assignedStaff || 'Unassigned staff'}</span>
        </div>

        {missingFields.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#B45309', fontWeight: 600 }}>
            <AlertTriangle size={14} />
            <span>
              {missingFields.length} missing field{missingFields.length > 1 ? 's' : ''}: {missingFields.slice(0, 2).join(', ')}
              {missingFields.length > 2 ? '…' : ''}
            </span>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <Link to={`/patients/${patient.id}`} className="btn btn-primary btn-sm" style={{ flex: 1 }}>
          <Eye size={14} />
          View Details
        </Link>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => onEditCategory(patient)}
        >
          <Edit3 size={14} />
          Category
        </button>
      </div>
    </article>
  );
}
