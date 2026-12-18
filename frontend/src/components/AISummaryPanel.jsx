import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  FileText,
  Languages,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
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
  return 'Draft — Awaiting Approval';
}

export default function AISummaryPanel({
  patient,
  currentUser,
  onGenerate,
  onEdit,
  onTranslate,
  onApprove,
}) {
  const [rawNotes, setRawNotes] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState('en');
  const [targetLanguage, setTargetLanguage] = useState('Spanish');
  const [reviewNote, setReviewNote] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [actionError, setActionError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [draftSummaryText, setDraftSummaryText] = useState('');
  const [draftTranslatedText, setDraftTranslatedText] = useState('');

  const summary = patient.aiSummary;
  const canApprove = canApproveAISummary(currentUser?.role);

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

  const handleGenerate = async () => {
    setActionError('');
    setIsGenerating(true);
    try {
      await onGenerate(patient.id, { rawNotes, sourceLanguage });
    } catch (err) {
      setActionError(err.message || 'Unable to generate intake summary.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTranslate = async () => {
    if (!summary) return;
    setActionError('');
    setIsTranslating(true);
    try {
      await onTranslate(patient.id, summary.id, targetLanguage);
    } catch (err) {
      setActionError(err.message || 'Unable to translate intake summary.');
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

  const extraction = summary?.structuredExtraction || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Clinical Safety Notice */}
      <div className="alert alert--info">
        <ShieldAlert size={19} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Clinical Documentation Aid:</strong> Generated summaries assist with intake documentation only. They do not diagnose conditions, prescribe treatment, or assign clinical priority. Staff review and approval is required.
        </div>
      </div>

      {actionError && (
        <div className="alert alert--danger" role="alert">
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{actionError}</span>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h3 className="card-title">
                <Sparkles size={18} color="#2563EB" />
                Gemini Clinical Documentation Assistant
              </h3>
              {summary && (
                <span
                  className={`badge ${
                    summary.isApproved
                      ? 'badge--success'
                      : summary.status === 'rejected'
                        ? 'badge--danger'
                        : 'badge--warning'
                  }`}
                  style={{ fontSize: '0.74rem' }}
                >
                  {getSummaryStatusLabel(summary)}
                </span>
              )}
            </div>
            <p className="card-subtitle">
              Summarises documented arrival notes, organises key intake details, and highlights missing fields.
            </p>
          </div>
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="form-grid">
            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="ai-raw-notes">
                Additional intake notes (optional)
              </label>
              <textarea
                id="ai-raw-notes"
                className="form-textarea"
                placeholder="Enter arrival observations or handover notes to include in the summary..."
                value={rawNotes}
                onChange={(e) => setRawNotes(e.target.value)}
                disabled={isGenerating}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="ai-source-lang">
                Notes language
              </label>
              <select
                id="ai-source-lang"
                className="form-select"
                value={sourceLanguage}
                onChange={(e) => setSourceLanguage(e.target.value)}
                disabled={isGenerating}
              >
                <option value="en">English</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="hi">Hindi</option>
                <option value="ta">Tamil</option>
              </select>
            </div>

            <div className="form-field" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleGenerate}
                disabled={isGenerating}
              >
                <RefreshCw size={15} className={isGenerating ? 'spinner' : ''} />
                {isGenerating
                  ? 'Preparing Summary...'
                  : summary
                    ? 'Regenerate Summary'
                    : 'Generate Summary'}
              </button>
            </div>
          </div>

          {/* Missing Information Highlight */}
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 'var(--radius-md)',
              border: `1px solid ${missingList.length > 0 ? 'var(--color-warning-border)' : 'var(--color-success-border)'}`,
              backgroundColor: missingList.length > 0 ? 'var(--color-warning-bg)' : 'var(--color-success-bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.875rem', marginBottom: '6px' }}>
              {missingList.length > 0 ? (
                <>
                  <AlertTriangle size={16} color="#B45309" />
                  <span style={{ color: '#92400E' }}>
                    Missing Information ({missingList.length} item{missingList.length > 1 ? 's' : ''})
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={16} color="#0F766E" />
                  <span style={{ color: '#0F766E' }}>All baseline intake fields recorded</span>
                </>
              )}
            </div>
            {missingList.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '0.84rem', color: '#92400E' }}>
                {missingList.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Summary & Extracted Information */}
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
                No intake summary generated yet
              </div>
              <p style={{ margin: 0, fontSize: '0.85rem' }}>
                Select Generate Summary to organise documented intake details for staff review.
              </p>
            </div>
          ) : (
            <>
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface-muted)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-primary)' }}>
                      Intake Summary
                    </span>
                    <span className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginLeft: '10px' }}>
                      Updated {formatDateTimeShort(summary.updatedAt || summary.createdAt)}
                    </span>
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

                {isEditing ? (
                  <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div className="form-field">
                      <label className="form-label" htmlFor="edit-ai-summary">
                        Summary text
                      </label>
                      <textarea
                        id="edit-ai-summary"
                        className="form-textarea"
                        value={draftSummaryText}
                        onChange={(e) => setDraftSummaryText(e.target.value)}
                      />
                    </div>
                    {summary.translatedSummary && (
                      <div className="form-field">
                        <label className="form-label" htmlFor="edit-ai-translation">
                          Translated summary ({summary.targetLanguage})
                        </label>
                        <textarea
                          id="edit-ai-translation"
                          className="form-textarea"
                          value={draftTranslatedText}
                          onChange={(e) => setDraftTranslatedText(e.target.value)}
                        />
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => {
                          setIsEditing(false);
                          setDraftSummaryText(summary.summaryText || '');
                          setDraftTranslatedText(summary.translatedSummary || '');
                        }}
                      >
                        <X size={14} />
                        Cancel
                      </button>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={isSavingEdit}>
                        <Save size={14} />
                        {isSavingEdit ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.6, color: 'var(--color-text-primary)' }}>
                    {summary.summaryText}
                  </p>
                )}

                {/* Structured Extraction Grid */}
                <div
                  style={{
                    paddingTop: '12px',
                    borderTop: '1px solid var(--color-border)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: '12px',
                    fontSize: '0.84rem',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.74rem', textTransform: 'uppercase' }}>
                      Documented Symptoms
                    </div>
                    <div style={{ marginTop: '3px' }}>
                      {extraction.documented_symptoms?.length
                        ? extraction.documented_symptoms.join(', ')
                        : 'Not recorded'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.74rem', textTransform: 'uppercase' }}>
                      Onset &amp; Duration
                    </div>
                    <div style={{ marginTop: '3px' }}>
                      {extraction.onset_and_duration || 'Not recorded'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.74rem', textTransform: 'uppercase' }}>
                      Medical History
                    </div>
                    <div style={{ marginTop: '3px' }}>
                      {extraction.documented_history || 'Not recorded'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--color-text-secondary)', fontSize: '0.74rem', textTransform: 'uppercase' }}>
                      Allergies &amp; Medications
                    </div>
                    <div style={{ marginTop: '3px' }}>
                      Allergies:{' '}
                      {extraction.documented_allergies?.length
                        ? extraction.documented_allergies.join(', ')
                        : 'Not recorded'}{' '}
                      · Medications:{' '}
                      {extraction.documented_medications?.length
                        ? extraction.documented_medications.join(', ')
                        : 'Not recorded'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Multilingual Translation Box */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Languages size={16} color="#2563EB" />
                    Translation
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <select
                      className="form-select"
                      aria-label="Target translation language"
                      value={targetLanguage}
                      onChange={(e) => setTargetLanguage(e.target.value)}
                      style={{ width: 'auto', padding: '6px 10px', fontSize: '0.84rem' }}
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

                {summary.translatedSummary ? (
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--color-surface-muted)',
                      border: '1px solid var(--color-border)',
                      fontSize: '0.875rem',
                    }}
                  >
                    <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-secondary)', marginBottom: '4px' }}>
                      {summary.targetLanguage} Translation
                    </div>
                    <p style={{ margin: 0, lineHeight: 1.55 }}>{summary.translatedSummary}</p>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
                    Select a language and choose Translate to prepare a patient or staff translation.
                  </p>
                )}
              </div>

              {/* Staff Review & Approval */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--color-primary)', marginBottom: '8px' }}>
                  Clinical Staff Approval
                </div>

                {summary.isApproved ? (
                  <div className="alert alert--success">
                    <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <strong>Approved by clinical staff</strong> on{' '}
                      <span className="tabular-nums">{formatDateTimeShort(summary.approvedAt)}</span>.
                      {summary.staffReviewNotes ? ` Note: ${summary.staffReviewNotes}` : ''}
                    </div>
                  </div>
                ) : !canApprove ? (
                  <div className="alert alert--warning">
                    <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>
                      Awaiting clinical approval. Authorisation by a Doctor, Nurse, or Administrator is required before finalising.
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div className="alert alert--warning" style={{ padding: '10px 12px' }}>
                      <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                      <span>
                        Draft awaiting verification. Review against the patient record before approving.
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Verification note (optional)"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        style={{ flex: 1, minWidth: '220px' }}
                        aria-label="Approval verification note"
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handleDecision(true)}
                        disabled={isApproving}
                      >
                        <CheckCircle2 size={16} />
                        Approve Summary
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handleDecision(false)}
                        disabled={isApproving}
                      >
                        <XCircle size={16} />
                        Request Revision
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
