export default function StatCard({
  label,
  value,
  helper,
  icon: Icon,
  tone = 'navy',
  onClick,
}) {
  const toneStyles = {
    navy: { bg: '#E8EEF5', color: '#142B45' },
    teal: { bg: '#E6F6F4', color: '#0D9488' },
    red: { bg: '#FEF2F2', color: '#DC2626' },
    orange: { bg: '#FFF7ED', color: '#EA580C' },
    amber: { bg: '#FFFBEB', color: '#D97706' },
    blue: { bg: '#EFF6FF', color: '#2563EB' },
  };
  const palette = toneStyles[tone] || toneStyles.navy;

  const content = (
    <>
      <div className="stat-card-top">
        <span className="stat-card-label">{label}</span>
        {Icon && (
          <span
            className="stat-card-icon"
            style={{ backgroundColor: palette.bg, color: palette.color }}
            aria-hidden="true"
          >
            <Icon size={18} />
          </span>
        )}
      </div>
      <div className="stat-card-value tabular-nums">{value}</div>
      {helper && <div className="stat-card-helper">{helper}</div>}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className="stat-card stat-card--clickable" onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className="stat-card">{content}</div>;
}
