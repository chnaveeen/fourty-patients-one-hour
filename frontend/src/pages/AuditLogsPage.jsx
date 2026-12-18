import { useMemo, useState } from 'react';
import { FileClock } from 'lucide-react';
import AuditTable from '../components/AuditTable';
import SearchBar from '../components/SearchBar';
import { useApp } from '../hooks/useApp';

export default function AuditLogsPage() {
  const { auditLogs, staffList } = useApp();
  const [query, setQuery] = useState('');
  const [staffFilter, setStaffFilter] = useState('ALL');

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (staffFilter !== 'ALL' && entry.staffMember !== staffFilter) return false;
      if (!q) return true;
      return (
        entry.patientId.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.staffMember.toLowerCase().includes(q) ||
        entry.reason.toLowerCase().includes(q) ||
        entry.newValue.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, query, staffFilter]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Audit Logs</h2>
          <p className="page-description">
            Immutable chronological trail of staff review category edits, vital entries, reassessments, and AI summary confirmations.
          </p>
        </div>
      </div>

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', flex: 1 }}>
            <div style={{ width: '320px', maxWidth: '100%' }}>
              <SearchBar
                value={query}
                onChange={setQuery}
                placeholder="Search patient ID, action, reason, or staff..."
                ariaLabel="Search audit logs"
              />
            </div>

            <select
              className="form-select"
              aria-label="Filter audit logs by staff member"
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              style={{ width: 'auto', minWidth: '190px', padding: '8px 12px' }}
            >
              <option value="ALL">All staff members</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <span className="badge badge--neutral tabular-nums">
            <FileClock size={13} />
            {filteredLogs.length} event{filteredLogs.length === 1 ? '' : 's'}
          </span>
        </div>

        <AuditTable logs={filteredLogs} />
      </section>
    </div>
  );
}
