import { useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import ConfirmDialog from './components/ConfirmDialog';
import LoadingSpinner from './components/LoadingSpinner';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import ToastContainer from './components/ToastContainer';
import { AppProvider } from './context/AppContext';
import { useApp } from './hooks/useApp';
import AIAnalysisPage from './pages/AIAnalysisPage';
import AuditLogsPage from './pages/AuditLogsPage';
import DashboardPage from './pages/DashboardPage';
import LoginPage from './pages/LoginPage';
import NotificationsPage from './pages/NotificationsPage';
import PatientDetailsPage from './pages/PatientDetailsPage';
import PatientMonitoringPage from './pages/PatientMonitoringPage';
import PatientQueuePage from './pages/PatientQueuePage';
import RegisterPatientPage from './pages/RegisterPatientPage';
import SettingsPage from './pages/SettingsPage';
import StaffManagementPage from './pages/StaffManagementPage';
import './App.css';

function getPageHeaderMeta(pathname) {
  if (pathname === '/') {
    return {
      title: 'Dashboard',
      subtitle: 'Live clinical operations overview',
    };
  }
  if (pathname.startsWith('/queue')) {
    return {
      title: 'Patient Queue',
      subtitle: 'Staff-assigned priority and active assessments',
    };
  }
  if (pathname.startsWith('/register')) {
    return {
      title: 'Register Patient',
      subtitle: 'Quick intake and automatic AI analysis',
    };
  }
  if (pathname.startsWith('/records') || pathname.startsWith('/monitoring')) {
    return {
      title: 'Patient Records',
      subtitle: 'Active patient records, vital signs, and observations',
    };
  }
  if (pathname.startsWith('/ai-analysis')) {
    return {
      title: 'AI Patient Analysis',
      subtitle: 'Automatic background summaries and missing information flags',
    };
  }
  if (pathname.startsWith('/patients/')) {
    return {
      title: 'Patient Details',
      subtitle: 'Clinical record, AI analysis, and priority assignment',
    };
  }
  if (pathname.startsWith('/notifications')) {
    return {
      title: 'Notifications',
      subtitle: 'Alerts, acknowledgements, and reassessment reminders',
    };
  }
  if (pathname.startsWith('/staff')) {
    return {
      title: 'Staff Management',
      subtitle: 'Staff accounts and active patient assignments',
    };
  }
  if (pathname.startsWith('/audit-logs')) {
    return {
      title: 'Audit Logs',
      subtitle: 'Administrative activity and compliance history',
    };
  }
  if (pathname.startsWith('/settings')) {
    return {
      title: 'Settings',
      subtitle: 'Display preferences and reassessment targets',
    };
  }
  return {
    title: 'Forty Patients, One Hour',
    subtitle: 'Casualty Operations Command Centre',
  };
}

function AppShell() {
  const {
    currentUser,
    isAuthenticated,
    authLoading,
    logout,
    dataError,
    refreshData,
  } = useApp();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  const pageMeta = getPageHeaderMeta(location.pathname);

  if (authLoading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--color-bg)',
        }}
      >
        <LoadingSpinner label="Loading casualty workspace..." size={26} />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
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
          {dataError && (
            <div className="alert alert--danger" style={{ marginBottom: '16px' }} role="alert">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ flex: 1 }}>
                <strong>Unable to load records:</strong> {dataError}
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={refreshData}>
                Retry
              </button>
            </div>
          )}

          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/queue" element={<PatientQueuePage />} />
            <Route path="/register" element={<RegisterPatientPage />} />
            <Route path="/records" element={<PatientMonitoringPage />} />
            <Route path="/monitoring" element={<Navigate to="/records" replace />} />
            <Route path="/ai-analysis" element={<AIAnalysisPage />} />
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
        onConfirm={logout}
        title="Sign Out"
        message={`End ${currentUser.name}'s current session and return to the sign-in screen?`}
        confirmLabel="Sign Out"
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
