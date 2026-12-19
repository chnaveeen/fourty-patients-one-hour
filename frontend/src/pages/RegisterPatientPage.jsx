import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ClipboardList, Eye, Save, Sparkles, UserCheck } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { formatDateTimeShort } from '../utils/clinicalHelpers';

function toLocalDatetimeInput(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const createEmptyForm = () => ({
  displayName: '',
  age: '',
  sex: '',
  chiefComplaint: '',
  symptomsText: '',
  onset: '',
  duration: '',
  medicalHistory: '',
  allergyStatus: 'not_assessed',
  allergiesText: '',
  medicationStatus: 'not_assessed',
  medicationsText: '',
  heartRate: '',
  systolicBp: '',
  diastolicBp: '',
  respiratoryRate: '',
  spo2: '',
  temperature: '',
  consciousness: 'Alert',
  observationTime: toLocalDatetimeInput(),
  vitalNotes: '',
});

function validateIntegerRange(raw, label, min, max) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    return `${label} must be a whole number between ${min} and ${max}.`;
  }
  return null;
}

export default function RegisterPatientPage() {
  const { currentUser, registerPatient } = useApp();

  const [form, setForm] = useState(createEmptyForm);
  const [errors, setErrors] = useState({});
  const [submitBanner, setSubmitBanner] = useState(null);
  const [savedPatient, setSavedPatient] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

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

  // Highlight unrecorded intake items without blocking partial registration
  const missingWarnings = useMemo(() => {
    const warnings = [];
    if (form.age === '') warnings.push('Age not recorded');
    if (!form.sex) warnings.push('Sex not specified');
    if (!form.symptomsText.trim()) warnings.push('Symptoms not listed');
    if (!form.onset.trim()) warnings.push('Symptom onset not confirmed');
    if (!form.duration.trim()) warnings.push('Symptom duration not confirmed');
    if (form.allergyStatus === 'not_assessed') warnings.push('Allergy status unknown');
    if (form.medicationStatus === 'not_assessed') warnings.push('Medication names not provided');

    const missingVitals = [];
    if (form.heartRate === '') missingVitals.push('HR');
    if (form.systolicBp === '' || form.diastolicBp === '') missingVitals.push('BP');
    if (form.respiratoryRate === '') missingVitals.push('RR');
    if (form.spo2 === '') missingVitals.push('SpO2');
    if (form.temperature === '') missingVitals.push('Temp');
    if (missingVitals.length > 0) {
      warnings.push(`Baseline vitals not recorded: ${missingVitals.join(', ')}`);
    }
    return warnings;
  }, [form]);

  const validate = () => {
    const nextErrors = {};
    if (!form.displayName.trim()) {
      nextErrors.displayName = 'Patient name is required.';
    }
    if (!form.chiefComplaint.trim()) {
      nextErrors.chiefComplaint = 'Main complaint is required.';
    }

    const ageErr = validateIntegerRange(form.age, 'Age', 0, 125);
    if (ageErr) nextErrors.age = ageErr;

    const hrErr = validateIntegerRange(form.heartRate, 'Heart rate', 20, 260);
    if (hrErr) nextErrors.heartRate = hrErr;

    const sbpErr = validateIntegerRange(form.systolicBp, 'Systolic BP', 40, 280);
    if (sbpErr) nextErrors.systolicBp = sbpErr;

    const dbpErr = validateIntegerRange(form.diastolicBp, 'Diastolic BP', 20, 180);
    if (dbpErr) nextErrors.diastolicBp = dbpErr;

    const rrErr = validateIntegerRange(form.respiratoryRate, 'Respiratory rate', 4, 70);
    if (rrErr) nextErrors.respiratoryRate = rrErr;

    const spo2Err = validateIntegerRange(form.spo2, 'SpO2', 40, 100);
    if (spo2Err) nextErrors.spo2 = spo2Err;

    if (form.temperature !== '') {
      const tempNum = Number(form.temperature);
      if (Number.isNaN(tempNum) || tempNum < 30.0 || tempNum > 44.0) {
        nextErrors.temperature = 'Temperature must be between 30.0 °C and 44.0 °C.';
      }
    }

    if (form.allergyStatus === 'recorded' && !form.allergiesText.trim()) {
      nextErrors.allergiesText = 'Specify known allergies or choose another allergy status.';
    }
    if (form.medicationStatus === 'recorded' && !form.medicationsText.trim()) {
      nextErrors.medicationsText = 'Specify current medications or choose another medication status.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || isSubmitting) return;

    if (!validate()) {
      setSubmitBanner({
        type: 'danger',
        text: 'Please review and fix the highlighted fields below before saving.',
      });
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitBanner(null);
    setSavedPatient(null);
    try {
      const created = await registerPatient(form);
      setForm(createEmptyForm());
      setErrors({});
      setSavedPatient(created);
      setSubmitBanner({
        type: 'success',
        text: `Patient saved successfully. Assigned Patient ID: ${created.id}. The patient is now visible in the Patient Queue while AI analysis runs in the background.`,
      });
    } catch (err) {
      if (err.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
        setErrors((prev) => ({ ...prev, ...err.fieldErrors }));
      }
      setSubmitBanner({
        type: 'danger',
        text: err.message || 'Unable to save patient details. Your entered values have been kept so you can adjust and try again.',
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Register Patient</h2>
          <p className="page-description">
            Four-section patient intake. Unavailable details may be left blank for partial registration and follow-up.
          </p>
        </div>
      </div>

      {submitBanner && (
        <div
          className={`alert ${submitBanner.type === 'danger' ? 'alert--danger' : 'alert--success'}`}
          style={{ marginBottom: '16px', alignItems: 'center', flexWrap: 'wrap' }}
          role="alert"
        >
          {submitBanner.type === 'danger' ? (
            <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          ) : (
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          )}
          <div style={{ flex: 1, minWidth: '220px' }}>
            <div>{submitBanner.text}</div>
            {savedPatient && submitBanner.type === 'success' && (
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '10px' }}>
                <Link to="/queue" className="btn btn-secondary">
                  <ClipboardList size={16} />
                  Open Patient Queue
                </Link>
                <Link to={`/patients/${savedPatient.id}`} className="btn btn-outline">
                  <Eye size={16} />
                  Open Record ({savedPatient.id})
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="registration-layout">
        <form
          id="patient-registration-form"
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
          noValidate
        >
          {/* Section 1: Patient Information */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">1. Patient Information</h3>
                <p className="card-subtitle">Patient ID is generated automatically upon saving</p>
              </div>
            </div>
            <div className="card-body form-grid">
              <div className="form-field">
                <span className="form-label">Patient ID</span>
                <div
                  className="form-input tabular-nums"
                  style={{
                    background: 'var(--color-surface-muted)',
                    color: 'var(--color-text-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  {savedPatient ? `Last assigned: ${savedPatient.id} (next generated on save)` : 'Generated automatically on save'}
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-full-name">
                  Patient name <span className="form-required">*</span>
                </label>
                <input
                  id="reg-full-name"
                  type="text"
                  className={`form-input ${errors.displayName ? 'form-input--error' : ''}`}
                  placeholder="Enter patient name"
                  value={form.displayName}
                  onChange={(e) => updateField('displayName', e.target.value)}
                  required
                />
                {errors.displayName && <span className="form-error">{errors.displayName}</span>}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-age">
                  Age (years)
                </label>
                <input
                  id="reg-age"
                  type="number"
                  min={0}
                  max={125}
                  step={1}
                  className={`form-input ${errors.age ? 'form-input--error' : ''}`}
                  placeholder="Leave blank if unknown"
                  value={form.age}
                  onChange={(e) => updateField('age', e.target.value)}
                />
                {errors.age && <span className="form-error">{errors.age}</span>}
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
                  <option value="">Not specified</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
          </section>

          {/* Section 2: Chief Complaint */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">2. Chief Complaint</h3>
                <p className="card-subtitle">Complaint, symptoms, onset, and duration</p>
              </div>
            </div>
            <div className="card-body form-grid">
              <div className="form-field form-field--full">
                <label className="form-label" htmlFor="reg-complaint">
                  Main complaint <span className="form-required">*</span>
                </label>
                <input
                  id="reg-complaint"
                  type="text"
                  className={`form-input ${errors.chiefComplaint ? 'form-input--error' : ''}`}
                  placeholder="e.g. Chest tightness and shortness of breath"
                  value={form.chiefComplaint}
                  onChange={(e) => updateField('chiefComplaint', e.target.value)}
                  required
                />
                {errors.chiefComplaint && <span className="form-error">{errors.chiefComplaint}</span>}
              </div>

              <div className="form-field form-field--full">
                <label className="form-label" htmlFor="reg-symptoms">
                  Symptoms
                </label>
                <input
                  id="reg-symptoms"
                  type="text"
                  className="form-input"
                  placeholder="Comma-separated symptoms (e.g. Chest tightness, Diaphoresis)"
                  value={form.symptomsText}
                  onChange={(e) => updateField('symptomsText', e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-onset">
                  Onset
                </label>
                <input
                  id="reg-onset"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Sudden onset while resting"
                  value={form.onset}
                  onChange={(e) => updateField('onset', e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-duration">
                  Duration
                </label>
                <input
                  id="reg-duration"
                  type="text"
                  className="form-input"
                  placeholder="e.g. 2 hours"
                  value={form.duration}
                  onChange={(e) => updateField('duration', e.target.value)}
                />
              </div>
            </div>
          </section>

          {/* Section 3: Medical Information */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">3. Medical Information</h3>
                <p className="card-subtitle">History, allergies, and current medications</p>
              </div>
            </div>
            <div className="card-body form-grid">
              <div className="form-field form-field--full">
                <label className="form-label" htmlFor="reg-history">
                  Medical history
                </label>
                <textarea
                  id="reg-history"
                  className="form-textarea"
                  placeholder="Past conditions, surgeries, or hospitalisations (leave blank if unknown)"
                  value={form.medicalHistory}
                  onChange={(e) => updateField('medicalHistory', e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-allergy-status">
                  Allergy status
                </label>
                <select
                  id="reg-allergy-status"
                  className="form-select"
                  value={form.allergyStatus}
                  onChange={(e) => updateField('allergyStatus', e.target.value)}
                >
                  <option value="not_assessed">Unknown / Not yet assessed</option>
                  <option value="none_reported">No known allergies confirmed</option>
                  <option value="recorded">Known allergies documented</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-allergies">
                  Allergies
                </label>
                <input
                  id="reg-allergies"
                  type="text"
                  className={`form-input ${errors.allergiesText ? 'form-input--error' : ''}`}
                  placeholder="Comma-separated allergies (e.g. Penicillin)"
                  value={form.allergiesText}
                  disabled={form.allergyStatus === 'none_reported'}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateField('allergiesText', val);
                    if (val.trim() && form.allergyStatus === 'not_assessed') {
                      updateField('allergyStatus', 'recorded');
                    }
                  }}
                />
                {errors.allergiesText && <span className="form-error">{errors.allergiesText}</span>}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-med-status">
                  Medication status
                </label>
                <select
                  id="reg-med-status"
                  className="form-select"
                  value={form.medicationStatus}
                  onChange={(e) => updateField('medicationStatus', e.target.value)}
                >
                  <option value="not_assessed">Unknown / Not yet assessed</option>
                  <option value="none_reported">No regular medications</option>
                  <option value="recorded">Current medications documented</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="reg-medications">
                  Current medications
                </label>
                <input
                  id="reg-medications"
                  type="text"
                  className={`form-input ${errors.medicationsText ? 'form-input--error' : ''}`}
                  placeholder="Comma-separated medications (e.g. Aspirin 75mg)"
                  value={form.medicationsText}
                  disabled={form.medicationStatus === 'none_reported'}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateField('medicationsText', val);
                    if (val.trim() && form.medicationStatus === 'not_assessed') {
                      updateField('medicationStatus', 'recorded');
                    }
                  }}
                />
                {errors.medicationsText && <span className="form-error">{errors.medicationsText}</span>}
              </div>
            </div>
          </section>

          {/* Section 4: Clinical Observations */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">4. Clinical Observations</h3>
                <p className="card-subtitle">Available vital signs, observation time, and recording staff</p>
              </div>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid-3">
                <div className="form-field">
                  <label className="form-label" htmlFor="reg-hr">Heart rate (bpm)</label>
                  <input
                    id="reg-hr"
                    type="number"
                    min={20}
                    max={260}
                    step={1}
                    className={`form-input ${errors.heartRate ? 'form-input--error' : ''}`}
                    placeholder="Not measured"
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
                    min={40}
                    max={280}
                    step={1}
                    className={`form-input ${errors.systolicBp ? 'form-input--error' : ''}`}
                    placeholder="Not measured"
                    value={form.systolicBp}
                    onChange={(e) => updateField('systolicBp', e.target.value)}
                  />
                  {errors.systolicBp && <span className="form-error">{errors.systolicBp}</span>}
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-dbp">Diastolic BP (mmHg)</label>
                  <input
                    id="reg-dbp"
                    type="number"
                    min={20}
                    max={180}
                    step={1}
                    className={`form-input ${errors.diastolicBp ? 'form-input--error' : ''}`}
                    placeholder="Not measured"
                    value={form.diastolicBp}
                    onChange={(e) => updateField('diastolicBp', e.target.value)}
                  />
                  {errors.diastolicBp && <span className="form-error">{errors.diastolicBp}</span>}
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-rr">Resp. rate (/min)</label>
                  <input
                    id="reg-rr"
                    type="number"
                    min={4}
                    max={70}
                    step={1}
                    className={`form-input ${errors.respiratoryRate ? 'form-input--error' : ''}`}
                    placeholder="Not measured"
                    value={form.respiratoryRate}
                    onChange={(e) => updateField('respiratoryRate', e.target.value)}
                  />
                  {errors.respiratoryRate && <span className="form-error">{errors.respiratoryRate}</span>}
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-spo2">SpO2 (%)</label>
                  <input
                    id="reg-spo2"
                    type="number"
                    min={40}
                    max={100}
                    step={1}
                    className={`form-input ${errors.spo2 ? 'form-input--error' : ''}`}
                    placeholder="Not measured"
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
                    min={30.0}
                    max={44.0}
                    step="0.1"
                    className={`form-input ${errors.temperature ? 'form-input--error' : ''}`}
                    placeholder="30.0 – 44.0 °C"
                    value={form.temperature}
                    onChange={(e) => updateField('temperature', e.target.value)}
                  />
                  {errors.temperature && <span className="form-error">{errors.temperature}</span>}
                </div>
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="reg-obs-time">Observation date &amp; time</label>
                  <input
                    id="reg-obs-time"
                    type="datetime-local"
                    className="form-input"
                    value={form.observationTime}
                    onChange={(e) => updateField('observationTime', e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="reg-recorder">Recording staff member</label>
                  <div
                    id="reg-recorder"
                    className="form-input"
                    style={{
                      background: 'var(--color-surface-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <UserCheck size={16} color="#2563EB" />
                    <span>{currentUser?.name || 'Signed-in staff'}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <button
            type="submit"
            className="btn btn-secondary"
            style={{ width: '100%', minHeight: '52px', fontSize: '1.05rem' }}
            disabled={isSubmitting}
          >
            <Save size={18} />
            {isSubmitting ? 'Saving Patient...' : 'Save Patient'}
          </button>
        </form>

        {/* Info Panel */}
        <aside className="registration-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="alert alert--info">
            <Sparkles size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Automatic Background Analysis</strong>
              <div style={{ marginTop: '4px', fontSize: '0.84rem' }}>
                Saving immediately adds the patient to the queue. AI intake review runs in the background without delaying clinical assessment.
              </div>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <h3 className="card-title">Missing Information Summary</h3>
              <span className="badge badge--warning tabular-nums">{missingWarnings.length}</span>
            </div>
            <div className="card-body">
              {missingWarnings.length === 0 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-success-text)', fontWeight: 600, fontSize: '0.9rem' }}>
                  <CheckCircle2 size={17} />
                  Core intake items recorded.
                </div>
              ) : (
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: 'var(--color-warning-text)', display: 'grid', gap: '6px' }}>
                  {missingWarnings.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                Intake timestamp: {formatDateTimeShort(new Date().toISOString())}
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
