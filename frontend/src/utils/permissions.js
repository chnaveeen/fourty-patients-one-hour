export const STAFF_ROLES = {
  ADMINISTRATOR: 'Administrator',
  DOCTOR: 'Doctor',
  NURSE: 'Nurse',
  INTAKE_STAFF: 'Intake Staff',
};

export function canViewStaff(role) {
  return [
    STAFF_ROLES.ADMINISTRATOR,
    STAFF_ROLES.DOCTOR,
    STAFF_ROLES.NURSE,
  ].includes(role);
}

export function canCreateStaff(role) {
  return role === STAFF_ROLES.ADMINISTRATOR;
}

export function canArchivePatient(role) {
  return [STAFF_ROLES.ADMINISTRATOR, STAFF_ROLES.DOCTOR].includes(role);
}

export function canViewAuditLogs(role) {
  return role === STAFF_ROLES.ADMINISTRATOR;
}

export function canAssignClinicalPriority(role) {
  return [STAFF_ROLES.ADMINISTRATOR, STAFF_ROLES.DOCTOR].includes(role);
}

export function canLogReassessment(role) {
  return [
    STAFF_ROLES.ADMINISTRATOR,
    STAFF_ROLES.DOCTOR,
    STAFF_ROLES.NURSE,
  ].includes(role);
}

export function canApproveAISummary(role) {
  return [
    STAFF_ROLES.ADMINISTRATOR,
    STAFF_ROLES.DOCTOR,
    STAFF_ROLES.NURSE,
  ].includes(role);
}

export function canAcknowledgeWarnings(role) {
  return [
    STAFF_ROLES.ADMINISTRATOR,
    STAFF_ROLES.DOCTOR,
    STAFF_ROLES.NURSE,
  ].includes(role);
}

export function canManagePatients(role) {
  return Object.values(STAFF_ROLES).includes(role);
}

export function canUseAISummaries(role) {
  return Object.values(STAFF_ROLES).includes(role);
}
