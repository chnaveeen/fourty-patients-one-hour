import { useState } from 'react';
import { RotateCcw, ShieldAlert, Sliders } from 'lucide-react';
import ConfirmDialog from '../components/ConfirmDialog';
import { useApp } from '../hooks/useApp';
import { getApiConnectionInfo } from '../services/apiClient';

export default function SettingsPage() {
  const {
    staffList,
    currentUser,
    setCurrentUser,
    preferences,
    setPreferences,
    resetDemoData,
  } = useApp();
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const apiInfo = getApiConnectionInfo();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="page-title">Command Centre Settings</h2>
          <p className="page-description">
            Configure display density, reassessment surveillance targets, and prototype demonstration controls.
          </p>
        </div>
      </div>

      <div className="alert alert--info">
        <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Environment Status:</strong> {apiInfo.statusLabel}. Target API adapter configured for <code>{apiInfo.baseUrl}</code> when backend services are enabled in subsequent phases.
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Sliders size={18} color="#0D9488" />
              Workstation Preferences
            </h3>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-field">
              <label className="form-label" htmlFor="set-persona">
                Active demonstration staff profile
              </label>
              <select
                id="set-persona"
                className="form-select"
                value={currentUser.id}
                onChange={(e) => {
                  const found = staffList.find((s) => s.id === e.target.value);
                  if (found) setCurrentUser(found);
                }}
              >
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {s.role}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-density">
                Queue table row density
              </label>
              <select
                id="set-density"
                className="form-select"
                value={preferences.tableDensity}
                onChange={(e) =>
                  setPreferences((prev) => ({ ...prev, tableDensity: e.target.value }))
                }
              >
                <option value="comfortable">Comfortable (recommended for busy screens)</option>
                <option value="compact">Compact (high-volume view)</option>
              </select>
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

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Synthetic Demonstration Data</h3>
            <p className="card-subtitle">
              Restore the initial 10-case synthetic dataset, notifications, and audit log history.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setConfirmResetOpen(true)}
          >
            <RotateCcw size={16} />
            Reset Demo Dataset
          </button>
        </div>
      </section>

      <ConfirmDialog
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        onConfirm={resetDemoData}
        title="Reset Synthetic Demonstration Dataset?"
        message="This will clear any patients, vital readings, reassessments, and audit entries added during this browser session and restore the initial synthetic dataset."
        confirmLabel="Reset Demo Data"
      />
    </div>
  );
}
