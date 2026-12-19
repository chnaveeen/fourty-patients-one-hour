import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, Eye, ShieldCheck, UserCheck } from 'lucide-react';
import AIWarningBadge from './AIWarningBadge';
import PriorityBadge from './PriorityBadge';
import {
  formatRelativeMinutes,
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';

export default function PatientCard({
  patient,
  reassessIntervals,
  onEditCategory,
  canAssignPriority = false,
}) {
  const missingFields = getMissingPatientFields(patient);
  const reassess = getReassessmentStatus(patient, Date.now(), reassessIntervals);
  const isEmergencyWarning = patient.aiWarningCategory === 'Potential Emergency Warning';
  const evidence =
    patient.aiWarningEvidence?.length > 0
      ? patient.aiWarningEvidence
      : patient.aiFlags || [];

  return (
    <article
      className={`card ${isEmergencyWarning ? 'card--emergency-warning' : ''}`}
      style={{ padding: '16px' }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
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

      <p style={{ margin: '0 0 10px', fontSize: '0.95rem', fontWeight: 600, color: 'var(--color-primary)' }}>
        {patient.chiefComplaint || 'Main complaint not recorded'}
      </p>

      {/* AI Emergency Warning Section */}
      <div
        style={{
          display: 'grid',
          gap: '6px',
          padding: '10px 12px',
          background: isEmergencyWarning ? '#FEF2F2' : 'var(--color-surface-muted)',
          borderRadius: 'var(--radius-md)',
          border: `1px solid ${isEmergencyWarning ? '#FECACA' : 'var(--color-border)'}`,
          fontSize: '0.84rem',
          marginBottom: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <AIWarningBadge category={patient.aiWarningCategory} compact />
          {patient.aiSuggestedPosition != null && (
            <span className="badge badge--neutral tabular-nums" style={{ fontSize: '0.72rem' }}>
              Suggested review #{patient.aiSuggestedPosition}
            </span>
          )}
        </div>

        {patient.aiWarningCategory === 'No AI Warning Identified' ? (
          <div style={{ color: 'var(--color-text-secondary)', fontWeight: 500, fontSize: '0.8rem' }}>
            No warning identified in documented intake — does not confirm patient is safe or non-urgent.
          </div>
        ) : patient.aiWarningReason ? (
          <div style={{ color: isEmergencyWarning ? '#7F1D1D' : 'var(--color-text-primary)', fontWeight: 500 }}>
            <strong>Reason:</strong> {patient.aiWarningReason}
          </div>
        ) : null}

        {evidence.length > 0 && (
          <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
            <strong>Documented info:</strong> {evidence.slice(0, 2).join(' · ')}
          </div>
        )}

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
            <strong>Review status:</strong> {patient.reviewStatus || 'Awaiting Staff Assessment'}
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
