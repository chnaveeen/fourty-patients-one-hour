import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import AIWarningBadge from '../components/AIWarningBadge';
import EmptyState from '../components/EmptyState';
import { useApp } from '../hooks/useApp';
import {
  formatDateTimeShort,
  getMissingPatientFields,
  getPriorityMeta,
} from '../utils/clinicalHelpers';

function AIStatusBadge({ status }) {
  if (status === 'Completed') {
    return (
      <span className="badge badge--success">
        <CheckCircle2 size={13} />
        Completed
      </span>
    );
  }
  if (status === 'Failed') {
    return (
      <span className="badge badge--danger">
        <AlertTriangle size={13} />
        Temporarily unavailable
      </span>
    );
  }
  if (status === 'Processing') {
    return (
      <span className="badge badge--routine">
        <Clock size={13} />
        In progress
      </span>
    );
  }
  return (
    <span className="badge badge--warning">
      <Clock size={13} />
      Pending
    </span>
  );
}

export default function AIAnalysisPage() {
  const { patients, retryPatientAIAnalysis } = useApp();
  const [filter, setFilter] = useState('ALL');
  const [retryingId, setRetryingId] = useState(null);

  const stats = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let failed = 0;
    let flagged = 0;
    patients.forEach((p) => {
      if (p.aiStatus === 'Completed') completed += 1;
      else if (p.aiStatus === 'Failed') failed += 1;
      else inProgress += 1;
      if ((p.aiFlags || p.aiSummary?.aiFlags || []).length > 0) flagged += 1;
    });
    return { completed, inProgress, failed, flagged };
  }, [patients]);

  const filtered = useMemo(() => {
    return patients.filter((p) => {
      if (filter === 'FLAGGED') {
        return (p.aiFlags || p.aiSummary?.aiFlags || []).length > 0;
      }
      if (filter === 'PENDING') {
        return p.aiStatus === 'Pending' || p.aiStatus === 'Processing';
      }
      if (filter === 'FAILED') {
        return p.aiStatus === 'Failed';
      }
      return true;
    });
  }, [patients, filter]);

  const handleRetry = async (patientId) => {
    setRetryingId(patientId);
    try {
      await retryPatientAIAnalysis(patientId);
    } catch {
      // Handled gracefully in AppContext toast
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">AI Patient Analysis</h2>
          <p className="page-description">
            Automatic background intake summaries, missing information alerts, and documented observation flags awaiting clinical verification.
          </p>
        </div>
      </div>

      <div className="alert alert--info" style={{ marginBottom: '18px' }}>
        <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <span>
          <strong>Clinical Safety Notice:</strong> Gemini automatically analyses documented records in the background after registration or updates. AI outputs assist documentation only and never diagnose, prescribe, or assign clinical priority.
        </span>
      </div>

      <div className="filter-pills" role="tablist" aria-label="Filter AI analysis records">
        {[
          { key: 'ALL', label: `All Patients (${patients.length})` },
          { key: 'FLAGGED', label: `AI Flags (${stats.flagged})` },
          { key: 'PENDING', label: `In Progress (${stats.inProgress})` },
          { key: 'FAILED', label: `Unavailable (${stats.failed})` },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={filter === item.key}
            className={`filter-pill ${filter === item.key ? 'filter-pill--active' : ''}`}
            onClick={() => setFilter(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Sparkles}
            title="No matching AI analyses"
            description="Adjust your filter or register a new patient to trigger automatic background intake analysis."
            actionLabel={filter !== 'ALL' ? 'Show all patients' : undefined}
            onAction={filter !== 'ALL' ? () => setFilter('ALL') : undefined}
          />
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {filtered.map((patient) => {
            const flags = patient.aiFlags || patient.aiSummary?.aiFlags || [];
            const missing = getMissingPatientFields(patient);
            const pMeta = getPriorityMeta(patient.clinicalPriority);
            const summary = patient.aiSummary;

            return (
              <article key={patient.id} className="card">
                <div className="card-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <Link
                      to={`/patients/${patient.id}`}
                      className="tabular-nums"
                      style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-primary)' }}
                    >
                      {patient.id} · {patient.displayName}
                    </Link>
                    <AIWarningBadge category={patient.aiWarningCategory} compact />
                    <AIStatusBadge status={patient.aiStatus} />
                    <span className={`badge ${pMeta.badgeClass}`}>
                      <span className="badge-dot" />
                      {pMeta.shortLabel}
                    </span>
                  </div>

                  {summary?.updatedAt && (
                    <span className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                      Updated {formatDateTimeShort(summary.updatedAt)}
                    </span>
                  )}
                </div>

                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {patient.aiWarningReason && (
                    <div style={{ fontSize: '0.86rem', color: 'var(--color-primary)', fontWeight: 500 }}>
                      <strong>Warning basis:</strong> {patient.aiWarningReason}
                    </div>
                  )}

                  {patient.aiStatus === 'Failed' ? (
                    <div className="alert alert--warning" role="status">
                      <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div style={{ flex: 1 }}>
                        AI analysis is temporarily unavailable. Staff can continue patient assessment.
                      </div>
                    </div>
                  ) : patient.aiStatus === 'Pending' || patient.aiStatus === 'Processing' ? (
                    <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--color-text-secondary)' }}>
                      Background analysis is running automatically. Patient assessment and registration workflows continue without delay.
                    </p>
                  ) : (
                    <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--color-text-primary)', lineHeight: 1.55 }}>
                      {summary?.summaryText || 'Summary ready in patient record.'}
                    </p>
                  )}

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                    {flags.length > 0 && (
                      <span className="badge badge--warning">
                        <Flag size={13} />
                        {flags.length} AI flag{flags.length > 1 ? 's' : ''}: {flags[0]}
                      </span>
                    )}
                    {missing.length > 0 && (
                      <span className="badge badge--neutral">
                        {missing.length} missing item{missing.length > 1 ? 's' : ''}
                      </span>
                    )}
                    {summary?.isApproved ? (
                      <span className="badge badge--success">Staff Approved</span>
                    ) : summary && patient.aiStatus === 'Completed' ? (
                      <span className="badge badge--neutral">Awaiting Doctor Approval</span>
                    ) : null}
                  </div>

                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {patient.aiStatus === 'Failed' && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={retryingId === patient.id}
                        onClick={() => handleRetry(patient.id)}
                      >
                        <RefreshCw size={15} />
                        {retryingId === patient.id ? 'Retrying...' : 'Retry AI Analysis'}
                      </button>
                    )}
                    <Link to={`/patients/${patient.id}`} className="btn btn-secondary">
                      <Eye size={15} />
                      View Patient &amp; Review
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
