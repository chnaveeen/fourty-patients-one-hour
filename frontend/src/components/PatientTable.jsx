import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  Users,
} from 'lucide-react';
import EmptyState from './EmptyState';
import PriorityBadge from './PriorityBadge';
import {
  formatRelativeMinutes,
  formatTimeShort,
  formatVitalCompact,
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';

export default function PatientTable({
  patients,
  sortField,
  sortDir,
  onSort,
  page,
  totalPages,
  onPageChange,
  onEditCategory,
  reassessIntervals,
  density = 'comfortable',
  onResetFilters,
}) {
  if (!patients || patients.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No patients match your filters"
        description="Adjust your search query or filter selections to view patients in the queue."
        actionLabel={onResetFilters ? 'Reset all filters' : undefined}
        onAction={onResetFilters}
      />
    );
  }

  const renderSortHeader = (field, label) => (
    <button type="button" className="sort-btn" onClick={() => onSort(field)}>
      <span>{label}</span>
      <ArrowUpDown
        size={13}
        style={{
          opacity: sortField === field ? 1 : 0.45,
          color: sortField === field ? 'var(--color-secondary)' : 'inherit',
        }}
      />
    </button>
  );

  return (
    <div>
      <div className="table-container">
        <table className={`data-table ${density === 'compact' ? 'data-table--compact' : ''}`}>
          <thead>
            <tr>
              <th>{renderSortHeader('id', 'Patient ID')}</th>
              <th>{renderSortHeader('age', 'Age')}</th>
              <th>Chief complaint</th>
              <th>{renderSortHeader('arrivalTime', 'Arrival time')}</th>
              <th>{renderSortHeader('reviewCategory', 'Staff review category')}</th>
              <th>Latest vital signs</th>
              <th>Missing information</th>
              <th>{renderSortHeader('lastReassessmentAt', 'Last reassessment')}</th>
              <th>Assigned staff</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {patients.map((patient) => {
              const latestVitals = patient.vitalsHistory?.[0];
              const missing = getMissingPatientFields(patient);
              const reassess = getReassessmentStatus(patient, Date.now(), reassessIntervals);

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
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                      {patient.arrivalMode}
                    </div>
                  </td>

                  <td className="tabular-nums">
                    {patient.age !== null && patient.age !== undefined ? (
                      <span>
                        {patient.age}
                        {patient.sex ? ` · ${patient.sex[0]}` : ''}
                      </span>
                    ) : (
                      <span className="badge badge--warning" style={{ fontSize: '0.72rem' }}>
                        Missing
                      </span>
                    )}
                  </td>

                  <td style={{ maxWidth: '240px' }}>
                    <div style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>
                      {patient.chiefComplaint || (
                        <span style={{ color: '#B45309' }}>Not recorded</span>
                      )}
                    </div>
                  </td>

                  <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                    <div style={{ fontWeight: 500 }}>{formatTimeShort(patient.arrivalTime)}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                      {formatRelativeMinutes(patient.arrivalTime)}
                    </div>
                  </td>

                  <td>
                    <PriorityBadge category={patient.reviewCategory} />
                  </td>

                  <td style={{ maxWidth: '220px' }}>
                    {latestVitals ? (
                      <div className="tabular-nums" style={{ fontSize: '0.8125rem' }}>
                        {formatVitalCompact(latestVitals)}
                      </div>
                    ) : (
                      <span className="badge badge--warning" style={{ fontSize: '0.74rem' }}>
                        No vitals recorded
                      </span>
                    )}
                  </td>

                  <td>
                    {missing.length > 0 ? (
                      <span
                        className="badge badge--warning"
                        title={missing.join(', ')}
                        style={{ fontSize: '0.75rem' }}
                      >
                        <AlertTriangle size={12} />
                        {missing.length} missing
                      </span>
                    ) : (
                      <span className="badge badge--success" style={{ fontSize: '0.75rem' }}>
                        Complete
                      </span>
                    )}
                  </td>

                  <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                    <div
                      style={{
                        fontWeight: reassess.status === 'overdue' ? 700 : 500,
                        color:
                          reassess.status === 'overdue'
                            ? '#B91C1C'
                            : reassess.status === 'due_soon'
                              ? '#B45309'
                              : 'var(--color-text-primary)',
                      }}
                    >
                      {patient.lastReassessmentAt
                        ? formatRelativeMinutes(patient.lastReassessmentAt)
                        : 'Never'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                      {reassess.label}
                    </div>
                  </td>

                  <td style={{ whiteSpace: 'nowrap' }}>
                    {patient.assignedStaff ? (
                      <span style={{ fontWeight: 500 }}>{patient.assignedStaff}</span>
                    ) : (
                      <span style={{ color: '#B45309', fontWeight: 600, fontSize: '0.8125rem' }}>
                        Unassigned
                      </span>
                    )}
                  </td>

                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Link
                        to={`/patients/${patient.id}`}
                        className="btn btn-outline btn-sm"
                        title={`Open ${patient.id}`}
                      >
                        <Eye size={14} />
                        Open
                      </Link>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onEditCategory(patient)}
                        title={`Edit review category for ${patient.id}`}
                        aria-label={`Edit review category for ${patient.id}`}
                      >
                        <Edit3 size={14} />
                      </button>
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
            padding: '12px 18px',
            borderTop: '1px solid var(--color-border)',
            background: 'var(--color-surface-muted)',
          }}
        >
          <span className="tabular-nums" style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
            Page {page} of {totalPages}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft size={15} />
              Previous
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Next
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
