import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flag,
  ShieldCheck,
  Users,
} from 'lucide-react';
import EmptyState from './EmptyState';
import PriorityBadge from './PriorityBadge';
import { getMissingPatientFields } from '../utils/clinicalHelpers';

function AIStatusLabel({ status }) {
  if (status === 'Completed') {
    return <span className="badge badge--success">Ready</span>;
  }
  if (status === 'Failed') {
    return <span className="badge badge--danger">Unavailable</span>;
  }
  return <span className="badge badge--routine">{status || 'Pending'}</span>;
}

export default function PatientTable({
  patients,
  page,
  totalPages,
  onPageChange,
  onEditCategory,
  canAssignPriority = false,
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
              <th>Patient ID</th>
              <th>Patient name</th>
              <th>Age</th>
              <th>Chief complaint</th>
              <th>AI information flag</th>
              <th>Missing information</th>
              <th>Staff-assigned priority</th>
              <th>Assigned doctor/nurse</th>
              <th>Review status</th>
              <th style={{ textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {patients.map((patient) => {
              const missing = getMissingPatientFields(patient);
              const aiFlags = patient.aiFlags || patient.aiSummary?.aiFlags || [];

              return (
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

                  <td className="tabular-nums">
                    {patient.age !== null && patient.age !== undefined ? (
                      <span>
                        {patient.age}
                        {patient.sex ? ` · ${patient.sex[0]}` : ''}
                      </span>
                    ) : (
                      <span className="badge badge--warning">Missing</span>
                    )}
                  </td>

                  <td style={{ maxWidth: '210px' }}>
                    <div style={{ fontWeight: 500, color: 'var(--color-text-primary)' }}>
                      {patient.chiefComplaint || 'Not recorded'}
                    </div>
                  </td>

                  <td style={{ maxWidth: '200px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                      <AIStatusLabel status={patient.aiStatus} />
                      {aiFlags.length > 0 && (
                        <span
                          className="badge badge--warning"
                          title={aiFlags.join(' | ')}
                          style={{ whiteSpace: 'normal', textAlign: 'left', lineHeight: 1.25 }}
                        >
                          <Flag size={11} style={{ flexShrink: 0 }} />
                          {aiFlags.length} flag{aiFlags.length > 1 ? 's' : ''}
                        </span>
                      )}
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
                    <PriorityBadge priority={patient.clinicalPriority} />
                  </td>

                  <td>
                    {patient.assignedStaff ? (
                      <span>{patient.assignedStaff}</span>
                    ) : (
                      <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.82rem' }}>
                        Unassigned
                      </span>
                    )}
                  </td>

                  <td>
                    <span className="badge badge--neutral">
                      {patient.reviewStatus || 'Awaiting Staff Assessment'}
                    </span>
                  </td>

                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: '6px' }}>
                      {canAssignPriority && onEditCategory && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => onEditCategory(patient)}
                          title="Assign staff-controlled clinical priority"
                        >
                          <ShieldCheck size={14} />
                          Priority
                        </button>
                      )}
                      <Link to={`/patients/${patient.id}`} className="btn btn-secondary btn-sm">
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
