import { Loader2 } from 'lucide-react';

export default function LoadingSpinner({ label = 'Loading clinical data...', size = 22 }) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '10px',
        padding: '28px 16px',
        color: 'var(--color-text-secondary)',
        fontSize: '0.875rem',
      }}
    >
      <Loader2 size={size} className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
