import math
from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.dependencies import DomainError, pagination_params
from backend.app.models.user import Staff
from backend.app.schemas.user_schema import (
    LoginRequest,
    LogoutResponse,
    StaffCreate,
    StaffListResponse,
    StaffResponse,
    TokenResponse,
)
from backend.app.security.authentication import (
    authenticate_staff,
    create_access_token,
    get_current_staff,
    hash_password,
)
from backend.app.security.authorization import AccountStatus, StaffRole, require_roles
from backend.app.services.audit_service import record_audit_event

auth_router = APIRouter(prefix="/auth", tags=["Authentication"])
router = APIRouter(prefix="/staff", tags=["Staff"])


def _generate_staff_code(db: Session) -> str:
    max_id = db.scalar(select(func.max(Staff.id))) or 0
    candidate = f"STF-{101 + max_id}"
    while db.scalar(select(Staff.id).where(Staff.staff_code == candidate)) is not None:
        max_id += 1
        candidate = f"STF-{101 + max_id}"
    return candidate


@auth_router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate staff member and issue a JWT access token",
)
def login_staff(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    staff, failure_reason = authenticate_staff(db, payload.username, payload.password)

    if staff is None:
        record_audit_event(
            db,
            event_type="AUTH_LOGIN_FAILED",
            target_type="auth",
            actor_username=payload.username.strip() or None,
            target_id=payload.username.strip() or None,
            details={"reason": failure_reason or "INVALID_CREDENTIALS"},
            ip_address=client_ip,
        )
        if failure_reason == "ACCOUNT_INACTIVE":
            raise DomainError(
                status_code=status.HTTP_403_FORBIDDEN,
                code="ACCOUNT_INACTIVE",
                message="This staff account is inactive or suspended.",
            )
        raise DomainError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_CREDENTIALS",
            message="Invalid username or password.",
        )

    token, expires_in = create_access_token(
        staff_id=staff.id,
        username=staff.username,
        role=staff.role,
    )
    record_audit_event(
        db,
        event_type="AUTH_LOGIN_SUCCESS",
        target_type="auth",
        staff_id=staff.id,
        actor_username=staff.username,
        actor_role=staff.role,
        target_id=staff.staff_code,
        details={"role": staff.role},
        ip_address=client_ip,
    )

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=expires_in,
        staff=StaffResponse.model_validate(staff),
    )


@auth_router.get(
    "/me",
    response_model=StaffResponse,
    summary="Return the currently authenticated staff profile",
)
def get_me(current_staff: Staff = Depends(get_current_staff)):
    return StaffResponse.model_validate(current_staff)


@auth_router.post(
    "/logout",
    response_model=LogoutResponse,
    summary="Record staff logout event in audit log",
)
def logout_staff(
    request: Request,
    current_staff: Staff = Depends(get_current_staff),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    record_audit_event(
        db,
        event_type="AUTH_LOGOUT",
        target_type="auth",
        staff_id=current_staff.id,
        actor_username=current_staff.username,
        actor_role=current_staff.role,
        target_id=current_staff.staff_code,
        ip_address=client_ip,
    )
    return LogoutResponse(
        message="Logout event recorded. Discard the bearer token on the client."
    )


@router.get("", response_model=StaffListResponse, summary="List hospital staff accounts")
def list_staff(
    pagination: tuple[int, int] = Depends(pagination_params),
    role: StaffRole | None = Query(default=None, description="Filter by staff role"),
    account_status: AccountStatus | None = Query(default=None, description="Filter by account status"),
    _current_staff: Staff = Depends(
        require_roles(StaffRole.ADMINISTRATOR, StaffRole.DOCTOR, StaffRole.NURSE)
    ),
    db: Session = Depends(get_db),
):
    page, page_size = pagination
    stmt = select(Staff)
    count_stmt = select(func.count(Staff.id))

    if role is not None:
        stmt = stmt.where(Staff.role == role.value)
        count_stmt = count_stmt.where(Staff.role == role.value)

    if account_status is not None:
        stmt = stmt.where(Staff.account_status == account_status.value)
        count_stmt = count_stmt.where(Staff.account_status == account_status.value)

    total = db.scalar(count_stmt) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size

    rows = db.scalars(
        stmt.order_by(Staff.created_at.desc(), Staff.id.desc())
        .offset(offset)
        .limit(page_size)
    ).all()

    return StaffListResponse(
        items=[StaffResponse.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.post(
    "",
    response_model=StaffResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a hospital staff account (Administrator only)",
)
def create_staff(
    payload: StaffCreate,
    request: Request,
    current_staff: Staff = Depends(require_roles(StaffRole.ADMINISTRATOR)),
    db: Session = Depends(get_db),
):
    if db.scalar(select(Staff.id).where(Staff.username == payload.username)) is not None:
        raise DomainError(
            status_code=409,
            code="USERNAME_CONFLICT",
            message=f"Staff username '{payload.username}' is already registered.",
        )

    if db.scalar(select(Staff.id).where(Staff.email == str(payload.email))) is not None:
        raise DomainError(
            status_code=409,
            code="EMAIL_CONFLICT",
            message=f"Staff email '{payload.email}' is already registered.",
        )

    staff_code = payload.staff_code.strip() if payload.staff_code else _generate_staff_code(db)
    if db.scalar(select(Staff.id).where(Staff.staff_code == staff_code)) is not None:
        raise DomainError(
            status_code=409,
            code="STAFF_CODE_CONFLICT",
            message=f"Staff code '{staff_code}' already exists.",
        )

    staff = Staff(
        staff_code=staff_code,
        full_name=payload.full_name,
        username=payload.username,
        email=str(payload.email),
        password_hash=hash_password(payload.password),
        role=payload.role.value,
        account_status=payload.account_status.value,
    )
    db.add(staff)
    db.flush()

    client_ip = request.client.host if request.client else None
    record_audit_event(
        db,
        event_type="STAFF_CREATED",
        target_type="staff",
        staff_id=current_staff.id,
        actor_username=current_staff.username,
        actor_role=current_staff.role,
        target_id=staff.staff_code,
        details={"created_username": staff.username, "assigned_role": staff.role},
        ip_address=client_ip,
        commit=False,
    )

    db.commit()
    db.refresh(staff)
    return StaffResponse.model_validate(staff)
