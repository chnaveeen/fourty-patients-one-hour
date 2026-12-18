import { Link } from 'react-router-dom';
import { History } from 'lucide-react';
import EmptyState from './EmptyState';
import { formatDateTimeShort } from '../utils/clinicalHelpers';

export default function AuditTable({ logs, compact = false }) {
  if (!logs || logs.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="No audit events recorded"
        description="Staff actions, category changes, vital entries, and AI confirmations will appear here chronologically."
      />
    );
  }

  return (
    <div className="table-container">
      <table className={`data-table ${compact ? 'data-table--compact' : ''}`}>
        <thead>
          <tr>
            <th>Staff member</th>
            <th>Action</th>
            <th>Patient identifier</th>
            <th>Previous value</th>
            <th>New value</th>
            <th>Reason</th>
            <th>Timestamp</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((entry) => (
            <tr key={entry.id}>
              <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{entry.staffMember}</td>
              <td>{entry.action}</td>
              <td>
                {entry.patientId && entry.patientId.startsWith('PT-') ? (
                  <Link
                    to={`/patients/${entry.patientId}`}
                    style={{ fontWeight: 600, color: 'var(--color-secondary)' }}
                    className="tabular-nums"
                  >
                    {entry.patientId}
                  </Link>
                ) : (
                  <span className="tabular-nums">{entry.patientId || '—'}</span>
                )}
              </td>
              <td style={{ color: 'var(--color-text-secondary)' }}>{entry.previousValue}</td>
              <td style={{ fontWeight: 500 }}>{entry.newValue}</td>
              <td style={{ maxWidth: '280px' }}>{entry.reason}</td>
              <td className="tabular-nums" style={{ whiteSpace: 'nowrap', color: 'var(--color-text-secondary)' }}>
                {formatDateTimeShort(entry.timestamp)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
