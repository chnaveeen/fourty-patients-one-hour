import { NavLink } from 'react-router-dom';
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileClock,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../hooks/useApp';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/queue', label: 'Patient Queue', icon: ClipboardList },
  { to: '/register', label: 'Register Patient', icon: UserPlus },
  { to: '/monitoring', label: 'Patient Monitoring', icon: Activity },
  { to: '/notifications', label: 'Notifications', icon: Bell, showUnread: true },
  { to: '/staff', label: 'Staff Management', icon: UserCheck },
  { to: '/audit-logs', label: 'Audit Logs', icon: FileClock },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onRequestLogout,
}) {
  const { currentUser, unreadNotificationsCount } = useApp();

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`sidebar ${collapsed ? 'sidebar--collapsed' : ''} ${
          mobileOpen ? 'sidebar--mobile-open' : ''
        }`}
        aria-label="Primary clinical navigation"
      >
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <div className="sidebar-logo" aria-hidden="true">
              <ShieldCheck size={21} />
            </div>
            {!collapsed && (
              <div className="sidebar-brand-text">
                <span className="sidebar-brand-title">40 Patients · 1 Hour</span>
                <span className="sidebar-brand-sub">Casualty Command Centre</span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={mobileOpen ? onCloseMobile : onToggleCollapse}
            aria-label={
              mobileOpen
                ? 'Close navigation menu'
                : collapsed
                  ? 'Expand sidebar'
                  : 'Collapse sidebar'
            }
          >
            {mobileOpen ? (
              <X size={16} />
            ) : collapsed ? (
              <ChevronRight size={16} />
            ) : (
              <ChevronLeft size={16} />
            )}
          </button>
        </div>

        {!collapsed && (
          <div className="sidebar-demo-pill" title="Prototype UI using synthetic demonstration records">
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                backgroundColor: '#2DD4BF',
                flexShrink: 0,
              }}
            />
            <span>Synthetic Demo Mode</span>
          </div>
        )}

        <nav className="sidebar-nav">
          {!collapsed && <div className="sidebar-section-label">Operations</div>}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onCloseMobile}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? 'sidebar-link--active' : ''}`
                }
                title={collapsed ? item.label : undefined}
              >
                <Icon size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                {!collapsed && <span>{item.label}</span>}
                {item.showUnread && unreadNotificationsCount > 0 && (
                  <span
                    className="sidebar-link-badge tabular-nums"
                    style={
                      collapsed
                        ? { position: 'absolute', top: '6px', right: '8px', minWidth: '17px', height: '17px', fontSize: '0.65rem' }
                        : undefined
                    }
                  >
                    {unreadNotificationsCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user" title={`${currentUser.name} (${currentUser.role})`}>
            <div className="sidebar-avatar" aria-hidden="true">
              {currentUser.initials}
            </div>
            {!collapsed && (
              <div className="sidebar-user-info">
                <div className="sidebar-user-name">{currentUser.name}</div>
                <div className="sidebar-user-role">{currentUser.role}</div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="sidebar-logout-btn"
            onClick={onRequestLogout}
            title="Logout / Lock workstation"
          >
            <LogOut size={16} aria-hidden="true" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
