import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { UserCheck } from 'lucide-react';
import PriorityBadge from '../components/PriorityBadge';
import { useApp } from '../hooks/useApp';

export default function StaffManagementPage() {
  const { staffList, patients, currentUser, setCurrentUser, toggleStaffStatus } = useApp();

  const staffWorkload = useMemo(() => {
    return staffList.map((staff) => {
      const assigned = patients.filter((p) => p.assignedStaff === staff.name);
      return {
        staff,
        assigned,
      };
    });
  }, [staffList, patients]);

  const unassignedPatients = useMemo(
    () => patients.filter((p) => !p.assignedStaff),
    [patients]
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Staff Management</h2>
          <p className="page-description">
            Active shift roster, bay allocations, and patient workload distribution (synthetic demo roster).
          </p>
        </div>
      </div>

      {unassignedPatients.length > 0 && (
        <div className="alert alert--warning" style={{ marginBottom: '20px' }}>
          <UserCheck size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>{unassignedPatients.length} unassigned patient(s) in queue:</strong>{' '}
            {unassignedPatients.map((p, idx) => (
              <span key={p.id}>
                <Link to={`/patients/${p.id}`} style={{ fontWeight: 700, textDecoration: 'underline' }}>
                  {p.id}
                </Link>
                {idx < unassignedPatients.length - 1 ? ', ' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid-2">
        {staffWorkload.map(({ staff, assigned }) => {
          const isCurrent = currentUser.id === staff.id;
          return (
            <section key={staff.id} className="card">
              <div className="card-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '9999px',
                      backgroundColor: 'var(--color-primary)',
                      color: '#FFFFFF',
                      fontWeight: 700,
                      fontSize: '0.875rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {staff.initials}
                  </div>
                  <div>
                    <h3 className="card-title">
                      {staff.name}
                      {isCurrent && (
                        <span className="badge badge--success" style={{ fontSize: '0.7rem' }}>
                          Active Demo User
                        </span>
                      )}
                    </h3>
                    <p className="card-subtitle">
                      {staff.role} · {staff.bay}
                    </p>
                  </div>
                </div>

                <span
                  className={`badge ${
                    staff.status === 'On Shift' ? 'badge--success' : 'badge--warning'
                  }`}
                >
                  {staff.status}
                </span>
              </div>

              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span style={{ color: 'var(--color-text-secondary)' }}>
                    Shift window: <strong className="tabular-nums">{staff.shiftWindow}</strong>
                  </span>
                  <span style={{ color: 'var(--color-text-secondary)' }}>
                    Assigned cases: <strong className="tabular-nums">{assigned.length}</strong>
                  </span>
                </div>

                {assigned.length === 0 ? (
                  <div style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                    No patients currently assigned.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {assigned.map((p) => (
                      <div
                        key={p.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '8px 10px',
                          background: 'var(--color-surface-muted)',
                          border: '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-md)',
                          fontSize: '0.84rem',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <Link
                            to={`/patients/${p.id}`}
                            className="tabular-nums"
                            style={{ fontWeight: 700, color: 'var(--color-primary)' }}
                          >
                            {p.id}
                          </Link>{' '}
                          <span style={{ color: 'var(--color-text-secondary)' }}>
                            — {p.chiefComplaint || 'No complaint recorded'}
                          </span>
                        </div>
                        <PriorityBadge category={p.reviewCategory} />
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px', paddingTop: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => toggleStaffStatus(staff.id)}
                  >
                    Toggle Shift / Break
                  </button>
                  {!isCurrent && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setCurrentUser(staff)}
                    >
                      Switch Demo Session to {staff.initials}
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
