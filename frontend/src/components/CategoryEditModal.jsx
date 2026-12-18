import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import Modal from './Modal';
import PriorityBadge from './PriorityBadge';
import { REVIEW_CATEGORIES } from '../utils/clinicalHelpers';

export default function CategoryEditModal({ patient, isOpen, onClose, onSave }) {
  const [category, setCategory] = useState(patient?.reviewCategory || 'Needs review');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen && patient) {
      setCategory(patient.reviewCategory);
      setReason('');
      setError('');
    }
  }, [isOpen, patient]);

  if (!patient) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!reason.trim() || reason.trim().length < 5) {
      setError('Please provide a clear operational/clinical reason (at least 5 characters) for the audit log.');
      return;
    }
    onSave(patient.id, category, reason.trim());
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Update Staff Review Category — ${patient.id}`}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="category-edit-form" className="btn btn-primary">
            Save & Log Change
          </button>
        </>
      }
    >
      <form id="category-edit-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="alert alert--info">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>Workflow Label Notice:</strong> Staff review categories coordinate queue visibility and reassessment cadence. They are not clinically validated triage classifications.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--color-surface-muted)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
          <span style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>Current category</span>
          <PriorityBadge category={patient.reviewCategory} />
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="edit-review-category">
            New staff review category <span className="form-required">*</span>
          </label>
          <select
            id="edit-review-category"
            className="form-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {Object.values(REVIEW_CATEGORIES).map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="edit-category-reason">
            Reason for category update (recorded in Audit Log) <span className="form-required">*</span>
          </label>
          <textarea
            id="edit-category-reason"
            className={`form-textarea ${error ? 'form-textarea--error' : ''}`}
            placeholder="e.g., Repeat vitals show SpO2 91% and persisting dyspnoea."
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
