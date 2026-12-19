import { Sliders, UserCheck } from 'lucide-react';
import { useApp } from '../hooks/useApp';

export default function SettingsPage() {
  const { currentUser, preferences, setPreferences } = useApp();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="page-title">Settings</h2>
          <p className="page-description">
            Manage display density, reassessment intervals, and staff profile preferences.
          </p>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Sliders size={18} color="#2563EB" />
              Display Preferences
            </h3>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-field">
              <label className="form-label" htmlFor="set-density">
                Patient queue row density
              </label>
              <select
                id="set-density"
                className="form-select"
                value={preferences.tableDensity}
                onChange={(e) =>
                  setPreferences((prev) => ({ ...prev, tableDensity: e.target.value }))
                }
              >
                <option value="comfortable">Comfortable (recommended for clinical screens)</option>
                <option value="compact">Compact (high-volume view)</option>
              </select>
            </div>

            <div
              style={{
                padding: '14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--color-surface-muted)',
                border: '1px solid var(--color-border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.875rem', marginBottom: '6px', color: 'var(--color-primary)' }}>
                <UserCheck size={16} color="#2563EB" />
                Signed-In Staff Profile
              </div>
              <div style={{ fontSize: '0.875rem', color: 'var(--color-text-primary)', fontWeight: 600 }}>
                {currentUser?.name}
              </div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                Role: {currentUser?.role} · Username: {currentUser?.username}
              </div>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h3 className="card-title">Reassessment Interval Targets (Minutes)</h3>
          </div>
          <div className="card-body form-grid">
            {Object.entries(preferences.reassessIntervals).map(([cat, mins]) => (
              <div className="form-field" key={cat}>
                <label className="form-label" htmlFor={`interval-${cat}`}>
                  {cat}
                </label>
                <input
                  id={`interval-${cat}`}
                  type="number"
                  min="5"
                  max="180"
                  className="form-input tabular-nums"
                  value={mins}
                  onChange={(e) => {
                    const val = Math.max(5, Number(e.target.value) || 15);
                    setPreferences((prev) => ({
                      ...prev,
                      reassessIntervals: {
                        ...prev.reassessIntervals,
                        [cat]: val,
                      },
                    }));
                  }}
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
