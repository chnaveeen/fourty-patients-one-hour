import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { formatDateTimeShort, getMissingPatientFields } from '../utils/clinicalHelpers';

export default function AISummaryPanel({
  patient,
  onGenerate,
  onConfirmReview,
}) {
  const [confirmNote, setConfirmNote] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  const missingFields = getMissingPatientFields(patient);
  const summary = patient.aiSummary;

  const handleGenerate = () => {
    setIsGenerating(true);
    setTimeout(() => {
      onGenerate(patient.id);
      setIsGenerating(false);
    }, 350);
  };

  const handleConfirm = (e) => {
    e.preventDefault();
    onConfirmReview(patient.id, confirmNote.trim() || 'Reviewed and confirmed by staff');
    setConfirmNote('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Mandatory Clinical Safety Notice */}
      <div className="alert alert--info">
        <ShieldAlert size={19} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Clinical Safety Notice:</strong> Gemini AI summaries are administrative intake aids generated in <strong>Prototype Synthetic Demo Mode</strong>. They are <strong>not diagnoses</strong>, clinical decisions, or autonomous clinical recommendations. All intake summaries require direct staff verification.
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h3 className="card-title">
                <Sparkles size={18} color="#0D9488" />
                Gemini Intake Summary
              </h3>
              <span className="badge badge--neutral" style={{ fontSize: '0.72rem' }}>
                AI-Generated Content · Prototype Demo
              </span>
            </div>
            <p className="card-subtitle">
              Summarises documented intake notes and surfaces missing record fields for rapid review.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleGenerate}
            disabled={isGenerating}
          >
            <RefreshCw size={15} className={isGenerating ? 'spinner' : ''} />
            {summary ? 'Regenerate Summary' : 'Generate Summary'}
          </button>
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Missing Information Highlight */}
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 'var(--radius-md)',
              border: `1px solid ${missingFields.length > 0 ? 'var(--color-warning-border)' : 'var(--color-success-border)'}`,
              backgroundColor: missingFields.length > 0 ? 'var(--color-warning-bg)' : 'var(--color-success-bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.875rem', marginBottom: '6px' }}>
              {missingFields.length > 0 ? (
                <>
                  <AlertTriangle size={16} color="#B45309" />
                  <span style={{ color: '#92400E' }}>
                    Missing Information Detected ({missingFields.length} item{missingFields.length > 1 ? 's' : ''})
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={16} color="#0F766E" />
                  <span style={{ color: '#0F766E' }}>No missing baseline intake fields</span>
                </>
              )}
            </div>
            {missingFields.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '0.84rem', color: '#92400E' }}>
                {missingFields.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: 0, fontSize: '0.84rem', color: '#0F766E' }}>
                Demographics, allergy/medication assessments, and baseline vital parameters are recorded.
              </p>
            )}
          </div>

          {/* Structured Intake Notes & AI Output */}
          {!summary ? (
            <div
              style={{
                padding: '28px 20px',
                borderRadius: 'var(--radius-md)',
                border: '1px dashed var(--color-border-strong)',
                textAlign: 'center',
                color: 'var(--color-text-secondary)',
              }}
            >
              <FileText size={24} style={{ marginBottom: '8px', opacity: 0.7 }} />
              <div style={{ fontWeight: 600, color: 'var(--color-primary)', marginBottom: '4px' }}>
                No AI intake summary generated yet
              </div>
              <p style={{ margin: '0 auto 14px', maxWidth: '460px', fontSize: '0.85rem' }}>
                Click &ldquo;Generate Summary&rdquo; to compile structured intake notes and highlight unrecorded fields from this patient&rsquo;s chart.
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerate} disabled={isGenerating}>
                <Sparkles size={15} />
                Summarise Patient Notes
              </button>
            </div>
          ) : (
            <>
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface-muted)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--color-primary)' }}>
                    Structured Intake Notes
                  </span>
                  <span className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                    Generated {formatDateTimeShort(summary.generatedAt)}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.6, color: 'var(--color-text-primary)' }}>
                  {summary.structuredNotes}
                </p>
              </div>

              {/* Staff Review & Confirmation */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--color-primary)', marginBottom: '8px' }}>
                  Staff Review &amp; Confirmation
                </div>

                {summary.staffReviewed ? (
                  <div className="alert alert--success">
                    <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <strong>Confirmed by {summary.reviewedBy}</strong> on{' '}
                      <span className="tabular-nums">{formatDateTimeShort(summary.reviewedAt)}</span>.
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleConfirm} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div className="alert alert--warning" style={{ padding: '10px 12px' }}>
                      <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                      <span>Pending staff verification. Review against primary patient chart before confirming.</span>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Optional verification note (e.g., Checked against intake form)"
                        value={confirmNote}
                        onChange={(e) => setConfirmNote(e.target.value)}
                        style={{ flex: 1, minWidth: '240px' }}
                        aria-label="Verification note"
                      />
                      <button type="submit" className="btn btn-primary">
                        <CheckCircle2 size={16} />
                        Confirm Staff Review
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
