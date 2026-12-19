import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AISummaryPanel from '../../frontend/src/components/AISummaryPanel';
import PotentialEmergencyPanel from '../../frontend/src/components/PotentialEmergencyPanel';
import RegisterPatientPage from '../../frontend/src/pages/RegisterPatientPage';
import { sortQueuePatients } from '../../frontend/src/utils/clinicalHelpers';
import {
  API_BASE_URL,
  apiClient,
  extractApiError,
  getStoredToken,
  setAuthFailureHandler,
  setStoredToken,
} from '../../frontend/src/services/apiClient';
import {
  mapBackendAISummaryToUi,
  mapBackendAuditToUi,
  mapBackendNotificationToUi,
  mapBackendPatientToUi,
  mapBackendReassessmentToUi,
  mapBackendStaffToUi,
  mapBackendVitalToUi,
  mapUiPatientCreateToBackend,
  mapUiVitalToBackend,
} from '../../frontend/src/services/mappers';
import {
  STAFF_ROLES,
  canApproveAISummary,
  canArchivePatient,
  canAssignClinicalPriority,
  canCreateStaff,
  canLogReassessment,
  canViewAuditLogs,
  canViewStaff,
} from '../../frontend/src/utils/permissions';
import LoginPage from '../../frontend/src/pages/LoginPage';
import { AppContext } from '../../frontend/src/context/AppContext';

describe('Phase 4 API client, mappers, and RBAC permissions', () => {
  beforeEach(() => {
    localStorage.clear();
    setAuthFailureHandler(null);
  });

  it('configures Axios base URL to http://127.0.0.1:8000/api/v1 and handles 401 expired token', async () => {
    expect(API_BASE_URL).toBe('http://127.0.0.1:8000/api/v1');
    expect(apiClient.defaults.baseURL).toBe('http://127.0.0.1:8000/api/v1');

    setStoredToken('expired-jwt-token');
    expect(getStoredToken()).toBe('expired-jwt-token');

    const onFailure = vi.fn();
    setAuthFailureHandler(onFailure);

    const rejectedHandler = apiClient.interceptors.response.handlers[0].rejected;
    await expect(
      rejectedHandler({
        config: { url: '/patients' },
        response: {
          status: 401,
          data: {
            error: {
              code: 'TOKEN_EXPIRED',
              message: 'Authentication token has expired.',
            },
          },
        },
      })
    ).rejects.toBeDefined();

    expect(getStoredToken()).toBeNull();
    expect(onFailure).toHaveBeenCalledWith({
      code: 'TOKEN_EXPIRED',
      message: 'Your session has ended. Please sign in again.',
    });
  });

  it('maps backend snake_case responses to frontend camelCase structures consistently', () => {
    const staff = mapBackendStaffToUi({
      id: 2,
      staff_code: 'STF-002',
      full_name: 'Dr. Elena Vance',
      username: 'doctor_demo',
      email: 'evance@hospital.example',
      role: 'Doctor',
      account_status: 'active',
      created_at: '2026-12-18T10:00:00Z',
    });
    expect(staff.id).toBe('STF-002');
    expect(staff.numericId).toBe(2);
    expect(staff.name).toBe('Dr. Elena Vance');

    const patient = mapBackendPatientToUi(
      {
        id: 10,
        patient_code: 'PT-1042',
        full_name: 'Synthetic Case #1042',
        age: null,
        sex: null,
        contact_info: null,
        arrival_time: '2026-12-18T10:05:00Z',
        chief_complaint: 'Chest tightness',
        symptoms: ['Chest tightness'],
        medical_history: null,
        allergies: [],
        allergy_status: 'not_assessed',
        current_medications: [],
        medication_status: 'not_assessed',
        review_category: 'Immediate review',
        assigned_staff_id: 2,
        missing_fields: ['age', 'allergies_not_assessed'],
        is_archived: false,
        archived_at: null,
        archive_reason: null,
        created_at: '2026-12-18T10:05:00Z',
        updated_at: '2026-12-18T10:05:00Z',
      },
      [staff]
    );

    expect(patient.id).toBe('PT-1042');
    expect(patient.assignedStaff).toBe('Dr. Elena Vance');
    expect(patient.reviewCategory).toBe('Immediate review');
    expect(patient.missingFieldLabels).toEqual(['Age', 'Allergy status not assessed']);

    const createPayload = mapUiPatientCreateToBackend(
      {
        displayName: 'Synthetic Case New',
        patientId: 'PT-2001',
        age: '44',
        sex: 'Female',
        contactInfo: 'ext 100',
        chiefComplaint: 'Ankle pain',
        symptomsText: 'Swelling, Pain',
        medicalHistory: 'None',
        allergyStatus: 'none_reported',
        allergiesText: '',
        medicationStatus: 'not_assessed',
        medicationsText: '',
        reviewCategory: 'Routine review',
        assignedStaff: 'Dr. Elena Vance',
      },
      [staff]
    );

    expect(createPayload).toMatchObject({
      patient_code: 'PT-2001',
      full_name: 'Synthetic Case New',
      age: 44,
      chief_complaint: 'Ankle pain',
      symptoms: ['Swelling', 'Pain'],
      allergy_status: 'none_reported',
      medication_status: 'not_assessed',
      review_category: 'Routine review',
      assigned_staff_id: 2,
    });

    const aiUi = mapBackendAISummaryToUi({
      id: 7,
      patient_id: 10,
      summary_text: 'Factual intake summary',
      structured_extraction: { documented_symptoms: ['Chest tightness'] },
      missing_information: ['age'],
      source_language: 'en',
      target_language: 'Spanish',
      translated_summary: 'Resumen de ingreso',
      model_name: 'gemini-3.5-flash-lite',
      safety_disclaimer: 'Not a diagnosis',
      status: 'draft',
      is_approved: false,
      created_at: '2026-12-18T10:06:00Z',
      updated_at: '2026-12-18T10:06:00Z',
    });
    expect(aiUi.summaryText).toBe('Factual intake summary');
    expect(aiUi.missingInformationLabels).toEqual(['Age']);

    const auditUi = mapBackendAuditToUi({
      id: 99,
      actor_username: 'doctor_demo',
      actor_role: 'Doctor',
      event_type: 'PATIENT_UPDATED',
      target_id: 'PT-1042',
      details: {
        changed_fields: {
          review_category: { previous: 'Needs review', new: 'Immediate review' },
        },
      },
      created_at: '2026-12-18T10:07:00Z',
    });
    expect(auditUi.staffMember).toBe('doctor_demo');
    expect(auditUi.action).toBe('Updated patient record');
    expect(auditUi.previousValue).toContain('Needs review');
    expect(auditUi.newValue).toContain('Immediate review');

    const vitalUi = mapBackendVitalToUi({
      id: 3,
      recorded_at: '2026-12-18T10:10:00Z',
      recorded_by_name: 'Marcus Reid, RN',
      heart_rate: 110,
      systolic_bp: 140,
      diastolic_bp: 88,
      respiratory_rate: 22,
      spo2: 92,
      temperature: null,
      pain_score: 5,
      consciousness: 'Alert',
      notes: 'Temp missing',
      missing_parameters: ['Temperature'],
      flagged_parameters: ['SpO2 (92)'],
    });
    expect(vitalUi.heartRate).toBe(110);
    expect(vitalUi.temperature).toBeNull();
    expect(vitalUi.flaggedParameters).toEqual(['SpO2 (92)']);
    expect(mapUiVitalToBackend({ heartRate: '90', spo2: '', consciousness: 'Alert' })).toMatchObject({
      heart_rate: 90,
      spo2: null,
      consciousness: 'Alert',
    });

    const reassessUi = mapBackendReassessmentToUi({
      id: 8,
      completed_at: '2026-12-18T10:20:00Z',
      staff_name: 'Dr. Elena Vance',
      outcome: 'Stable',
      notes: 'Reassessed at bedside',
      previous_review_category: 'Urgent review',
      new_review_category: 'Urgent review',
    });
    expect(reassessUi.staffName).toBe('Dr. Elena Vance');

    const notifUi = mapBackendNotificationToUi({
      id: 12,
      patient_code: 'PT-1042',
      notification_type: 'VITAL_ALERT',
      title: 'Vital Observation Alert',
      message: 'SpO2 low',
      severity: 'high',
      acknowledged: false,
      created_at: '2026-12-18T10:10:00Z',
    });
    expect(notifUi.patientId).toBe('PT-1042');
    expect(notifUi.acknowledged).toBe(false);
  });

  it('enforces role-based permissions across Administrator, Doctor, Nurse, and Intake Staff', () => {
    expect(canCreateStaff(STAFF_ROLES.ADMINISTRATOR)).toBe(true);
    expect(canCreateStaff(STAFF_ROLES.DOCTOR)).toBe(false);
    expect(canCreateStaff(STAFF_ROLES.NURSE)).toBe(false);
    expect(canCreateStaff(STAFF_ROLES.INTAKE_STAFF)).toBe(false);

    expect(canViewStaff(STAFF_ROLES.NURSE)).toBe(true);
    expect(canViewStaff(STAFF_ROLES.INTAKE_STAFF)).toBe(false);

    expect(canArchivePatient(STAFF_ROLES.ADMINISTRATOR)).toBe(true);
    expect(canArchivePatient(STAFF_ROLES.DOCTOR)).toBe(true);
    expect(canArchivePatient(STAFF_ROLES.NURSE)).toBe(false);
    expect(canArchivePatient(STAFF_ROLES.INTAKE_STAFF)).toBe(false);

    expect(canViewAuditLogs(STAFF_ROLES.ADMINISTRATOR)).toBe(true);
    expect(canViewAuditLogs(STAFF_ROLES.DOCTOR)).toBe(false);
    expect(canViewAuditLogs(STAFF_ROLES.NURSE)).toBe(false);
    expect(canViewAuditLogs(STAFF_ROLES.INTAKE_STAFF)).toBe(false);

    expect(canApproveAISummary(STAFF_ROLES.NURSE)).toBe(true);
    expect(canApproveAISummary(STAFF_ROLES.INTAKE_STAFF)).toBe(false);

    expect(canAssignClinicalPriority(STAFF_ROLES.ADMINISTRATOR)).toBe(true);
    expect(canAssignClinicalPriority(STAFF_ROLES.DOCTOR)).toBe(true);
    expect(canAssignClinicalPriority(STAFF_ROLES.NURSE)).toBe(false);
    expect(canAssignClinicalPriority(STAFF_ROLES.INTAKE_STAFF)).toBe(false);

    expect(canLogReassessment(STAFF_ROLES.NURSE)).toBe(true);
    expect(canLogReassessment(STAFF_ROLES.INTAKE_STAFF)).toBe(false);
  });
});

describe('Phase 4 UI integration components', () => {
  it('validates login form and displays invalid credential errors', async () => {
    const loginMock = vi.fn().mockRejectedValue(new Error('Invalid username or password.'));
    render(
      <MemoryRouter>
        <AppContext.Provider
          value={{
            login: loginMock,
            authError: '',
            clearAuthError: vi.fn(),
          }}
        >
          <LoginPage />
        </AppContext.Provider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /enter both your staff username and password/i
    );

    fireEvent.change(screen.getByLabelText(/staff username/i), {
      target: { value: 'doctor_demo' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'WrongPassword!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(loginMock).toHaveBeenCalledWith('doctor_demo', 'WrongPassword!');
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password.');
  });

  it('renders Gemini AI summary, missing warnings, edit/translate controls, and role-gated approval', async () => {
    const onGenerate = vi.fn().mockResolvedValue({});
    const onEdit = vi.fn().mockResolvedValue({});
    const onTranslate = vi.fn().mockResolvedValue({});
    const onApprove = vi.fn().mockResolvedValue({});

    const basePatient = {
      id: 'PT-1042',
      missingFieldLabels: ['Age', 'Allergy status not assessed'],
      aiSummary: {
        id: 5,
        summaryText: 'Synthetic ankle pain draft summary.',
        structuredExtraction: {
          documented_symptoms: ['Ankle swelling'],
          onset_and_duration: '1 hour ago',
          documented_history: 'None reported',
          documented_allergies: [],
          documented_medications: [],
        },
        missingInformationLabels: ['Age', 'Allergy status not assessed'],
        targetLanguage: 'Spanish',
        translatedSummary: 'Resumen sintético de dolor de tobillo.',
        modelName: 'gemini-3.5-flash-lite',
        safetyDisclaimer: 'AI-generated intake documentation aid only.',
        status: 'draft',
        isApproved: false,
        createdAt: '2026-12-18T10:00:00Z',
      },
    };

    // Intake Staff: can edit & translate, CANNOT approve
    const { rerender } = render(
      <AISummaryPanel
        patient={basePatient}
        currentUser={{ role: 'Intake Staff' }}
        onGenerate={onGenerate}
        onEdit={onEdit}
        onTranslate={onTranslate}
        onApprove={onApprove}
      />
    );

    expect(screen.getByText(/Missing Information \(2 items\)/i)).toBeInTheDocument();
    expect(screen.getByText('Synthetic ankle pain draft summary.')).toBeInTheDocument();
    expect(screen.getByText('Resumen sintético de dolor de tobillo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /approve summary/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /analyse with ai/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry ai analysis/i })).not.toBeInTheDocument();

    // Edit draft
    fireEvent.click(screen.getByRole('button', { name: /edit draft/i }));
    fireEvent.change(screen.getByLabelText(/summary text/i), {
      target: { value: 'Edited synthetic summary text.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => {
      expect(onEdit).toHaveBeenCalledWith('PT-1042', 5, {
        summaryText: 'Edited synthetic summary text.',
        translatedSummary: 'Resumen sintético de dolor de tobillo.',
      });
    });

    // Translate
    fireEvent.click(screen.getByRole('button', { name: /^translate$/i }));
    await waitFor(() => {
      expect(onTranslate).toHaveBeenCalledWith('PT-1042', 5, 'Spanish');
    });

    // Doctor: CAN approve
    rerender(
      <AISummaryPanel
        patient={basePatient}
        currentUser={{ role: 'Doctor' }}
        onGenerate={onGenerate}
        onEdit={onEdit}
        onTranslate={onTranslate}
        onApprove={onApprove}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /approve summary/i }));
    await waitFor(() => {
      expect(onApprove).toHaveBeenCalledWith('PT-1042', 5, {
        approved: true,
        reviewNotes: 'Verified against intake record',
      });
    });

    // When background AI analysis fails, display friendly unavailable notice and Retry button ONLY
    const onRetry = vi.fn().mockResolvedValue({});
    rerender(
      <AISummaryPanel
        patient={{ ...basePatient, aiStatus: 'Failed', aiSummary: null, aiSummaries: [] }}
        currentUser={{ role: 'Doctor' }}
        onGenerate={onGenerate}
        onEdit={onEdit}
        onTranslate={onTranslate}
        onApprove={onApprove}
        onRetry={onRetry}
      />
    );
    expect(
      screen.getByText(/AI analysis is temporarily unavailable\. Staff can continue patient assessment\./i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry ai analysis/i }));
    await waitFor(() => expect(onRetry).toHaveBeenCalledWith('PT-1042'));

    // Renders Potential Emergency Warnings prominently with warning reason, evidence, missing info, time, ack status & separate priority
    render(
      <MemoryRouter>
        <PotentialEmergencyPanel
          patients={[
            {
              id: 'PT-9001',
              displayName: 'Synthetic Emergency Case',
              chiefComplaint: 'Central chest tightness and diaphoresis',
              clinicalPriority: 'Unassigned',
              reviewStatus: 'Awaiting Staff Assessment',
              assignedStaff: 'Dr. Elena Vance',
              aiWarningCategory: 'Potential Emergency Warning',
              aiWarningReason: 'Documented SpO2 89% with central chest tightness',
              aiWarningEvidence: ['SpO2 89%', 'Chest tightness'],
              missingFieldLabels: ['Age', 'Allergy status not assessed'],
              aiSummary: { updatedAt: '2026-12-18T10:15:00Z', unclearOrContradictory: [] },
            },
          ]}
          notifications={[
            {
              id: 55,
              patientId: 'PT-9001',
              notificationType: 'AI_EMERGENCY_WARNING',
              acknowledged: false,
            },
          ]}
          protocolStatus={{
            approvedProtocolConfigured: false,
            protocolNotice: 'No institutionally validated hospital triage protocol is configured.',
          }}
          canAssignPriority
          canAcknowledge
          onEditPriority={vi.fn()}
          onAcknowledgeNotification={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByRole('region', { name: /Potential Emergency Warnings/i })).toBeInTheDocument();
    expect(screen.getByText(/Documented SpO2 89% with central chest tightness/i)).toBeInTheDocument();
    expect(screen.getByText(/Missing or unclear information:/i)).toBeInTheDocument();
    expect(screen.getByText(/Staff-Assigned Clinical Priority:/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Acknowledge Warning/i })).toBeInTheDocument();

    // Line-wise queue ordering: Emergency -> Urgent -> Additional Assessment -> Normal -> Completed
    const ordered = sortQueuePatients([
      { id: 'P-COMP', clinicalPriority: 'Priority 1 - Immediate', reviewStatus: 'Completed', arrivalTime: '2026-12-18T10:00:00Z' },
      { id: 'P-NORM', clinicalPriority: 'Unassigned', aiWarningCategory: 'No AI Warning Identified', arrivalTime: '2026-12-18T10:01:00Z' },
      { id: 'P-URG', clinicalPriority: 'Unassigned', aiWarningCategory: 'Urgent Staff Review Suggested', arrivalTime: '2026-12-18T10:02:00Z' },
      { id: 'P-EMG', clinicalPriority: 'Unassigned', aiWarningCategory: 'Potential Emergency Warning', arrivalTime: '2026-12-18T10:03:00Z' },
      { id: 'P-P1', clinicalPriority: 'Priority 1 - Immediate', aiWarningCategory: 'No AI Warning Identified', arrivalTime: '2026-12-18T10:04:00Z' },
    ]);
    expect(ordered.map((p) => p.id)).toEqual(['P-P1', 'P-EMG', 'P-URG', 'P-NORM', 'P-COMP']);
  });

  it('extracts field-level validation errors cleanly and handles RegisterPatientPage partial save, error retention, and duplicate clicks', async () => {
    const parsed = extractApiError({
      response: {
        status: 422,
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed.',
            details: [{ field: 'body.temperature', message: 'Input should be less than or equal to 44' }],
          },
        },
      },
    });
    expect(parsed.fieldErrors.temperature).toContain('Temperature (°C)');
    expect(parsed.message).toContain('Temperature (°C)');

    // 1. Failed save keeps entered values and shows actionable error
    const errWithFields = new Error('Temperature (°C): Must be <= 44');
    errWithFields.fieldErrors = { temperature: 'Must be <= 44' };
    const registerFail = vi.fn().mockRejectedValueOnce(errWithFields);

    const { rerender } = render(
      <MemoryRouter>
        <AppContext.Provider
          value={{
            currentUser: { name: 'Hannah Okafor', role: 'Intake Staff' },
            registerPatient: registerFail,
          }}
        >
          <RegisterPatientPage />
        </AppContext.Provider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/patient name/i), { target: { value: 'Fictional Partial Case' } });
    fireEvent.change(screen.getByLabelText(/main complaint/i), { target: { value: 'Sudden dizziness' } });
    fireEvent.click(screen.getByRole('button', { name: /save patient/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Temperature \(°C\)/i);
    expect(screen.getByLabelText(/patient name/i)).toHaveValue('Fictional Partial Case');

    // 2. Successful partial save shows generated ID and prevents duplicate submission while in-flight
    let resolveSave;
    const registerSuccess = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );

    rerender(
      <MemoryRouter>
        <AppContext.Provider
          value={{
            currentUser: { name: 'Hannah Okafor', role: 'Intake Staff' },
            registerPatient: registerSuccess,
          }}
        >
          <RegisterPatientPage />
        </AppContext.Provider>
      </MemoryRouter>
    );

    const saveBtn = screen.getByRole('button', { name: /save patient/i });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);
    expect(registerSuccess).toHaveBeenCalledTimes(1);

    resolveSave({ id: 'PT-2026', displayName: 'Fictional Partial Case' });
    expect(await screen.findByText(/Assigned Patient ID: PT-2026/i)).toBeInTheDocument();
  });
});
