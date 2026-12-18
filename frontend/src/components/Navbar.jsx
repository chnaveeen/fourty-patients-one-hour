import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Menu } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useClock } from '../hooks/useClock';
import NotificationPanel from './NotificationPanel';
import PriorityBadge from './PriorityBadge';
import SearchBar from './SearchBar';

export default function Navbar({ pageTitle, pageSubtitle, onOpenMobileMenu }) {
  const {
    patients,
    currentUser,
    notifications,
    unreadNotificationsCount,
    acknowledgeNotification,
    acknowledgeAllNotifications,
  } = useApp();
  const now = useClock(1000);
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const searchContainerRef = useRef(null);
  const notifContainerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return patients
      .filter(
        (p) =>
          p.id.toLowerCase().includes(q) ||
          (p.displayName || '').toLowerCase().includes(q) ||
          (p.chiefComplaint || '').toLowerCase().includes(q) ||
          (p.assignedStaff || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [patients, searchQuery]);

  const formattedTime = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const formattedDate = now.toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <header className="navbar">
      <div className="navbar-left">
        <button
          type="button"
          className="navbar-mobile-menu"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={20} />
        </button>

        <div className="navbar-title-wrap">
          <h1 className="navbar-title">{pageTitle}</h1>
          {pageSubtitle && <p className="navbar-subtitle">{pageSubtitle}</p>}
        </div>
      </div>

      <div className="navbar-right">
        <div className="navbar-search-wrap" ref={searchContainerRef}>
          <SearchBar
            value={searchQuery}
            onChange={(val) => {
              setSearchQuery(val);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            placeholder="Global patient search (ID, complaint, staff)..."
            ariaLabel="Global patient search"
          >
            {searchOpen && searchQuery.trim() && (
              <div className="search-dropdown" role="listbox" aria-label="Matching patients">
                {searchResults.length === 0 ? (
                  <div style={{ padding: '12px 14px', fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
                    No patients matched &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="search-dropdown-item"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                        navigate(`/patients/${p.id}`);
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--color-primary)' }} className="tabular-nums">
                          {p.id} · {p.displayName}{' '}
                          <span style={{ fontWeight: 500, color: 'var(--color-text-secondary)' }}>
                            ({p.age ?? '?'}y)
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: '0.78rem',
                            color: 'var(--color-text-secondary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {p.chiefComplaint || 'No chief complaint recorded'}
                        </div>
                      </div>
                      <PriorityBadge priority={p.clinicalPriority} />
                    </button>
                  ))
                )}
              </div>
            )}
          </SearchBar>
        </div>

        <div className="navbar-clock" aria-label="Current date and time">
          <span className="navbar-clock-time tabular-nums">{formattedTime}</span>
          <span className="navbar-clock-date">{formattedDate}</span>
        </div>

        <div className="popover-wrap" ref={notifContainerRef}>
          <button
            type="button"
            className="navbar-icon-btn"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label={`Notifications (${unreadNotificationsCount} unread)`}
            aria-expanded={notifOpen}
          >
            <Bell size={18} />
            {unreadNotificationsCount > 0 && (
              <span className="navbar-notif-badge tabular-nums">
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="notif-popover" role="region" aria-label="Notification dropdown">
              <NotificationPanel
                notifications={notifications}
                onAcknowledge={acknowledgeNotification}
                onAcknowledgeAll={acknowledgeAllNotifications}
                compact
                onItemNavigate={() => setNotifOpen(false)}
              />
            </div>
          )}
        </div>

        <div className="navbar-profile-chip" title={`${currentUser.name} · ${currentUser.role}`}>
          <div className="navbar-profile-avatar" aria-hidden="true">
            {currentUser.initials}
          </div>
          <div className="navbar-profile-meta">
            <span className="navbar-profile-name">{currentUser.name}</span>
            <span className="navbar-profile-role">{currentUser.role}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
