import math
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.dependencies import pagination_params
from backend.app.models.user import Staff
from backend.app.schemas.user_schema import StaffCreate, StaffListResponse, StaffResponse
from backend.app.security.authentication import hash_password
from backend.app.security.authorization import AccountStatus, StaffRole
from backend.app.services.patient_service import DomainError

router = APIRouter(prefix="/staff", tags=["Staff"])


def _generate_staff_code(db: Session) -> str:
    max_id = db.scalar(select(func.max(Staff.id))) or 0
    candidate = f"STF-{101 + max_id}"
    while db.scalar(select(Staff.id).where(Staff.staff_code == candidate)) is not None:
        max_id += 1
        candidate = f"STF-{101 + max_id}"
    return candidate


@router.get("", response_model=StaffListResponse, summary="List hospital staff accounts")
def list_staff(
    pagination: tuple[int, int] = Depends(pagination_params),
    role: StaffRole | None = Query(default=None, description="Filter by staff role"),
    account_status: AccountStatus | None = Query(default=None, description="Filter by account status"),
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
    summary="Create a hospital staff account",
)
def create_staff(
    payload: StaffCreate,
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
    db.commit()
    db.refresh(staff)
    return StaffResponse.model_validate(staff)
