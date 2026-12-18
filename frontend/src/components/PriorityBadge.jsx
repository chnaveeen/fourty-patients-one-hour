import { REVIEW_CATEGORY_META } from '../utils/clinicalHelpers';

/**
 * Displays the workflow staff review category badge.
 * Note: Workflow label only — not a clinically validated triage classification.
 */
export default function PriorityBadge({ category }) {
  const meta = REVIEW_CATEGORY_META[category] || REVIEW_CATEGORY_META['Needs review'];
  return (
    <span className={`badge ${meta.badgeClass}`} title={meta.description}>
      <span className="badge-dot" aria-hidden="true" />
      {meta.label}
    </span>
  );
}
