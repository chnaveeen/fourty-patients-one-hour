import { useMemo, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import NotificationPanel from '../components/NotificationPanel';
import { useApp } from '../hooks/useApp';

export default function NotificationsPage() {
  const {
    notifications,
    unreadNotificationsCount,
    acknowledgeNotification,
    acknowledgeAllNotifications,
  } = useApp();

  const [tab, setTab] = useState('all'); // 'all' | 'unread' | 'acknowledged'

  const filteredNotifications = useMemo(() => {
    if (tab === 'unread') return notifications.filter((n) => !n.acknowledged);
    if (tab === 'acknowledged') return notifications.filter((n) => n.acknowledged);
    return notifications;
  }, [notifications, tab]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Notification Centre</h2>
          <p className="page-description">
            Operational alerts for overdue reassessments, flagged vital parameters, and incomplete patient records.
          </p>
        </div>

        <div className="page-actions">
          {unreadNotificationsCount > 0 && (
            <button type="button" className="btn btn-primary" onClick={acknowledgeAllNotifications}>
              <CheckCheck size={16} />
              Acknowledge All ({unreadNotificationsCount})
            </button>
          )}
        </div>
      </div>

      <div className="tabs-bar" role="tablist" aria-label="Notification filters">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'all'}
          className={`tab-btn ${tab === 'all' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('all')}
        >
          <Bell size={15} />
          All history ({notifications.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'unread'}
          className={`tab-btn ${tab === 'unread' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('unread')}
        >
          Unread ({unreadNotificationsCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'acknowledged'}
          className={`tab-btn ${tab === 'acknowledged' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('acknowledged')}
        >
          Acknowledged ({notifications.length - unreadNotificationsCount})
        </button>
      </div>

      <section className="card" style={{ overflow: 'hidden' }}>
        <NotificationPanel
          notifications={filteredNotifications}
          onAcknowledge={acknowledgeNotification}
        />
      </section>
    </div>
  );
}
