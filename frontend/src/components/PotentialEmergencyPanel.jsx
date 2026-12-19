import { Link } from 'react-router-dom';
import { AlertOctagon, Bell, Check, Eye, Info, ShieldCheck } from 'lucide-react';
import AIWarningBadge from './AIWarningBadge';
import PriorityBadge from './PriorityBadge';
import { formatDateTimeShort, getMissingPatientFields } from '../utils/clinicalHelpers';

export default function PotentialEmergencyPanel({
  patients = [],
  notifications = [],
  protocolStatus = null,
  canAssignPriority = false,
  canAcknowledge = false,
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
        <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#991B1B' }}>
          AI warning only — qualified staff assessment &amp; clinical priority confirmation required
        </span>
      </div>

      {protocolStatus && !protocolStatus.approvedProtocolConfigured && (
        <div
          className="alert alert--warning"
          style={{ marginBottom: '12px', padding: '10px 12px', fontSize: '0.82rem' }}
        >
          <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>
            <strong>Protocol Limitation:</strong>{' '}
            {protocolStatus.protocolNotice ||
              'No institutionally validated hospital triage protocol is configured. AI warnings are documentation aids only and not validated triage.'}
          </span>
        </div>
      )}

      <div className="emergency-panel-list">
        {emergencyPatients.map((patient) => {
          const evidence =
            patient.aiWarningEvidence?.length > 0
              ? patient.aiWarningEvidence
              : patient.aiFlags || [];
          const missingItems = getMissingPatientFields(patient);
          const unclearItems = patient.aiSummary?.unclearOrContradictory || [];
          const missingOrUnclear = [...missingItems, ...unclearItems];
          const analysisTime =
            patient.aiSummary?.updatedAt ||
            patient.aiSummary?.createdAt ||
            patient.updatedAt;

          const emergencyNotifs = notifications.filter(
            (n) =>
              n.patientId === patient.id &&
              n.notificationType === 'AI_EMERGENCY_WARNING'
          );
          const openNotif = emergencyNotifs.find((n) => !n.acknowledged);
          const ackedNotif = emergencyNotifs.find((n) => n.acknowledged);

          return (
            <article key={patient.id} className="emergency-panel-item">
              <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Link
                    to={`/patients/${patient.id}`}
                    className="tabular-nums"
                    style={{ fontWeight: 700, fontSize: '1rem', color: '#7F1D1D' }}
                  >
                    {patient.id} · {patient.displayName}
                  </Link>
                  <AIWarningBadge category={patient.aiWarningCategory} compact />
                </div>

                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                  Chief complaint: {patient.chiefComplaint || 'Not documented'}
                </div>

                <div style={{ fontSize: '0.84rem', color: '#7F1D1D' }}>
                  <strong>Warning &amp; documented facts:</strong>{' '}
                  {patient.aiWarningReason ||
                    evidence[0] ||
                    'Documented findings require immediate staff assessment.'}
                  {evidence.length > 0 && (
                    <ul style={{ margin: '4px 0 0', paddingLeft: '18px', fontSize: '0.82rem', color: 'var(--color-text-primary)' }}>
                      {evidence.slice(0, 4).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div style={{ fontSize: '0.82rem', color: 'var(--color-warning-text)' }}>
                  <strong>Missing or unclear information:</strong>{' '}
                  {missingOrUnclear.length > 0
                    ? missingOrUnclear.join(' · ')
                    : 'None identified in current documentation'}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                  <span className="tabular-nums">
                    <strong>Analysis time:</strong> {formatDateTimeShort(analysisTime)}
                  </span>
                  <span>
                    <strong>Acknowledgement status:</strong>{' '}
                    {openNotif ? (
                      <span className="badge badge--danger" style={{ fontSize: '0.72rem', padding: '2px 8px' }}>
                        Unacknowledged — staff review required
                      </span>
                    ) : ackedNotif ? (
                      <span className="badge badge--success" style={{ fontSize: '0.72rem', padding: '2px 8px' }}>
                        Acknowledged by {ackedNotif.acknowledgedBy || 'Staff'}
                        {ackedNotif.acknowledgedAt ? ` (${formatDateTimeShort(ackedNotif.acknowledgedAt)})` : ''}
                      </span>
                    ) : (
                      <span className="badge badge--neutral" style={{ fontSize: '0.72rem', padding: '2px 8px' }}>
                        No pending alert
                      </span>
                    )}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    flexWrap: 'wrap',
                    paddingTop: '6px',
                    borderTop: '1px solid var(--color-border)',
                    fontSize: '0.82rem',
                  }}
                >
                  <strong>Staff-Assigned Clinical Priority:</strong>
                  <PriorityBadge priority={patient.clinicalPriority} />
                  <span style={{ color: 'var(--color-text-secondary)' }}>
                    Assigned staff: {patient.assignedStaff || 'Unassigned'} · Status: {patient.reviewStatus || 'Awaiting Staff Assessment'}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {openNotif && canAcknowledge && onAcknowledgeNotification && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => onAcknowledgeNotification(openNotif.id)}
                    title="Acknowledge emergency warning notification"
                  >
                    <Bell size={15} />
                    <Check size={15} />
                    Acknowledge Warning
                  </button>
                )}
                {canAssignPriority && onEditPriority && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => onEditPriority(patient)}
                  >
                    <ShieldCheck size={15} />
                    Assign Priority
                  </button>
                )}
                <Link to={`/patients/${patient.id}`} className="btn btn-primary">
                  <Eye size={15} />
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
