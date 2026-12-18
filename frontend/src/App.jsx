import { useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { Info, Lock, ShieldCheck } from 'lucide-react';
import ConfirmDialog from './components/ConfirmDialog';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import ToastContainer from './components/ToastContainer';
import { AppProvider } from './context/AppContext';
import { useApp } from './hooks/useApp';
import AuditLogsPage from './pages/AuditLogsPage';
import DashboardPage from './pages/DashboardPage';
import NotificationsPage from './pages/NotificationsPage';
import PatientDetailsPage from './pages/PatientDetailsPage';
import PatientMonitoringPage from './pages/PatientMonitoringPage';
import PatientQueuePage from './pages/PatientQueuePage';
import RegisterPatientPage from './pages/RegisterPatientPage';
import SettingsPage from './pages/SettingsPage';
import StaffManagementPage from './pages/StaffManagementPage';
import { getApiConnectionInfo } from './services/apiClient';
import './App.css';

function getPageHeaderMeta(pathname) {
  if (pathname === '/') {
    return {
      title: 'Dashboard',
      subtitle: 'Casualty operations command centre',
    };
  }
  if (pathname.startsWith('/queue')) {
    return {
      title: 'Patient Queue',
      subtitle: 'Active arrivals, workflow review labels, and missing field flags',
    };
  }
  if (pathname.startsWith('/register')) {
    return {
      title: 'Register Patient',
      subtitle: 'Structured intake & rapid partial registration',
    };
  }
  if (pathname.startsWith('/monitoring')) {
    return {
      title: 'Patient Monitoring',
      subtitle: 'Reassessment timers & baseline vital sign completeness',
    };
  }
  if (pathname.startsWith('/patients/')) {
    return {
      title: 'Patient Details',
      subtitle: 'Structured chart, vitals telemetry, AI intake notes & audit log',
    };
  }
  if (pathname.startsWith('/notifications')) {
    return {
      title: 'Notifications',
      subtitle: 'Alerts, acknowledgements, and operational reminders',
    };
  }
  if (pathname.startsWith('/staff')) {
    return {
      title: 'Staff Management',
      subtitle: 'Active shift roster and patient allocations',
    };
  }
  if (pathname.startsWith('/audit-logs')) {
    return {
      title: 'Audit Logs',
      subtitle: 'Chronological operational change record',
    };
  }
  if (pathname.startsWith('/settings')) {
    return {
      title: 'Settings',
      subtitle: 'Workstation preferences & prototype controls',
    };
  }
  return {
    title: 'Forty Patients, One Hour',
    subtitle: 'Casualty Operations Command Centre',
  };
}

function AppShell() {
  const { currentUser, sessionLocked, setSessionLocked } = useApp();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  const pageMeta = getPageHeaderMeta(location.pathname);
  const apiInfo = getApiConnectionInfo();

  if (sessionLocked) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          backgroundColor: 'var(--color-bg)',
        }}
      >
        <div className="card" style={{ maxWidth: '420px', width: '100%', padding: '28px', textAlign: 'center' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: 'var(--color-primary)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '14px',
            }}
          >
            <Lock size={22} />
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: '1.25rem', color: 'var(--color-primary)' }}>
            Workstation Session Locked
          </h1>
          <p style={{ margin: '0 0 20px', fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>
            Signed out of prototype demo session ({currentUser.name}). Resume to return to the Casualty Command Centre.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => setSessionLocked(false)}
          >
            <ShieldCheck size={16} />
            Resume Demonstration Session
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'app-shell--collapsed' : ''}`}>
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onRequestLogout={() => setLogoutModalOpen(true)}
      />

      <div className="app-main">
        <Navbar
          pageTitle={pageMeta.title}
          pageSubtitle={pageMeta.subtitle}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="app-content">
          <div className="demo-banner" role="note" aria-label="Prototype mode notice">
            <div className="demo-banner-left">
              <Info size={16} style={{ flexShrink: 0 }} />
              <span>
                <strong>{apiInfo.statusLabel}</strong> — All patient cases, vitals, and AI notes shown here are synthetic demonstration data.
              </span>
            </div>
          </div>

          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/queue" element={<PatientQueuePage />} />
            <Route path="/register" element={<RegisterPatientPage />} />
            <Route path="/monitoring" element={<PatientMonitoringPage />} />
            <Route path="/patients/:id" element={<PatientDetailsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/staff" element={<StaffManagementPage />} />
            <Route path="/audit-logs" element={<AuditLogsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      <ConfirmDialog
        isOpen={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        onConfirm={() => setSessionLocked(true)}
        title="Lock Workstation Session?"
        message={`Sign out of ${currentUser.name}'s demonstration session and lock the command centre view?`}
        confirmLabel="Lock & Logout"
        variant="danger"
      />

      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </BrowserRouter>
  );
}
