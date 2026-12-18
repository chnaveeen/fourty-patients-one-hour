import { Link } from 'react-router-dom';
import { AlertTriangle, Bell, Check, CheckCheck, Info } from 'lucide-react';
import { formatRelativeMinutes } from '../utils/clinicalHelpers';

export default function NotificationPanel({
  notifications,
  onAcknowledge,
  onAcknowledgeAll,
  compact = false,
  onItemNavigate,
}) {
  const unreadCount = notifications.filter((n) => !n.acknowledged).length;

  const getSeverityBadge = (severity) => {
    if (severity === 'high') {
      return (
        <span className="badge badge--danger" style={{ fontSize: '0.7rem', padding: '2px 8px' }}>
          <AlertTriangle size={12} /> High attention
        </span>
      );
    }
    if (severity === 'medium') {
      return (
        <span className="badge badge--warning" style={{ fontSize: '0.7rem', padding: '2px 8px' }}>
          <Bell size={12} /> Follow-up
        </span>
      );
    }
    return (
      <span className="badge badge--neutral" style={{ fontSize: '0.7rem', padding: '2px 8px' }}>
        <Info size={12} /> Info
      </span>
    );
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: compact ? '12px 16px' : '14px 20px',
          borderBottom: '1px solid var(--color-border)',
          background: 'var(--color-surface-muted)',
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: 'var(--color-primary)' }}>
            Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
            Operational alerts & reassessment reminders
          </div>
        </div>
        {unreadCount > 0 && onAcknowledgeAll && (
          <button type="button" className="btn btn-outline btn-sm" onClick={onAcknowledgeAll}>
            <CheckCheck size={14} />
            Acknowledge all
          </button>
        )}
      </div>

      <div style={{ maxHeight: compact ? '340px' : 'none', overflowY: compact ? 'auto' : 'visible' }}>
        {notifications.length === 0 ? (
          <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            No notifications recorded in this session.
          </div>
        ) : (
          notifications.map((notif) => (
            <div
              key={notif.id}
              style={{
                padding: compact ? '12px 16px' : '14px 20px',
                borderBottom: '1px solid var(--color-border)',
                backgroundColor: notif.acknowledged ? 'var(--color-surface)' : '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {!notif.acknowledged && (
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--color-secondary)',
                        flexShrink: 0,
                      }}
                      aria-label="Unread"
                    />
                  )}
                  <span style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--color-primary)' }}>
                    {notif.title}
                  </span>
                </div>
                {getSeverityBadge(notif.severity)}
              </div>

              <p style={{ margin: 0, fontSize: '0.825rem', color: 'var(--color-text-secondary)' }}>
                {notif.message}
              </p>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginTop: '2px', flexWrap: 'wrap' }}>
                <span className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                  {formatRelativeMinutes(notif.createdAt)}
                  {notif.acknowledged && notif.acknowledgedBy
                    ? ` · Acknowledged by ${notif.acknowledgedBy}`
                    : ''}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {notif.patientId && notif.patientId !== 'SYSTEM' && (
                    <Link
                      to={`/patients/${notif.patientId}`}
                      onClick={onItemNavigate}
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--color-secondary)', padding: '4px 8px' }}
                    >
                      Open {notif.patientId}
                    </Link>
                  )}
                  {!notif.acknowledged && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => onAcknowledge(notif.id)}
                      style={{ padding: '4px 10px' }}
                    >
                      <Check size={13} />
                      Acknowledge
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {compact && (
        <div
          style={{
            padding: '10px 16px',
            borderTop: '1px solid var(--color-border)',
            background: 'var(--color-surface-muted)',
            textAlign: 'center',
          }}
        >
          <Link
            to="/notifications"
            onClick={onItemNavigate}
            style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-secondary)' }}
          >
            Open Notification Centre →
          </Link>
        </div>
      )}
    </div>
  );
}
