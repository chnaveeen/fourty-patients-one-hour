import { AlertTriangle } from 'lucide-react';
import {
  VITAL_DEFINITIONS,
  formatDateTimeShort,
  getMissingVitalsList,
  isVitalOutOfReference,
} from '../utils/clinicalHelpers';

/**
 * Displays latest vital sign readings.
 * Explicitly flags missing readings as "Not recorded" — never implies missing is normal.
 */
export default function VitalSignsCard({ latestVitals, title = 'Latest Vital Signs' }) {
  if (!latestVitals) {
    return (
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">{title}</h3>
          <span className="badge badge--warning">No readings recorded</span>
        </div>
        <div className="card-body">
          <div className="alert alert--warning">
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Missing baseline vital signs.</strong> No observations have been recorded for this patient. Unrecorded readings must not be interpreted as normal.
            </div>
          </div>
        </div>
      </div>
    );
  }

  const missingList = getMissingVitalsList(latestVitals);

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">{title}</h3>
          <p className="card-subtitle tabular-nums">
            Recorded {formatDateTimeShort(latestVitals.recordedAt)} by {latestVitals.recordedBy}
          </p>
        </div>
        {missingList.length > 0 ? (
          <span className="badge badge--warning">
            <AlertTriangle size={13} />
            {missingList.length} parameter{missingList.length > 1 ? 's' : ''} missing
          </span>
        ) : (
          <span className="badge badge--success">Complete vital set</span>
        )}
      </div>

      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {missingList.length > 0 && (
          <div className="alert alert--warning" style={{ padding: '10px 14px' }}>
            <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Incomplete vital set:</strong> {missingList.join(', ')} not recorded. Missing values are not normal.
            </div>
          </div>
        )}

        <div className="vitals-grid">
          {VITAL_DEFINITIONS.map((def) => {
            const val = latestVitals[def.key];
            const isMissing = val === null || val === undefined || val === '';
            const isFlagged = !isMissing && isVitalOutOfReference(def.key, val);

            return (
              <div
                key={def.key}
                className={`vital-tile ${
                  isMissing ? 'vital-tile--missing' : isFlagged ? 'vital-tile--flagged' : ''
                }`}
              >
                <div className="vital-tile-label">
                  <span>{def.label}</span>
                  {isMissing && (
                    <span style={{ color: '#B45309', fontWeight: 700 }}>Missing</span>
                  )}
                  {isFlagged && (
                    <span style={{ color: '#B91C1C', fontWeight: 700 }}>Out of ref.</span>
                  )}
                </div>
                <div className="vital-tile-value tabular-nums">
                  {isMissing ? (
                    <span style={{ fontSize: '0.95rem', color: '#92400E', fontWeight: 600 }}>
                      Not recorded
                    </span>
                  ) : (
                    <>
                      {val}
                      <span className="vital-tile-unit">{def.unit}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '16px',
            paddingTop: '8px',
            borderTop: '1px solid var(--color-border)',
            fontSize: '0.84rem',
          }}
        >
          <div>
            <span style={{ color: 'var(--color-text-secondary)' }}>Pain score (0–10): </span>
            <strong className="tabular-nums">
              {latestVitals.painScore !== null && latestVitals.painScore !== undefined
                ? `${latestVitals.painScore}/10`
                : 'Not recorded'}
            </strong>
          </div>
          <div>
            <span style={{ color: 'var(--color-text-secondary)' }}>Consciousness (AVPU): </span>
            <strong>{latestVitals.consciousness || 'Not assessed'}</strong>
          </div>
          {latestVitals.notes && (
            <div style={{ flexBasis: '100%', color: 'var(--color-text-secondary)' }}>
              <span>Note: </span>
              <span style={{ color: 'var(--color-text-primary)' }}>{latestVitals.notes}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
