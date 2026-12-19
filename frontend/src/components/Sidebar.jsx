import { NavLink } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileClock,
  FolderHeart,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { canViewAuditLogs, canViewStaff } from '../utils/permissions';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/queue', label: 'Patient Queue', icon: ClipboardList },
  { to: '/register', label: 'Register Patient', icon: UserPlus },
  { to: '/records', label: 'Patient Records', icon: FolderHeart },
  { to: '/ai-analysis', label: 'AI Patient Analysis', icon: Sparkles },
  { to: '/staff', label: 'Staff Management', icon: UserCheck, check: canViewStaff },
  { to: '/audit-logs', label: 'Audit Logs', icon: FileClock, check: canViewAuditLogs },
];

export default function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onRequestLogout,
}) {
  const { currentUser } = useApp();

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.check || item.check(currentUser?.role)
  );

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

        <nav className="sidebar-nav">
          {!collapsed && <div className="sidebar-section-label">Hospital Workflow</div>}
          {visibleNavItems.map((item) => {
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
            title="Sign out"
          >
            <LogOut size={16} aria-hidden="true" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
