import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, Eye, Flag, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import PriorityBadge from './PriorityBadge';
import {
  formatRelativeMinutes,
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';

function AIStatusMini({ status }) {
  if (status === 'Completed') {
    return <span className="badge badge--success">AI Ready</span>;
  }
  if (status === 'Failed') {
    return <span className="badge badge--danger">AI Unavailable</span>;
  }
  return <span className="badge badge--routine">AI {status || 'Pending'}</span>;
}

export default function PatientCard({
  patient,
  reassessIntervals,
  onEditCategory,
  canAssignPriority = false,
}) {
  const missingFields = getMissingPatientFields(patient);
  const reassess = getReassessmentStatus(patient, Date.now(), reassessIntervals);
  const aiFlags = patient.aiFlags || patient.aiSummary?.aiFlags || [];

  return (
    <article className="card" style={{ padding: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', marginBottom: '8px' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Link
              to={`/patients/${patient.id}`}
              className="tabular-nums"
              style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-primary)' }}
            >
              {patient.id}
            </Link>
            <span style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
              {patient.displayName}
            </span>
          </div>
          <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
            {patient.age !== null && patient.age !== undefined ? `${patient.age} y/o` : 'Age not recorded'}
            {patient.sex ? ` · ${patient.sex}` : ''} · Arrived {formatRelativeMinutes(patient.arrivalTime)}
          </div>
        </div>
        <PriorityBadge priority={patient.clinicalPriority} />
      </div>

      <p style={{ margin: '0 0 12px', fontSize: '0.95rem', fontWeight: 600, color: 'var(--color-primary)' }}>
        {patient.chiefComplaint || 'Main complaint not recorded'}
      </p>

      <div
        style={{
          display: 'grid',
          gap: '8px',
          padding: '10px 12px',
          background: 'var(--color-surface-muted)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--color-border)',
          fontSize: '0.84rem',
          marginBottom: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
            <Sparkles size={14} color="#2563EB" />
            AI Status:
          </span>
          <AIStatusMini status={patient.aiStatus} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <Flag size={14} color={aiFlags.length > 0 ? '#D97706' : '#64748B'} />
          <span>
            {aiFlags.length > 0
              ? `AI flags: ${aiFlags[0]}${aiFlags.length > 1 ? ` (+${aiFlags.length - 1})` : ''}`
              : 'No AI information flags'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: missingFields.length > 0 ? '#B45309' : '#0F766E', fontWeight: 600 }}>
          <AlertTriangle size={14} />
          <span>
            {missingFields.length > 0
              ? `${missingFields.length} missing field${missingFields.length > 1 ? 's' : ''}`
              : 'Core intake recorded'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <UserCheck size={14} color="#64748B" />
          <span>{patient.assignedStaff || 'Unassigned doctor/nurse'}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <Clock size={14} color={reassess.status === 'overdue' ? '#DC2626' : '#64748B'} />
          <span>
            <strong>Status:</strong> {patient.reviewStatus || 'Awaiting Staff Assessment'}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <Link to={`/patients/${patient.id}`} className="btn btn-secondary" style={{ flex: 1 }}>
          <Eye size={16} />
          View Patient
        </Link>
        {canAssignPriority && onEditCategory && (
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => onEditCategory(patient)}
          >
            <ShieldCheck size={16} />
            Prioritise
          </button>
        )}
      </div>
    </article>
  );
}
