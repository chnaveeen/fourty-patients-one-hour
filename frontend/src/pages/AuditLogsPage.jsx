import { useMemo, useState } from 'react';
import { FileClock, Lock } from 'lucide-react';
import AuditTable from '../components/AuditTable';
import SearchBar from '../components/SearchBar';
import { useApp } from '../hooks/useApp';
import { canViewAuditLogs } from '../utils/permissions';

export default function AuditLogsPage() {
  const { currentUser, auditLogs, staffList } = useApp();
  const [query, setQuery] = useState('');
  const [staffFilter, setStaffFilter] = useState('ALL');

  const allowed = canViewAuditLogs(currentUser?.role);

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

  if (!allowed) {
    return (
      <div className="card" style={{ padding: '32px', textAlign: 'center' }}>
        <div style={{ display: 'inline-flex', padding: '12px', borderRadius: '12px', background: '#FEF2F2', color: '#DC2626', marginBottom: '12px' }}>
          <Lock size={24} />
        </div>
        <h2 style={{ margin: '0 0 8px', color: 'var(--color-primary)' }}>Restricted Access</h2>
        <p style={{ margin: 0, color: 'var(--color-text-secondary)', maxWidth: '460px', marginInline: 'auto' }}>
          Audit logs are accessible only to authorised administrators. Your active role is <strong>{currentUser?.role}</strong>.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Audit Logs</h2>
          <p className="page-description">
            Compliance and operational activity log across staff sign-ins, patient updates, and clinical documentation approvals.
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
                <option key={s.id} value={s.username}>
                  {s.name} (@{s.username})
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
