import { Link } from 'react-router-dom';
import { AlertOctagon, Bell, Check, Eye, ShieldCheck } from 'lucide-react';
import AIWarningBadge from './AIWarningBadge';
import PriorityBadge from './PriorityBadge';

export default function PotentialEmergencyPanel({
  patients = [],
  notifications = [],
  canAssignPriority = false,
  onEditPriority,
  onAcknowledgeNotification,
}) {
  const emergencyPatients = patients.filter(
    (p) =>
      p.aiWarningCategory === 'Potential Emergency Warning' &&
      p.reviewStatus !== 'Completed'
  );

  if (emergencyPatients.length === 0) {
    return null;
  }

  return (
    <section
      className="emergency-panel"
      role="region"
      aria-label="Potential Emergency Warnings"
    >
      <div className="emergency-panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <AlertOctagon size={20} color="#B91C1C" aria-hidden="true" />
          <h3 className="emergency-panel-title">
            Potential Emergency Warnings ({emergencyPatients.length})
          </h3>
        </div>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#991B1B' }}>
          AI warning only — immediate qualified staff assessment &amp; priority confirmation required
        </span>
      </div>

      <div className="emergency-panel-list">
        {emergencyPatients.map((patient) => {
          const evidence =
            patient.aiWarningEvidence?.length > 0
              ? patient.aiWarningEvidence
              : patient.aiFlags || [];
          const openNotif = notifications.find(
            (n) =>
              !n.acknowledged &&
              n.patientId === patient.id &&
              n.notificationType === 'AI_EMERGENCY_WARNING'
          );

          return (
            <article key={patient.id} className="emergency-panel-item">
              <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Link
                    to={`/patients/${patient.id}`}
                    className="tabular-nums"
                    style={{ fontWeight: 700, fontSize: '1rem', color: '#7F1D1D' }}
                  >
                    {patient.id} · {patient.displayName}
                  </Link>
                  <AIWarningBadge category={patient.aiWarningCategory} compact />
                  <PriorityBadge priority={patient.clinicalPriority} />
                </div>

                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                  Complaint: {patient.chiefComplaint}
                </div>

                <div style={{ fontSize: '0.84rem', color: '#7F1D1D' }}>
                  <strong>Warning reason:</strong>{' '}
                  {patient.aiWarningReason ||
                    evidence[0] ||
                    'Documented findings require immediate staff assessment.'}
                </div>

                {evidence.length > 0 && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                    <strong>Documented evidence:</strong> {evidence.slice(0, 3).join(' · ')}
                  </div>
                )}

                <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                  <strong>Assigned staff:</strong> {patient.assignedStaff || 'Unassigned'} ·{' '}
                  <strong>Review status:</strong> {patient.reviewStatus || 'Awaiting Staff Assessment'}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {openNotif && onAcknowledgeNotification && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => onAcknowledgeNotification(openNotif.id)}
                    title="Acknowledge emergency warning notification"
                  >
                    <Bell size={14} />
                    <Check size={14} />
                    Acknowledge Alert
                  </button>
                )}
                {canAssignPriority && onEditPriority && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onEditPriority(patient)}
                  >
                    <ShieldCheck size={14} />
                    Assign Priority
                  </button>
                )}
                <Link to={`/patients/${patient.id}`} className="btn btn-primary btn-sm">
                  <Eye size={14} />
                  Assess Patient
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
