import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import Modal from './Modal';
import PriorityBadge from './PriorityBadge';
import {
  CLINICAL_PRIORITY_OPTIONS,
  REVIEW_STATUSES,
} from '../utils/clinicalHelpers';

export default function CategoryEditModal({
  patient,
  staffList = [],
  isOpen,
  onClose,
  onSave,
}) {
  const [clinicalPriority, setClinicalPriority] = useState(patient?.clinicalPriority || 'Unassigned');
  const [reviewStatus, setReviewStatus] = useState(
    patient?.reviewStatus || 'Awaiting Staff Assessment'
  );
  const [assignedStaffId, setAssignedStaffId] = useState(
    patient?.assignedStaffId ? String(patient.assignedStaffId) : ''
  );
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen && patient) {
      setClinicalPriority(patient.clinicalPriority || 'Unassigned');
      setReviewStatus(patient.reviewStatus || 'Awaiting Staff Assessment');
      setAssignedStaffId(patient.assignedStaffId ? String(patient.assignedStaffId) : '');
      setReason('');
      setError('');
    }
  }, [isOpen, patient]);

  if (!patient) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reason.trim() || reason.trim().length < 3) {
      setError('Enter a brief clinical reason (minimum 3 characters) for the audit record.');
      return;
    }
    setSaving(true);
    try {
      await onSave(patient.id, {
        clinicalPriority,
        reviewStatus,
        assignedStaffId: assignedStaffId ? Number(assignedStaffId) : null,
        reason: reason.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save clinical priority.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Assign Clinical Priority — ${patient.id}`}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="priority-assign-form" className="btn btn-secondary" disabled={saving}>
            {saving ? 'Saving...' : 'Confirm Priority'}
          </button>
        </>
      }
    >
      <form
        id="priority-assign-form"
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
      >
        <div className="alert alert--info">
          <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            Clinical priority must be assigned by qualified hospital staff using the institution&apos;s approved triage protocol. AI flags do not determine queue priority.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 12px',
            background: 'var(--color-surface-muted)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
            Current priority
          </span>
          <PriorityBadge priority={patient.clinicalPriority} />
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="edit-clinical-priority">
            Clinical priority <span className="form-required">*</span>
          </label>
          <select
            id="edit-clinical-priority"
            className="form-select"
            value={clinicalPriority}
            onChange={(e) => {
              const nextVal = e.target.value;
              setClinicalPriority(nextVal);
              if (nextVal !== 'Unassigned' && reviewStatus === 'Awaiting Staff Assessment') {
                setReviewStatus('In Progress');
              }
            }}
          >
            <option value="Unassigned">Unassigned (Awaiting Staff Assessment)</option>
            {CLINICAL_PRIORITY_OPTIONS.map((opt) => (
              <option key={opt.level} value={opt.level}>
                {opt.level}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="edit-review-status">
            Review status
          </label>
          <select
            id="edit-review-status"
            className="form-select"
            value={reviewStatus}
            onChange={(e) => setReviewStatus(e.target.value)}
          >
            {REVIEW_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        {staffList.length > 0 && (
          <div className="form-field">
            <label className="form-label" htmlFor="edit-assigned-staff">
              Assign doctor / nurse
            </label>
            <select
              id="edit-assigned-staff"
              className="form-select"
              value={assignedStaffId}
              onChange={(e) => setAssignedStaffId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {staffList
                .filter((s) => s.role === 'Doctor' || s.role === 'Nurse')
                .map((s) => (
                  <option key={s.numericId} value={s.numericId}>
                    {s.name} ({s.role})
                  </option>
                ))}
            </select>
          </div>
        )}

        <div className="form-field">
          <label className="form-label" htmlFor="edit-priority-reason">
            Clinical reason (recorded in Audit Log) <span className="form-required">*</span>
          </label>
          <textarea
            id="edit-priority-reason"
            className={`form-textarea ${error ? 'form-textarea--error' : ''}`}
            placeholder="Document protocol rationale for priority assignment or change..."
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError('');
            }}
          />
          {error && <span className="form-error">{error}</span>}
        </div>
      </form>
    </Modal>
  );
}
