import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  ShieldCheck,
  Users,
} from 'lucide-react';
import AIWarningBadge from './AIWarningBadge';
import EmptyState from './EmptyState';
import PriorityBadge from './PriorityBadge';
import { formatVitalCompact, getMissingPatientFields } from '../utils/clinicalHelpers';

export default function PatientTable({
  patients,
  page,
  totalPages,
  onPageChange,
  onEditCategory,
  canAssignPriority = false,
  showSuggestedOrder = false,
  density = 'comfortable',
  onResetFilters,
}) {
  if (!patients || patients.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No patients match the selected filter"
        description="Adjust your search term or status filter to view patients in the queue."
        actionLabel={onResetFilters ? 'Show all patients' : undefined}
        onAction={onResetFilters}
      />
    );
  }

  return (
    <div>
      <div className="table-container">
        <table className={`data-table ${density === 'compact' ? 'data-table--compact' : ''}`}>
          <thead>
            <tr>
              <th>Patient</th>
              <th>Complaint &amp; Documented Info</th>
              <th>AI Emergency Warning &amp; Reason</th>
              <th>Missing</th>
              <th>Staff Priority</th>
              <th>Staff &amp; Status</th>
              <th style={{ textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {patients.map((patient, idx) => {
              const missing = getMissingPatientFields(patient);
              const isEmergency = patient.aiWarningCategory === 'Potential Emergency Warning';
              const latestVital = patient.vitalsHistory?.[0];
              const evidence =
                patient.aiWarningEvidence?.length > 0
                  ? patient.aiWarningEvidence
                  : patient.aiFlags || [];

              return (
                <tr key={patient.id} className={isEmergency ? 'tr--emergency-warning' : ''}>
                  <td style={{ width: '13%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      {showSuggestedOrder && (
                        <span className="badge badge--neutral tabular-nums" style={{ fontSize: '0.7rem', padding: '2px 6px' }}>
                          #{patient.aiSuggestedPosition || idx + 1}
                        </span>
                      )}
                      <Link
                        to={`/patients/${patient.id}`}
                        className="tabular-nums"
                        style={{ fontWeight: 700, color: 'var(--color-primary)' }}
                      >
                        {patient.id}
                      </Link>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.82rem', marginTop: '2px' }}>
                      {patient.displayName}
                    </div>
                    <div className="tabular-nums" style={{ fontSize: '0.76rem', color: 'var(--color-text-secondary)' }}>
                      {patient.age !== null && patient.age !== undefined
                        ? `${patient.age}y${patient.sex ? ` · ${patient.sex[0]}` : ''}`
                        : 'Age missing'}
                    </div>
                  </td>

                  <td style={{ width: '18%' }}>
                    <div style={{ fontWeight: 600, color: 'var(--color-text-primary)', lineHeight: 1.3 }}>
                      {patient.chiefComplaint || 'Not recorded'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '3px', lineHeight: 1.3 }}>
                      {latestVital
                        ? formatVitalCompact(latestVital)
                        : patient.symptoms?.length > 0
                          ? `Symptoms: ${patient.symptoms.slice(0, 2).join(', ')}`
                          : 'No vital readings recorded'}
                    </div>
                  </td>

                  <td style={{ width: '23%' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                      <AIWarningBadge category={patient.aiWarningCategory} compact />
                      {patient.aiWarningCategory === 'No AI Warning Identified' ? (
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', lineHeight: 1.3 }}>
                          Not confirmed safe — requires qualified staff triage
                        </span>
                      ) : (patient.aiWarningReason || evidence.length > 0) ? (
                        <span
                          style={{
                            fontSize: '0.76rem',
                            color: isEmergency ? '#7F1D1D' : 'var(--color-text-secondary)',
                            lineHeight: 1.3,
                          }}
                        >
                          {patient.aiWarningReason || evidence[0]}
                        </span>
                      ) : null}
                    </div>
                  </td>

                  <td>
                    {missing.length > 0 ? (
                      <span
                        className="badge badge--warning"
                        title={missing.join(', ')}
                      >
                        <AlertTriangle size={12} />
                        {missing.length} missing
                      </span>
                    ) : (
                      <span className="badge badge--success">Complete</span>
                    )}
                  </td>

                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                      <PriorityBadge priority={patient.clinicalPriority} />
                      {patient.aiSuggestedPosition != null && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-secondary)' }}>
                          AI order #{patient.aiSuggestedPosition} (advisory)
                        </span>
                      )}
                    </div>
                  </td>

                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                        {patient.assignedStaff || 'Unassigned'}
                      </span>
                      <span className="badge badge--neutral" style={{ fontSize: '0.72rem' }}>
                        {patient.reviewStatus || 'Awaiting Staff Assessment'}
                      </span>
                    </div>
                  </td>

                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '4px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {canAssignPriority && onEditCategory && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ padding: '6px 10px', minHeight: '40px' }}
                          onClick={() => onEditCategory(patient)}
                          title="Assign staff-controlled clinical priority"
                        >
                          <ShieldCheck size={14} />
                          Priority
                        </button>
                      )}
                      <Link
                        to={`/patients/${patient.id}`}
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '6px 12px', minHeight: '40px' }}
                      >
                        <Eye size={14} />
                        View
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderTop: '1px solid var(--color-border)',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <span className="tabular-nums" style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
            Page {page} of {totalPages}
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft size={14} />
              Previous
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Next
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
