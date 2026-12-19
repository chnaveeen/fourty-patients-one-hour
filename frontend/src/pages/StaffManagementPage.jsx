import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Lock, UserCheck, UserPlus } from 'lucide-react';
import Modal from '../components/Modal';
import PriorityBadge from '../components/PriorityBadge';
import { useApp } from '../hooks/useApp';
import { STAFF_ROLES, canCreateStaff, canViewStaff } from '../utils/permissions';

export default function StaffManagementPage() {
  const { staffList, patients, currentUser, createStaffMember } = useApp();

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    username: '',
    email: '',
    password: '',
    role: STAFF_ROLES.NURSE,
  });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const allowedView = canViewStaff(currentUser?.role);
  const allowedCreate = canCreateStaff(currentUser?.role);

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

  if (!allowedView) {
    return (
      <div className="card" style={{ padding: '32px', textAlign: 'center' }}>
        <div style={{ display: 'inline-flex', padding: '12px', borderRadius: '12px', background: '#FEF2F2', color: '#DC2626', marginBottom: '12px' }}>
          <Lock size={24} />
        </div>
        <h2 style={{ margin: '0 0 8px', color: 'var(--color-primary)' }}>Restricted Access</h2>
        <p style={{ margin: 0, color: 'var(--color-text-secondary)', maxWidth: '460px', marginInline: 'auto' }}>
          Your role (<strong>{currentUser?.role}</strong>) does not have permission to view staff accounts. Staff directory access requires <strong>Administrator</strong>, <strong>Doctor</strong>, or <strong>Nurse</strong> permissions.
        </p>
      </div>
    );
  }

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (!form.full_name.trim() || !form.username.trim() || !form.email.trim()) {
      setFormError('Full name, username, and email are required.');
      return;
    }
    if (form.password.length < 8) {
      setFormError('Password must be at least 8 characters long.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      await createStaffMember({
        full_name: form.full_name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
      });
      setCreateOpen(false);
      setForm({
        full_name: '',
        username: '',
        email: '',
        password: '',
        role: STAFF_ROLES.NURSE,
      });
    } catch (err) {
      setFormError(err.message || 'Failed to create staff member.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Staff Management</h2>
          <p className="page-description">
            Authenticated staff accounts and live patient workload distribution.
          </p>
        </div>

        {allowedCreate && (
          <div className="page-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setFormError('');
                setCreateOpen(true);
              }}
            >
              <UserPlus size={16} />
              Add Staff Account
            </button>
          </div>
        )}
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
          const isCurrent = currentUser?.id === staff.id;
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
                          You
                        </span>
                      )}
                    </h3>
                    <p className="card-subtitle">
                      {staff.role} · @{staff.username}
                    </p>
                  </div>
                </div>

                <span
                  className={`badge ${
                    staff.accountStatus === 'active' ? 'badge--success' : 'badge--warning'
                  }`}
                >
                  {staff.accountStatus}
                </span>
              </div>

              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span style={{ color: 'var(--color-text-secondary)' }}>
                    Staff ID: <strong className="tabular-nums">{staff.id}</strong>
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
                        <PriorityBadge priority={p.clinicalPriority} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Staff Account (Administrator Only)"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="create-staff-form" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Staff Account'}
            </button>
          </>
        }
      >
        <form id="create-staff-form" onSubmit={handleCreateStaff} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {formError && (
            <div className="alert alert--danger" role="alert">
              <AlertTriangle size={16} />
              <span>{formError}</span>
            </div>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="st-fullname">Full name *</label>
            <input
              id="st-fullname"
              type="text"
              className="form-input"
              placeholder="e.g., Dr. Hannah Patel"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              required
            />
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="st-username">Username *</label>
              <input
                id="st-username"
                type="text"
                className="form-input"
                placeholder="e.g., hpatel"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="st-role">Role *</label>
              <select
                id="st-role"
                className="form-select"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                {Object.values(STAFF_ROLES).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="st-email">Email *</label>
            <input
              id="st-email"
              type="email"
              className="form-input"
              placeholder="hpatel@hospital.example"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="st-password">Temporary password (min 8 chars) *</label>
            <input
              id="st-password"
              type="password"
              className="form-input"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
