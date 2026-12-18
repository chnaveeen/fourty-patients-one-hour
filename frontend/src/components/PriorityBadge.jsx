import { REVIEW_CATEGORY_META, getPriorityMeta } from '../utils/clinicalHelpers';

/**
 * Displays the staff-assigned clinical priority or workflow category badge.
 * Never generated or assigned by AI.
 */
export default function PriorityBadge({ priority, category }) {
  if (priority !== undefined) {
    const meta = getPriorityMeta(priority);
    return (
      <span className={`badge ${meta.badgeClass}`} title={`Staff-assigned priority: ${meta.level}`}>
        <span className="badge-dot" aria-hidden="true" />
        {meta.shortLabel}
      </span>
    );
  }
  const meta = REVIEW_CATEGORY_META[category] || REVIEW_CATEGORY_META['Needs review'];
  return (
    <span className={`badge ${meta.badgeClass}`} title={meta.description}>
      <span className="badge-dot" aria-hidden="true" />
      {meta.label}
    </span>
  );
}
