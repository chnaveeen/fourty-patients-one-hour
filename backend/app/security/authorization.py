from enum import Enum
from typing import TYPE_CHECKING
from fastapi import Depends, status

from backend.app.dependencies import DomainError

if TYPE_CHECKING:
    from backend.app.models.user import Staff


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

# Explicit role-based permission matrix for Phase 2 & Phase 3 endpoints
ROLE_PERMISSIONS: dict[StaffRole, set[str]] = {
    StaffRole.ADMINISTRATOR: {
        "patients:read",
        "patients:create",
        "patients:update",
        "patients:archive",
        "staff:read",
        "staff:create",
        "audit:read",
        "ai:generate",
        "ai:edit",
        "ai:translate",
        "ai:approve",
    },
    StaffRole.DOCTOR: {
        "patients:read",
        "patients:create",
        "patients:update",
        "patients:archive",
        "staff:read",
        "ai:generate",
        "ai:edit",
        "ai:translate",
        "ai:approve",
    },
    StaffRole.NURSE: {
        "patients:read",
        "patients:create",
        "patients:update",
        "staff:read",
        "ai:generate",
        "ai:edit",
        "ai:translate",
        "ai:approve",
    },
    StaffRole.INTAKE_STAFF: {
        "patients:read",
        "patients:create",
        "patients:update",
        "ai:generate",
        "ai:edit",
        "ai:translate",
    },
}


def require_roles(*allowed_roles: StaffRole):
    """FastAPI dependency factory enforcing role-based access control."""
    allowed_values = {role.value for role in allowed_roles}

    # Deferred imports avoid circular dependency between models, authentication, and authorization
    from backend.app.models.user import Staff
    from backend.app.security.authentication import get_current_staff

    def _role_checker(current_staff: "Staff" = Depends(get_current_staff)) -> "Staff":
        if current_staff.role not in allowed_values:
            raise DomainError(
                status_code=status.HTTP_403_FORBIDDEN,
                code="INSUFFICIENT_PERMISSIONS",
                message=(
                    f"Role '{current_staff.role}' does not have permission to perform this action."
                ),
            )
        return current_staff

    return _role_checker
