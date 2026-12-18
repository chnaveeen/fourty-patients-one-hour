import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Flag,
  Languages,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import AIWarningBadge from './AIWarningBadge';
import { formatDateTimeShort } from '../utils/clinicalHelpers';
import { canApproveAISummary } from '../utils/permissions';

const TARGET_LANGUAGES = [
  'Spanish',
  'French',
  'Hindi',
  'Tamil',
  'Arabic',
  'German',
  'Mandarin',
];

function getSummaryStatusLabel(summary) {
  if (summary.isApproved) return 'Approved';
  if (summary.status === 'rejected') return 'Needs Revision';
  if (summary.status === 'edited_draft') return 'Edited Draft — Awaiting Approval';
  return 'Draft — Awaiting Staff Verification';
}

export default function AISummaryPanel({
  patient,
  currentUser,
  onEdit,
  onTranslate,
  onApprove,
  onRetry,
  onEditMissingInfo,
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [targetLanguage, setTargetLanguage] = useState('Spanish');
  const [reviewNote, setReviewNote] = useState('');

  const [isRetrying, setIsRetrying] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [actionError, setActionError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [draftSummaryText, setDraftSummaryText] = useState('');
  const [draftTranslatedText, setDraftTranslatedText] = useState('');

  const versions =
    Array.isArray(patient.aiSummaries) && patient.aiSummaries.length > 0
      ? patient.aiSummaries
      : patient.aiSummary
        ? [patient.aiSummary]
        : [];

  const summary = versions[selectedIndex] || versions[0] || null;
  const canApprove = canApproveAISummary(currentUser?.role);
  const aiStatus = patient.aiStatus || (summary ? 'Completed' : 'Pending');

  useEffect(() => {
    setSelectedIndex(0);
  }, [patient.id, versions.length]);

  useEffect(() => {
    if (summary) {
      setDraftSummaryText(summary.summaryText || '');
      setDraftTranslatedText(summary.translatedSummary || '');
    }
    setIsEditing(false);
  }, [summary?.id, summary?.summaryText, summary?.translatedSummary]);

  const missingList =
    summary?.missingInformationLabels?.length > 0
      ? summary.missingInformationLabels
      : patient.missingFieldLabels || [];

  const extraction = summary?.structuredExtraction || {};
  const documentedFacts = summary?.documentedFacts || [];
  const patientReported = summary?.patientReportedInfo || [];
  const unclearItems = summary?.unclearOrContradictory || [];
  const aiFlags = summary?.aiFlags?.length > 0 ? summary.aiFlags : patient.aiFlags || [];
  const warningCategory =
    summary?.warningCategory || patient.aiWarningCategory || 'AI Analysis Pending/Failed';
  const warningReason = summary?.warningReason || patient.aiWarningReason || '';
  const warningEvidence =
    summary?.warningEvidence?.length > 0
      ? summary.warningEvidence
      : patient.aiWarningEvidence || [];

  const handleRetry = async () => {
    if (!onRetry) return;
    setActionError('');
    setIsRetrying(true);
    try {
      await onRetry(patient.id);
    } catch (err) {
      setActionError(
        err.message || 'AI analysis is temporarily unavailable. Staff can continue patient assessment.'
      );
    } finally {
      setIsRetrying(false);
    }
  };

  const handleTranslate = async () => {
    if (!summary) return;
    setActionError('');
    setIsTranslating(true);
    try {
      await onTranslate(patient.id, summary.id, targetLanguage);
    } catch (err) {
      setActionError(err.message || 'Unable to translate summary.');
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!summary) return;
    if (!draftSummaryText.trim()) {
      setActionError('Summary text cannot be blank.');
      return;
    }
    setActionError('');
    setIsSavingEdit(true);
    try {
      await onEdit(patient.id, summary.id, {
        summaryText: draftSummaryText.trim(),
        translatedSummary: summary.translatedSummary ? draftTranslatedText.trim() : undefined,
      });
      setIsEditing(false);
    } catch (err) {
      setActionError(err.message || 'Unable to save draft edits.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDecision = async (approved) => {
    if (!summary) return;
    setActionError('');
    setIsApproving(true);
    try {
      await onApprove(patient.id, summary.id, {
        approved,
        reviewNotes:
          reviewNote.trim() ||
          (approved ? 'Verified against intake record' : 'Returned for revision'),
      });
      setReviewNote('');
    } catch (err) {
      setActionError(err.message || 'Unable to record approval decision.');
    } finally {
      setIsApproving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Clinical Safety Notice */}
      <div className="alert alert--info">
        <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Staff Verification Required:</strong> AI-generated warnings and summaries assist documentation and queue awareness only. They do not diagnose, confirm clinical emergencies, prescribe treatment, or override staff clinical priority.
        </div>
      </div>

      {/* Prominent AI Emergency Warning Box */}
      <div
        className={`alert ${
          warningCategory === 'Potential Emergency Warning'
            ? 'alert--danger'
            : warningCategory === 'Urgent Staff Review Suggested' ||
                warningCategory === 'Additional Assessment Required'
              ? 'alert--warning'
              : 'alert--info'
        }`}
        style={{ marginBottom: 0 }}
        role="region"
        aria-label="AI Emergency Warning Status"
      >
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <AIWarningBadge category={warningCategory} />
            {patient.aiSuggestedPosition != null && (
              <span className="badge badge--neutral tabular-nums" style={{ fontSize: '0.75rem' }}>
                Suggested review rank #{patient.aiSuggestedPosition} (advisory only)
              </span>
            )}
          </div>
          {warningReason && (
            <div style={{ fontSize: '0.88rem', fontWeight: 500 }}>
              <strong>Warning basis:</strong> {warningReason}
            </div>
          )}
          {warningEvidence.length > 0 && (
            <ul style={{ margin: '2px 0 0', paddingLeft: '18px', fontSize: '0.84rem' }}>
              {warningEvidence.map((ev) => (
                <li key={ev}>{ev}</li>
              ))}
            </ul>
          )}
          {warningCategory === 'No AI Warning Identified' && (
            <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              No AI warning identified in available documentation — this does NOT indicate the patient is clinically safe or non-urgent.
            </div>
          )}
        </div>
      </div>

      {/* Automatic AI Analysis Status Bar */}
      <div className="card">
        <div className="card-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h3 className="card-title">
                <Sparkles size={18} color="#2563EB" />
                Automatic Gemini Analysis
              </h3>
              {aiStatus === 'Completed' && summary && (
                <span className={`badge ${summary.isApproved ? 'badge--success' : 'badge--warning'}`}>
                  {getSummaryStatusLabel(summary)}
                </span>
              )}
              {aiStatus === 'Pending' && <span className="badge badge--warning">AI analysis pending</span>}
              {aiStatus === 'Processing' && <span className="badge badge--routine">AI analysis in progress</span>}
              {aiStatus === 'Failed' && <span className="badge badge--danger">AI temporarily unavailable</span>}
            </div>
            {summary?.updatedAt && (
              <p className="card-subtitle tabular-nums">
                Latest analysis: {formatDateTimeShort(summary.updatedAt)} · Version {summary.versionNumber || 1}
              </p>
            )}
          </div>

          {versions.length > 1 && (
            <select
              aria-label="Select AI analysis version"
              className="form-select"
              style={{ width: 'auto', minHeight: '40px' }}
              value={selectedIndex}
              onChange={(e) => setSelectedIndex(Number(e.target.value))}
            >
              {versions.map((v, idx) => (
                <option key={v.id} value={idx}>
                  Version {v.versionNumber || versions.length - idx} ({formatDateTimeShort(v.createdAt)})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {actionError && (
            <div className="alert alert--danger" role="alert">
              <AlertTriangle size={17} style={{ flexShrink: 0 }} />
              <span>{actionError}</span>
            </div>
          )}

          {aiStatus === 'Failed' ? (
            <div className="alert alert--warning" role="status">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  AI analysis is temporarily unavailable. Staff can continue patient assessment.
                </div>
                {onRetry && (
                  <div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleRetry}
                      disabled={isRetrying}
                    >
                      <RefreshCw size={15} />
                      {isRetrying ? 'Retrying...' : 'Retry AI Analysis'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (aiStatus === 'Pending' || aiStatus === 'Processing') && !summary ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>
              <Clock size={17} color="#2563EB" />
              <span>
                {aiStatus === 'Processing'
                  ? 'AI analysis in progress. Clinical workflows continue normally.'
                  : 'AI analysis pending automatically after patient save.'}
              </span>
            </div>
          ) : summary ? (
            <>
              {/* 6. Concise Patient Summary */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Concise Patient Summary
                  </div>
                  {!isEditing && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setIsEditing(true)}
                    >
                      <Edit3 size={14} />
                      Edit Draft
                    </button>
                  )}
                </div>

                {!isEditing ? (
                  <p style={{ margin: 0, fontSize: '0.95rem', lineHeight: 1.55, color: 'var(--color-text-primary)' }}>
                    {summary.summaryText}
                  </p>
                ) : (
                  <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <label className="form-label" htmlFor="edit-ai-summary">
                      Summary text
                    </label>
                    <textarea
                      id="edit-ai-summary"
                      className="form-textarea"
                      rows={4}
                      value={draftSummaryText}
                      onChange={(e) => setDraftSummaryText(e.target.value)}
                    />
                    {summary.translatedSummary && (
                      <>
                        <label className="form-label" htmlFor="edit-ai-translation">
                          Translated summary ({summary.targetLanguage})
                        </label>
                        <textarea
                          id="edit-ai-translation"
                          className="form-textarea"
                          rows={3}
                          value={draftTranslatedText}
                          onChange={(e) => setDraftTranslatedText(e.target.value)}
                        />
                      </>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setIsEditing(false)}>
                        <X size={14} />
                        Cancel
                      </button>
                      <button type="submit" className="btn btn-secondary btn-sm" disabled={isSavingEdit}>
                        <Save size={14} />
                        {isSavingEdit ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* 5. AI Information Flags */}
              <div
                style={{
                  padding: '12px',
                  borderRadius: 'var(--radius-md)',
                  background: aiFlags.length > 0 ? '#FFFBEB' : 'var(--color-surface-muted)',
                  border: `1px solid ${aiFlags.length > 0 ? '#FDE68A' : 'var(--color-border)'}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.84rem', color: aiFlags.length > 0 ? '#92400E' : 'var(--color-primary)', marginBottom: '6px' }}>
                  <Flag size={15} />
                  AI Information Flags (Requires Staff Verification)
                </div>
                {aiFlags.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--color-text-secondary)' }}>
                    No specific observation flags raised. Continue standard staff assessment.
                  </p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.88rem', color: '#92400E', display: 'grid', gap: '4px' }}>
                    {aiFlags.map((flag) => (
                      <li key={flag}>{flag}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 1 & 2. Documented Facts & Patient-Reported Information */}
              <div className="grid-2" style={{ paddingTop: '6px', borderTop: '1px solid var(--color-border)' }}>
                <div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)', marginBottom: '4px' }}>
                    1. Documented Facts
                  </div>
                  {documentedFacts.length > 0 ? (
                    <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.88rem', display: 'grid', gap: '4px' }}>
                      {documentedFacts.map((fact) => (
                        <li key={fact}>{fact}</li>
                      ))}
                    </ul>
                  ) : (
                    <div style={{ fontSize: '0.86rem' }}>
                      History: {extraction.documented_history || 'Not recorded'} · Onset: {extraction.onset_and_duration || 'Not recorded'}
                    </div>
                  )}
                </div>

                <div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)', marginBottom: '4px' }}>
                    2. Patient-Reported Information
                  </div>
                  {patientReported.length > 0 ? (
                    <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.88rem', display: 'grid', gap: '4px' }}>
                      {patientReported.map((info) => (
                        <li key={info}>{info}</li>
                      ))}
                    </ul>
                  ) : (
                    <div style={{ fontSize: '0.86rem' }}>
                      Symptoms: {extraction.documented_symptoms?.length > 0 ? extraction.documented_symptoms.join(', ') : 'Not recorded'}
                    </div>
                  )}
                </div>
              </div>

              {/* 4. Unclear or Contradictory Information */}
              {unclearItems.length > 0 && (
                <div className="alert alert--warning">
                  <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong>Unclear or Contradictory Information (Verify with Patient):</strong>
                    <ul style={{ margin: '4px 0 0', paddingLeft: '18px', fontSize: '0.85rem' }}>
                      {unclearItems.map((u) => (
                        <li key={u}>{u}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Translation */}
              <div style={{ paddingTop: '10px', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Languages size={15} color="#2563EB" />
                    Translate Summary
                  </span>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <select
                      aria-label="Target translation language"
                      className="form-select"
                      style={{ width: 'auto', minHeight: '40px' }}
                      value={targetLanguage}
                      onChange={(e) => setTargetLanguage(e.target.value)}
                      disabled={isTranslating}
                    >
                      {TARGET_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleTranslate}
                      disabled={isTranslating}
                    >
                      <Languages size={14} />
                      {isTranslating ? 'Translating...' : 'Translate'}
                    </button>
                  </div>
                </div>

                {summary.translatedSummary && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--color-surface-muted)',
                      border: '1px solid var(--color-border)',
                      fontSize: '0.9rem',
                    }}
                  >
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#1D4ED8', marginBottom: '4px' }}>
                      {summary.targetLanguage} Translation
                    </div>
                    {summary.translatedSummary}
                  </div>
                )}
              </div>

              {/* Clinical Staff Approval */}
              <div style={{ paddingTop: '10px', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {summary.isApproved ? (
                  <div className="alert alert--success">
                    <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Approved by clinical staff</strong>
                      {summary.approvedAt && ` on ${formatDateTimeShort(summary.approvedAt)}`}
                      {summary.staffReviewNotes && `. Note: ${summary.staffReviewNotes}`}
                    </div>
                  </div>
                ) : canApprove ? (
                  <>
                    <div className="form-field">
                      <label className="form-label" htmlFor="ai-review-note">
                        Staff verification note (optional)
                      </label>
                      <input
                        id="ai-review-note"
                        type="text"
                        className="form-input"
                        placeholder="e.g. Verified against bedside intake notes"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleDecision(true)}
                        disabled={isApproving}
                      >
                        <CheckCircle2 size={15} />
                        Approve Summary
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handleDecision(false)}
                        disabled={isApproving}
                      >
                        <XCircle size={15} />
                        Request Revision
                      </button>
                    </div>
                  </>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
                    Pending review and confirmation by Doctor, Nurse, or Administrator.
                  </p>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* 3. Dedicated Missing Information Panel */}
      <div className="alert alert--warning" style={{ marginBottom: 0 }}>
        <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <strong>Missing Information ({missingList.length} items)</strong>
            {onEditMissingInfo && (
              <button type="button" className="btn btn-outline btn-sm" onClick={onEditMissingInfo}>
                Update Incomplete Details
              </button>
            )}
          </div>
          {missingList.length === 0 ? (
            <div style={{ marginTop: '4px', fontSize: '0.875rem' }}>
              Core intake fields and baseline observations are documented.
            </div>
          ) : (
            <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '0.875rem' }}>
              {missingList.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
