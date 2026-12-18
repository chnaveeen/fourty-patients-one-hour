import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Save, Send, Trash2 } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { REVIEW_CATEGORIES } from '../utils/clinicalHelpers';

const EMPTY_FORM = {
  patientId: '',
  displayName: '',
  contactInfo: '',
  age: '',
  sex: '',
  arrivalMode: 'Walk-in',
  chiefComplaint: '',
  onsetNotes: '',
  reviewCategory: 'Needs review',
  symptomsText: '',
  medicalHistory: '',
  medicationStatus: 'not_assessed',
  medicationsText: '',
  allergyStatus: 'not_assessed',
  allergiesText: '',
  heartRate: '',
  systolicBp: '',
  diastolicBp: '',
  respiratoryRate: '',
  spo2: '',
  temperature: '',
  painScore: '',
  consciousness: '',
  vitalNotes: '',
  assignedStaff: '',
  additionalObservations: '',
};

export default function RegisterPatientPage() {
  const {
    staffList,
    registrationDraft,
    saveDraft,
    clearDraft,
    registerPatient,
  } = useApp();
  const navigate = useNavigate();

  const [form, setForm] = useState(() => registrationDraft || EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitBanner, setSubmitBanner] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  };

  // Real-time missing information calculator (partial registration allowed, missing never treated as normal)
  const missingWarnings = useMemo(() => {
    const warnings = [];
    if (form.age === '') warnings.push('Age not recorded');
    if (!form.sex) warnings.push('Sex not specified');
    if (!form.symptomsText.trim()) warnings.push('Presenting symptoms not listed');
    if (form.allergyStatus === 'not_assessed') warnings.push('Allergy status not assessed');
    if (form.medicationStatus === 'not_assessed') warnings.push('Medication history not assessed');
    if (!form.assignedStaff) warnings.push('No assigned staff member');

    const missingVitals = [];
    if (form.heartRate === '') missingVitals.push('HR');
    if (form.systolicBp === '' || form.diastolicBp === '') missingVitals.push('BP');
    if (form.respiratoryRate === '') missingVitals.push('RR');
    if (form.spo2 === '') missingVitals.push('SpO2');
    if (form.temperature === '') missingVitals.push('Temp');
    if (missingVitals.length > 0) {
      warnings.push(`Missing vitals: ${missingVitals.join(', ')}`);
    }
    return warnings;
  }, [form]);

  const validate = () => {
    const nextErrors = {};
    if (!form.displayName.trim()) {
      nextErrors.displayName = 'Patient full name is required.';
    }
    if (!form.chiefComplaint.trim()) {
      nextErrors.chiefComplaint = 'Chief complaint is required even for rapid partial registration.';
    }
    if (form.age !== '' && (Number(form.age) < 0 || Number(form.age) > 125)) {
      nextErrors.age = 'Enter a valid age between 0 and 125.';
    }
    if (form.spo2 !== '' && (Number(form.spo2) < 40 || Number(form.spo2) > 100)) {
      nextErrors.spo2 = 'SpO2 must be between 40% and 100%.';
    }
    if (form.heartRate !== '' && (Number(form.heartRate) < 20 || Number(form.heartRate) > 260)) {
      nextErrors.heartRate = 'Heart rate must be between 20 and 260 bpm.';
    }
    if (
      form.allergyStatus === 'recorded' &&
      !form.allergiesText.trim()
    ) {
      nextErrors.allergiesText = 'Specify known allergies or select "None reported" / "Not yet assessed".';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      setSubmitBanner({
        type: 'danger',
        text: 'Please correct the highlighted validation errors before submitting.',
      });
      return;
    }
    setIsSubmitting(true);
    setSubmitBanner(null);
    try {
      const created = await registerPatient(form);
      setForm(EMPTY_FORM);
      setSubmitBanner({
        type: 'success',
        text: `Patient ${created.id} registered in queue.`,
      });
      navigate(`/patients/${created.id}`);
    } catch (err) {
      setSubmitBanner({
        type: 'danger',
        text: err.message || 'Failed to register patient.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDiscardDraft = () => {
    clearDraft();
    setForm(EMPTY_FORM);
    setErrors({});
    setSubmitBanner(null);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Register Patient</h2>
          <p className="page-description">
            Structured 6-section emergency intake. Partial registration is supported during high-surge intervals — unrecorded items are flagged explicitly.
          </p>
        </div>

        <div className="page-actions">
          {registrationDraft && (
            <button type="button" className="btn btn-outline btn-sm" onClick={handleDiscardDraft}>
              <Trash2 size={15} />
              Discard Draft
            </button>
          )}
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => saveDraft(form)}
          >
            <Save size={16} />
            Save Draft
          </button>
          <button type="submit" form="patient-registration-form" className="btn btn-primary" disabled={isSubmitting}>
            <Send size={16} />
            {isSubmitting ? 'Submitting...' : 'Submit Registration'}
          </button>
        </div>
      </div>

      {submitBanner && (
        <div
          className={`alert ${submitBanner.type === 'danger' ? 'alert--danger' : 'alert--success'}`}
          style={{ marginBottom: '18px' }}
          role="alert"
        >
          {submitBanner.type === 'danger' ? (
            <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          ) : (
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          )}
          <span>{submitBanner.text}</span>
        </div>
      )}

      <div className="registration-layout">
        <form
          id="patient-registration-form"
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
          noValidate
        >
          {/* Section 1: Basic Information */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Section 1: Basic Information</h3>
                <p className="card-subtitle">Identifier, demographics, and arrival channel</p>
              </div>
              <span className="badge badge--neutral">Demographics</span>
            </div>
            <div className="card-body form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="reg-full-name">
                  Full name <span className="form-required">*</span>
                </label>
                <input
                  id="reg-full-name"
                  type="text"
                  className={`form-input ${errors.displayName ? 'form-input--error' : ''}`}
                  placeholder="Enter patient full name"
                  value={form.displayName}
                  onChange={(e) => updateField('displayName', e.target.value)}
                  required
                />
                {errors.displayName && <span className="form-error">{errors.displayName}</span>}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-patient-id">
                  Patient ID
                </label>
                <input
                  id="reg-patient-id"
                  type="text"
                  className="form-input"
                  placeholder="Leave blank to assign automatically"
                  value={form.patientId}
                  onChange={(e) => updateField('patientId', e.target.value)}
                />
                <span className="form-helper">Optional hospital wristband or chart number.</span>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-contact-info">
                  Contact information
                </label>
                <input
                  id="reg-contact-info"
                  type="text"
                  className="form-input"
                  placeholder="Phone number or next-of-kin contact"
                  value={form.contactInfo || ''}
                  onChange={(e) => updateField('contactInfo', e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-arrival-mode">
                  Arrival mode <span className="form-required">*</span>
                </label>
                <select
                  id="reg-arrival-mode"
                  className="form-select"
                  value={form.arrivalMode}
                  onChange={(e) => updateField('arrivalMode', e.target.value)}
                >
                  <option value="Walk-in">Walk-in</option>
                  <option value="Ambulance">Ambulance</option>
                  <option value="Transfer">Inter-facility transfer</option>
                  <option value="Walk-in (with family)">Walk-in (with family/carer)</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-age">
                  Age (years)
                </label>
                <input
                  id="reg-age"
                  type="number"
                  min="0"
                  max="125"
                  className={`form-input ${errors.age ? 'form-input--error' : ''}`}
                  placeholder="e.g., 54"
                  value={form.age}
                  onChange={(e) => updateField('age', e.target.value)}
                />
                {errors.age ? (
                  <span className="form-error">{errors.age}</span>
                ) : (
                  <span className="form-helper">Leave blank only if unknown during rapid intake.</span>
                )}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-sex">
                  Sex
                </label>
                <select
                  id="reg-sex"
                  className="form-select"
                  value={form.sex}
                  onChange={(e) => updateField('sex', e.target.value)}
                >
                  <option value="">Not recorded</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other / Indeterminate">Other / Indeterminate</option>
                </select>
              </div>
            </div>
          </section>

          {/* Section 2: Chief Complaint */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Section 2: Chief Complaint</h3>
                <p className="card-subtitle">Primary reason for presentation and initial workflow label</p>
              </div>
              <span className="badge badge--neutral">Required Core</span>
            </div>
            <div className="card-body form-grid">
              <div className="form-field form-field--full">
                <label className="form-label" htmlFor="reg-complaint">
                  Chief complaint <span className="form-required">*</span>
                </label>
                <input
                  id="reg-complaint"
                  type="text"
                  className={`form-input ${errors.chiefComplaint ? 'form-input--error' : ''}`}
                  placeholder="e.g., Acute central chest discomfort and shortness of breath"
                  value={form.chiefComplaint}
                  onChange={(e) => updateField('chiefComplaint', e.target.value)}
                  required
                />
                {errors.chiefComplaint && <span className="form-error">{errors.chiefComplaint}</span>}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-category">
                  Initial staff review category <span className="form-required">*</span>
                </label>
                <select
                  id="reg-category"
                  className="form-select"
                  value={form.reviewCategory}
                  onChange={(e) => updateField('reviewCategory', e.target.value)}
                >
                  {Object.values(REVIEW_CATEGORIES).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <span className="form-helper">
                  Workflow label only — not a clinically validated triage classification.
                </span>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-onset">
                  Onset and duration
                </label>
                <input
                  id="reg-onset"
                  type="text"
                  className="form-input"
                  placeholder="e.g., Started 45 minutes ago"
                  value={form.onsetNotes}
                  onChange={(e) => updateField('onsetNotes', e.target.value)}
                />
              </div>
            </div>
          </section>

          {/* Section 3: Symptoms and History */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Section 3: Symptoms &amp; History</h3>
                <p className="card-subtitle">Presenting features and relevant past medical context</p>
              </div>
            </div>
            <div className="card-body form-grid">
              <div className="form-field form-field--full">
                <label className="form-label" htmlFor="reg-symptoms">
                  Presenting symptoms (comma-separated)
                </label>
                <input
                  id="reg-symptoms"
                  type="text"
                  className="form-input"
                  placeholder="e.g., Chest tightness, Diaphoresis, Nausea"
                  value={form.symptomsText}
                  onChange={(e) => updateField('symptomsText', e.target.value)}
                />
              </div>

              <div className="form-field form-field--full">
                <label className="form-label" htmlFor="reg-history">
                  Relevant medical &amp; surgical history
                </label>
                <textarea
                  id="reg-history"
                  className="form-textarea"
                  placeholder="Document known chronic conditions or leave blank if not yet obtained."
                  value={form.medicalHistory}
                  onChange={(e) => updateField('medicalHistory', e.target.value)}
                />
              </div>
            </div>
          </section>

          {/* Section 4: Medications and Allergies */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Section 4: Medications &amp; Allergies</h3>
                <p className="card-subtitle">Distinguish &ldquo;None reported&rdquo; from &ldquo;Not yet assessed&rdquo;</p>
              </div>
            </div>
            <div className="card-body form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="reg-med-status">
                  Medication assessment status
                </label>
                <select
                  id="reg-med-status"
                  className="form-select"
                  value={form.medicationStatus}
                  onChange={(e) => updateField('medicationStatus', e.target.value)}
                >
                  <option value="not_assessed">Not yet assessed (flags incomplete)</option>
                  <option value="none_reported">No regular medications reported</option>
                  <option value="recorded">Current medications recorded below</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-medications">
                  Current medications (comma-separated)
                </label>
                <input
                  id="reg-medications"
                  type="text"
                  className="form-input"
                  placeholder="e.g., Apixaban 5 mg, Metformin 500 mg"
                  value={form.medicationsText}
                  onChange={(e) => updateField('medicationsText', e.target.value)}
                  disabled={form.medicationStatus === 'none_reported'}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-allergy-status">
                  Allergy assessment status
                </label>
                <select
                  id="reg-allergy-status"
                  className="form-select"
                  value={form.allergyStatus}
                  onChange={(e) => updateField('allergyStatus', e.target.value)}
                >
                  <option value="not_assessed">Not yet assessed (flags incomplete)</option>
                  <option value="none_reported">No known drug allergies reported</option>
                  <option value="recorded">Allergies recorded below</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-allergies">
                  Allergies &amp; reactions (comma-separated)
                </label>
                <input
                  id="reg-allergies"
                  type="text"
                  className={`form-input ${errors.allergiesText ? 'form-input--error' : ''}`}
                  placeholder="e.g., Penicillin (rash)"
                  value={form.allergiesText}
                  onChange={(e) => updateField('allergiesText', e.target.value)}
                  disabled={form.allergyStatus === 'none_reported'}
                />
                {errors.allergiesText && <span className="form-error">{errors.allergiesText}</span>}
              </div>
            </div>
          </section>

          {/* Section 5: Vital Signs */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Section 5: Baseline Vital Signs</h3>
                <p className="card-subtitle">Leave blank if not yet measured — blank values are flagged as Missing, never Normal</p>
              </div>
            </div>
            <div className="card-body">
              <div className="form-grid-3">
                <div className="form-field">
                  <label className="form-label" htmlFor="reg-hr">Heart Rate (bpm)</label>
                  <input
                    id="reg-hr"
                    type="number"
                    className={`form-input ${errors.heartRate ? 'form-input--error' : ''}`}
                    placeholder="Not recorded"
                    value={form.heartRate}
                    onChange={(e) => updateField('heartRate', e.target.value)}
                  />
                  {errors.heartRate && <span className="form-error">{errors.heartRate}</span>}
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-sbp">Systolic BP (mmHg)</label>
                  <input
                    id="reg-sbp"
                    type="number"
                    className="form-input"
                    placeholder="Not recorded"
                    value={form.systolicBp}
                    onChange={(e) => updateField('systolicBp', e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-dbp">Diastolic BP (mmHg)</label>
                  <input
                    id="reg-dbp"
                    type="number"
                    className="form-input"
                    placeholder="Not recorded"
                    value={form.diastolicBp}
                    onChange={(e) => updateField('diastolicBp', e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-rr">Respiratory Rate (/min)</label>
                  <input
                    id="reg-rr"
                    type="number"
                    className="form-input"
                    placeholder="Not recorded"
                    value={form.respiratoryRate}
                    onChange={(e) => updateField('respiratoryRate', e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-spo2">SpO2 (%)</label>
                  <input
                    id="reg-spo2"
                    type="number"
                    className={`form-input ${errors.spo2 ? 'form-input--error' : ''}`}
                    placeholder="Not recorded"
                    value={form.spo2}
                    onChange={(e) => updateField('spo2', e.target.value)}
                  />
                  {errors.spo2 && <span className="form-error">{errors.spo2}</span>}
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-temp">Temperature (°C)</label>
                  <input
                    id="reg-temp"
                    type="number"
                    step="0.1"
                    className="form-input"
                    placeholder="Not recorded"
                    value={form.temperature}
                    onChange={(e) => updateField('temperature', e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-pain">Pain Score (0–10)</label>
                  <input
                    id="reg-pain"
                    type="number"
                    min="0"
                    max="10"
                    className="form-input"
                    placeholder="Not assessed"
                    value={form.painScore}
                    onChange={(e) => updateField('painScore', e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-avpu">Consciousness (AVPU)</label>
                  <select
                    id="reg-avpu"
                    className="form-select"
                    value={form.consciousness}
                    onChange={(e) => updateField('consciousness', e.target.value)}
                  >
                    <option value="">Not assessed</option>
                    <option value="Alert">Alert</option>
                    <option value="Voice">Responds to Voice</option>
                    <option value="Pain">Responds to Pain</option>
                    <option value="Unresponsive">Unresponsive</option>
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-vital-notes">Observation note</label>
                  <input
                    id="reg-vital-notes"
                    type="text"
                    className="form-input"
                    placeholder="e.g., On room air"
                    value={form.vitalNotes}
                    onChange={(e) => updateField('vitalNotes', e.target.value)}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 6: Additional Observations */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Section 6: Additional Observations &amp; Assignment</h3>
                <p className="card-subtitle">Staff assignment and contextual intake notes</p>
              </div>
            </div>
            <div className="card-body form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="reg-staff">
                  Assign staff member
                </label>
                <select
                  id="reg-staff"
                  className="form-select"
                  value={form.assignedStaff}
                  onChange={(e) => updateField('assignedStaff', e.target.value)}
                >
                  <option value="">Unassigned (flag for allocation)</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field form-field--full">
                <label className="form-label" htmlFor="reg-observations">
                  Additional observations
                </label>
                <textarea
                  id="reg-observations"
                  className="form-textarea"
                  placeholder="Interpreter needs, mobility assistance, carer contact, or immediate bay notes..."
                  value={form.additionalObservations}
                  onChange={(e) => updateField('additionalObservations', e.target.value)}
                />
              </div>
            </div>
          </section>
        </form>

        {/* Right Sticky Summary: Missing Information Indicators */}
        <aside className="registration-sidebar">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Intake Completeness</h3>
              <span
                className={`badge ${
                  missingWarnings.length > 0 ? 'badge--warning' : 'badge--success'
                }`}
              >
                {missingWarnings.length > 0
                  ? `${missingWarnings.length} Incomplete`
                  : 'Complete'}
              </span>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
                You may submit a partial registration when urgent care takes priority. Missing fields remain prominently flagged across the queue and patient chart.
              </p>

              {missingWarnings.length > 0 ? (
                <div className="alert alert--warning" style={{ flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                    <AlertTriangle size={16} />
                    <span>Missing Information ({missingWarnings.length})</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.8125rem' }}>
                    {missingWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="alert alert--success">
                  <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                  <span>All core intake sections and baseline vitals are populated.</span>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '6px' }}>
                <button type="submit" form="patient-registration-form" className="btn btn-primary" style={{ width: '100%' }} disabled={isSubmitting}>
                  <Send size={16} />
                  {isSubmitting ? 'Submitting...' : 'Submit Registration'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ width: '100%' }}
                  onClick={() => saveDraft(form)}
                >
                  <Save size={16} />
                  Save Draft Locally
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
