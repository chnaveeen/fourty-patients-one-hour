import { Inbox } from 'lucide-react';

export default function EmptyState({
  icon: Icon = Inbox,
  title = 'No matching records',
  description = 'Try adjusting your search or filter criteria.',
  actionLabel,
  onAction,
}) {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: '44px 20px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '10px',
      }}
    >
      <div
        style={{
          width: '48px',
          height: '48px',
          borderRadius: '12px',
          backgroundColor: 'var(--color-surface-muted)',
          border: '1px solid var(--color-border)',
          color: 'var(--color-text-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        aria-hidden="true"
      >
        <Icon size={22} />
      </div>
      <div style={{ fontWeight: 600, fontSize: '1rem', color: 'var(--color-primary)' }}>
        {title}
      </div>
      <p style={{ margin: 0, maxWidth: '420px', fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>
        {description}
      </p>
      {actionLabel && onAction && (
        <button type="button" className="btn btn-outline btn-sm" onClick={onAction} style={{ marginTop: '6px' }}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
