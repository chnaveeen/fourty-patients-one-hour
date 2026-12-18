import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp } from '../hooks/useApp';

export default function ToastContainer() {
  const { toasts, dismissToast } = useApp();

  if (!toasts.length) return null;

  const iconMap = {
    success: <CheckCircle2 size={18} color="#0D9488" />,
    error: <XCircle size={18} color="#DC2626" />,
    warning: <AlertTriangle size={18} color="#D97706" />,
    info: <Info size={18} color="#2563EB" />,
  };

  return (
    <div className="toast-container" aria-live="polite" aria-label="Status notifications">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast-item toast-item--${toast.type || 'info'}`} role="status">
          <div style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true">
            {iconMap[toast.type] || iconMap.info}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--color-primary)' }}>
              {toast.title}
            </div>
            {toast.message && (
              <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                {toast.message}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              padding: '2px',
            }}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
