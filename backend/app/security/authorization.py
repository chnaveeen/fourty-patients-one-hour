from enum import Enum


class StaffRole(str, Enum):
    """Permitted hospital staff roles for access control."""

    ADMINISTRATOR = "Administrator"
    DOCTOR = "Doctor"
    NURSE = "Nurse"
    INTAKE_STAFF = "Intake Staff"


class AccountStatus(str, Enum):
    """Account lifecycle status values for staff records."""

    ACTIVE = "active"
    INACTIVE = "inactive"
    SUSPENDED = "suspended"


ALLOWED_STAFF_ROLES = tuple(role.value for role in StaffRole)
