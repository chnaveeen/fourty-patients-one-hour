import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Clock,
  FileWarning,
  ShieldAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import CategoryEditModal from '../components/CategoryEditModal';
import LoadingSpinner from '../components/LoadingSpinner';
import NotificationPanel from '../components/NotificationPanel';
import PriorityBadge from '../components/PriorityBadge';
import StatCard from '../components/StatCard';
import { useApp } from '../hooks/useApp';
import {
  REVIEW_CATEGORY_META,
  formatDateTimeShort,
  formatRelativeMinutes,
  formatTimeShort,
  formatVitalCompact,
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';
import { canViewAuditLogs } from '../utils/permissions';

export default function DashboardPage() {
  const {
    currentUser,
    patients,
    metrics,
    arrivalStats,
    notifications,
    auditLogs,
    preferences,
    dataLoading,
    acknowledgeNotification,
    acknowledgeAllNotifications,
    updateReviewCategory,
  } = useApp();
  const navigate = useNavigate();
  const [editingPatient, setEditingPatient] = useState(null);

  const priorityQueuePreview = useMemo(() => {
    return [...patients]
      .sort((a, b) => {
        const rankA = REVIEW_CATEGORY_META[a.reviewCategory]?.rank ?? 9;
        const rankB = REVIEW_CATEGORY_META[b.reviewCategory]?.rank ?? 9;
        if (rankA !== rankB) return rankA - rankB;
        return new Date(a.arrivalTime).getTime() - new Date(b.arrivalTime).getTime();
      })
      .slice(0, 6);
  }, [patients]);

  const recentArrivals = useMemo(() => {
    return [...patients]
      .sort((a, b) => new Date(b.arrivalTime).getTime() - new Date(a.arrivalTime).getTime())
      .slice(0, 5);
  }, [patients]);

  const reassessmentWatchlist = useMemo(() => {
    const nowMs = Date.now();
    return patients
      .map((p) => ({
        patient: p,
        reassess: getReassessmentStatus(p, nowMs, preferences.reassessIntervals),
      }))
      .filter((item) => item.reassess.status === 'overdue' || item.reassess.status === 'due_soon')
      .sort((a, b) => a.reassess.dueInMin - b.reassess.dueInMin);
  }, [patients, preferences.reassessIntervals]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Hospital Casualty Command Overview</h2>
          <p className="page-description">
            Real-time operational queue visibility, reassessment timers, and record completeness across active arrivals.
          </p>
        </div>

        <div className="page-actions">
          <Link to="/queue" className="btn btn-outline">
            Open Full Queue
          </Link>
          <Link to="/register" className="btn btn-secondary">
            <UserPlus size={16} />
            Register Patient
          </Link>
        </div>
      </div>

      {/* Non-diagnostic workflow label clarification */}
      <div className="alert alert--info" style={{ marginBottom: '20px', padding: '10px 16px' }}>
        <ShieldAlert size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
        <span>
          <strong>Workflow Notice:</strong> Review categories (Immediate, Urgent, Routine, Needs review) are operational workflow labels for staff coordination, not clinically validated triage classifications.
        </span>
      </div>

      {dataLoading && patients.length === 0 ? (
        <div className="card" style={{ marginBottom: '20px' }}>
          <LoadingSpinner label="Loading live patient and staff metrics..." />
        </div>
      ) : null}

      {/* 6 KPI Stat Cards */}
      <section className="kpi-grid" aria-label="Operational summary metrics">
        <StatCard
          label="Total patients"
          value={metrics.totalPatients}
          helper="Active in current shift"
          icon={Users}
          tone="navy"
          onClick={() => navigate('/queue')}
        />
        <StatCard
          label="Awaiting staff review"
          value={metrics.awaitingReview}
          helper="Unreviewed or pending sign-off"
          icon={AlertCircle}
          tone="amber"
          onClick={() => navigate('/queue?category=Needs+review')}
        />
        <StatCard
          label="Immediate review"
          value={metrics.immediate}
          helper="15m reassessment target"
          icon={Activity}
          tone="red"
          onClick={() => navigate('/queue?category=Immediate+review')}
        />
        <StatCard
          label="Urgent review"
          value={metrics.urgent}
          helper="30m reassessment target"
          icon={AlertTriangle}
          tone="orange"
          onClick={() => navigate('/queue?category=Urgent+review')}
        />
        <StatCard
          label="Reassessment required"
          value={metrics.reassessmentRequired}
          helper="Overdue or due within 10m"
          icon={Clock}
          tone="red"
          onClick={() => navigate('/monitoring')}
        />
        <StatCard
          label="Incomplete records"
          value={metrics.incompleteRecords}
          helper="Missing vitals or history"
          icon={FileWarning}
          tone="teal"
          onClick={() => navigate('/queue?missing=1')}
        />
      </section>

      {/* Main Operations Grid */}
      <div className="dashboard-grid">
        {/* Live Patient Queue Preview */}
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Live Patient Queue</h3>
              <p className="card-subtitle">
                Ordered by workflow review category and arrival time
              </p>
            </div>
            <Link to="/queue" className="btn btn-outline btn-sm">
              View all ({patients.length}) <ArrowRight size={14} />
            </Link>
          </div>

          <div className="table-container">
            <table className="data-table data-table--compact">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Chief complaint</th>
                  <th>Review category</th>
                  <th>Latest vitals</th>
                  <th>Missing</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {priorityQueuePreview.map((p) => {
                  const missingCount = getMissingPatientFields(p).length;
                  return (
                    <tr key={p.id}>
                      <td className="tabular-nums">
                        <Link
                          to={`/patients/${p.id}`}
                          style={{ fontWeight: 700, color: 'var(--color-primary)' }}
                        >
                          {p.id}
                        </Link>
                        <div style={{ fontSize: '0.74rem', color: 'var(--color-text-secondary)' }}>
                          {p.age ?? '?'}y · {formatTimeShort(p.arrivalTime)}
                        </div>
                      </td>
                      <td style={{ maxWidth: '210px', fontWeight: 500 }}>
                        {p.chiefComplaint || <span style={{ color: '#B45309' }}>Not recorded</span>}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => setEditingPatient(p)}
                          style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}
                          title="Click to edit review category with reason"
                        >
                          <PriorityBadge category={p.reviewCategory} />
                        </button>
                      </td>
                      <td className="tabular-nums" style={{ fontSize: '0.78rem' }}>
                        {p.vitalsHistory[0] ? (
                          formatVitalCompact(p.vitalsHistory[0])
                        ) : (
                          <span style={{ color: '#B45309', fontWeight: 600 }}>No vitals</span>
                        )}
                      </td>
                      <td>
                        {missingCount > 0 ? (
                          <span className="badge badge--warning" style={{ fontSize: '0.72rem' }}>
                            {missingCount} missing
                          </span>
                        ) : (
                          <span className="badge badge--success" style={{ fontSize: '0.72rem' }}>
                            Complete
                          </span>
                        )}
                      </td>
                      <td>
                        <Link to={`/patients/${p.id}`} className="btn btn-outline btn-sm">
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Reassessment Monitoring Panel */}
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Reassessment Monitoring</h3>
              <p className="card-subtitle">Patients overdue or approaching check window</p>
            </div>
            <Link to="/monitoring" className="btn btn-ghost btn-sm">
              Monitor <ArrowRight size={14} />
            </Link>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {reassessmentWatchlist.length === 0 ? (
              <div style={{ padding: '28px 20px', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
                All active patients are within their scheduled reassessment windows.
              </div>
            ) : (
              reassessmentWatchlist.slice(0, 5).map(({ patient, reassess }) => (
                <div
                  key={patient.id}
                  style={{
                    padding: '12px 18px',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <Link
                        to={`/patients/${patient.id}`}
                        className="tabular-nums"
                        style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--color-primary)' }}
                      >
                        {patient.id}
                      </Link>
                      <PriorityBadge category={patient.reviewCategory} />
                    </div>
                    <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '3px' }}>
                      {patient.chiefComplaint || 'Chief complaint missing'}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <span
                      className={`badge tabular-nums ${
                        reassess.status === 'overdue' ? 'badge--danger' : 'badge--warning'
                      }`}
                    >
                      {reassess.label}
                    </span>
                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-secondary)', marginTop: '3px' }}>
                      {patient.assignedStaff || 'Unassigned'}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Second Row: Arrival Statistics + Notification Panel */}
      <div className="dashboard-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Patient Arrival Trends</h3>
              <p className="card-subtitle">
                10-minute arrival distribution by initial staff review category
              </p>
            </div>
            <span className="badge badge--neutral">Hourly Overview</span>
          </div>
          <div className="card-body">
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={arrivalStats} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="window" tick={{ fontSize: 12, fill: '#64748B' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '13px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="immediate" stackId="a" name="Immediate review" fill="#DC2626" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="urgent" stackId="a" name="Urgent review" fill="#EA580C" />
                  <Bar dataKey="routine" stackId="a" name="Routine review" fill="#2563EB" />
                  <Bar dataKey="needsReview" stackId="a" name="Needs review" fill="#D97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section className="card" style={{ overflow: 'hidden' }}>
          <NotificationPanel
            notifications={notifications.slice(0, 4)}
            onAcknowledge={acknowledgeNotification}
            onAcknowledgeAll={acknowledgeAllNotifications}
            compact
          />
        </section>
      </div>

      {/* Third Row: Recent Arrivals + Latest Activity */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Recent Arrivals</h3>
              <p className="card-subtitle">Most recently registered cases in current session</p>
            </div>
            <Link to="/register" className="btn btn-ghost btn-sm">
              New arrival <ArrowRight size={14} />
            </Link>
          </div>
          <div>
            {recentArrivals.map((p) => (
              <div
                key={p.id}
                style={{
                  padding: '12px 18px',
                  borderBottom: '1px solid var(--color-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Link
                      to={`/patients/${p.id}`}
                      className="tabular-nums"
                      style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--color-primary)' }}
                    >
                      {p.id}
                    </Link>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                      {p.arrivalMode}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--color-text-primary)', marginTop: '2px' }}>
                    {p.chiefComplaint || 'Chief complaint missing'}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <PriorityBadge category={p.reviewCategory} />
                  <div className="tabular-nums" style={{ fontSize: '0.74rem', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
                    {formatRelativeMinutes(p.arrivalTime)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {canViewAuditLogs(currentUser?.role) ? (
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Latest Administrative Activity</h3>
                <p className="card-subtitle">Recent system and record audit events</p>
              </div>
              <Link to="/audit-logs" className="btn btn-ghost btn-sm">
                Full audit log <ArrowRight size={14} />
              </Link>
            </div>
            <div>
              {auditLogs.slice(0, 5).map((log) => (
                <div
                  key={log.id}
                  style={{
                    padding: '12px 18px',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--color-primary)' }}>
                      {log.action}{' '}
                      {log.patientId && log.patientId.startsWith('PT-') && (
                        <Link
                          to={`/patients/${log.patientId}`}
                          className="tabular-nums"
                          style={{ color: 'var(--color-secondary)' }}
                        >
                          ({log.patientId})
                        </Link>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                      {log.staffMember} · {log.reason}
                    </div>
                  </div>
                  <div className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
                    {formatDateTimeShort(log.timestamp)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Incomplete Intake Alerts</h3>
                <p className="card-subtitle">Patients missing baseline information requiring follow-up</p>
              </div>
              <Link to="/queue?missing=1" className="btn btn-ghost btn-sm">
                Review all <ArrowRight size={14} />
              </Link>
            </div>
            <div>
              {patients
                .filter((p) => getMissingPatientFields(p).length > 0)
                .slice(0, 5)
                .map((p) => {
                  const missing = getMissingPatientFields(p);
                  return (
                    <div
                      key={p.id}
                      style={{
                        padding: '12px 18px',
                        borderBottom: '1px solid var(--color-border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '12px',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <Link
                          to={`/patients/${p.id}`}
                          className="tabular-nums"
                          style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--color-primary)' }}
                        >
                          {p.id}
                        </Link>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                          {missing.slice(0, 3).join(', ')}
                          {missing.length > 3 ? ` (+${missing.length - 3} more)` : ''}
                        </div>
                      </div>
                      <Link to={`/patients/${p.id}`} className="btn btn-outline btn-sm">
                        Update
                      </Link>
                    </div>
                  );
                })}
            </div>
          </section>
        )}
      </div>

      <CategoryEditModal
        patient={editingPatient}
        isOpen={Boolean(editingPatient)}
        onClose={() => setEditingPatient(null)}
        onSave={updateReviewCategory}
      />
    </div>
  );
}
