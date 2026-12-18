import { AlertOctagon, AlertTriangle, ClipboardList, Clock, Info } from 'lucide-react';
import { getAIWarningMeta } from '../utils/clinicalHelpers';

/**
 * Accessible AI Emergency Warning Category badge combining icon + readable text label.
 * Explicitly represents AI information warnings, never confirmed clinical triage levels.
 */
export default function AIWarningBadge({ category, compact = false }) {
  const effectiveCategory = category || 'AI Analysis Pending/Failed';
  const meta = getAIWarningMeta(effectiveCategory);

  let Icon = Clock;
  if (effectiveCategory === 'Potential Emergency Warning') Icon = AlertOctagon;
  else if (effectiveCategory === 'Urgent Staff Review Suggested') Icon = AlertTriangle;
  else if (effectiveCategory === 'Additional Assessment Required') Icon = ClipboardList;
  else if (effectiveCategory === 'No AI Warning Identified') Icon = Info;

  return (
    <span
      className={`badge ${meta.badgeClass}`}
      title={meta.description}
      style={{
        whiteSpace: 'normal',
        lineHeight: 1.25,
        textAlign: 'left',
        fontSize: compact ? '0.73rem' : '0.78rem',
      }}
    >
      <Icon size={compact ? 12 : 14} aria-hidden="true" style={{ flexShrink: 0 }} />
      <span>{meta.label}</span>
    </span>
  );
}
