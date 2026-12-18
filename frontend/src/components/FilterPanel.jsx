import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { REVIEW_CATEGORIES } from '../utils/clinicalHelpers';

export default function FilterPanel({
  filters,
  onChange,
  onReset,
  staffOptions = [],
}) {
  const hasActive =
    filters.category !== 'ALL' ||
    filters.reassessment !== 'ALL' ||
    filters.missingOnly ||
    filters.staff !== 'ALL';

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '10px',
        padding: '12px 16px',
        backgroundColor: 'var(--color-surface-muted)',
        borderBottom: '1px solid var(--color-border)',
      }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          fontSize: '0.8125rem',
          fontWeight: 600,
          color: 'var(--color-text-secondary)',
          marginRight: '4px',
        }}
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
        Filters
      </span>

      <select
        className="form-select"
        aria-label="Filter by staff review category"
        value={filters.category}
        onChange={(e) => onChange({ ...filters, category: e.target.value })}
        style={{ width: 'auto', minWidth: '175px', padding: '7px 10px', fontSize: '0.84rem' }}
      >
        <option value="ALL">All review categories</option>
        {Object.values(REVIEW_CATEGORIES).map((cat) => (
          <option key={cat} value={cat}>
            {cat}
          </option>
        ))}
      </select>

      <select
        className="form-select"
        aria-label="Filter by reassessment status"
        value={filters.reassessment}
        onChange={(e) => onChange({ ...filters, reassessment: e.target.value })}
        style={{ width: 'auto', minWidth: '175px', padding: '7px 10px', fontSize: '0.84rem' }}
      >
        <option value="ALL">All reassessment states</option>
        <option value="overdue">Overdue reassessment</option>
        <option value="due_soon">Due soon (≤10m)</option>
        <option value="on_track">On track</option>
      </select>

      <select
        className="form-select"
        aria-label="Filter by assigned staff"
        value={filters.staff}
        onChange={(e) => onChange({ ...filters, staff: e.target.value })}
        style={{ width: 'auto', minWidth: '175px', padding: '7px 10px', fontSize: '0.84rem' }}
      >
        <option value="ALL">All assigned staff</option>
        <option value="UNASSIGNED">Unassigned only</option>
        {staffOptions.map((s) => (
          <option key={s.id} value={s.name}>
            {s.name}
          </option>
        ))}
      </select>

      <label
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '7px',
          fontSize: '0.84rem',
          fontWeight: 500,
          color: 'var(--color-text-primary)',
          padding: '6px 10px',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--color-border)',
          backgroundColor: 'var(--color-surface)',
          cursor: 'pointer',
        }}
      >
        <input
          type="checkbox"
          checked={filters.missingOnly}
          onChange={(e) => onChange({ ...filters, missingOnly: e.target.checked })}
        />
        Incomplete records only
      </label>

      {hasActive && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}>
          <RotateCcw size={14} />
          Reset
        </button>
      )}
    </div>
  );
}
