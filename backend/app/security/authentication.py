from datetime import datetime, timedelta, timezone
import bcrypt
from fastapi import Depends, status
from fastapi.security import OAuth2PasswordBearer
import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.config import get_settings
from backend.app.database import get_db
from backend.app.models.user import Staff
from backend.app.security.authorization import AccountStatus
from backend.app.dependencies import DomainError

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


def hash_password(plain_password: str) -> str:
    """Hash a plain-text password using bcrypt with an auto-generated salt."""
    if not plain_password or len(plain_password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(plain_password.encode("utf-8"), salt)
    return hashed.decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plain-text password against a stored bcrypt hash."""
    if not plain_password or not password_hash:
        return False
    return bcrypt.checkpw(
        plain_password.encode("utf-8"),
        password_hash.encode("utf-8"),
    )


def create_access_token(
    *,
    staff_id: int,
    username: str,
    role: str,
    expires_delta: timedelta | None = None,
) -> tuple[str, int]:
    """Generate a signed HS256 JWT access token and return (token, expires_in_seconds)."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    delta = expires_delta if expires_delta is not None else timedelta(
        minutes=settings.access_token_expire_minutes
    )
    expire_at = now + delta

    payload = {
        "sub": str(staff_id),
        "username": username,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire_at.timestamp()),
    }
    token = jwt.encode(
        payload,
        settings.effective_jwt_secret,
        algorithm=settings.jwt_algorithm,
    )
    return token, max(0, int(delta.total_seconds()))


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token, raising structured 401 errors on failure."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.effective_jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "role", "username"]},
        )
        return payload
    except jwt.ExpiredSignatureError as exc:
        raise DomainError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="TOKEN_EXPIRED",
            message="Authentication token has expired. Please sign in again.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise DomainError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_TOKEN",
            message="Invalid or malformed authentication token.",
        ) from exc


def authenticate_staff(db: Session, username: str, password: str) -> tuple[Staff | None, str | None]:
    """
    Validate staff credentials against stored bcrypt password hash.

    Returns (staff, failure_reason_code). Never leaks whether username exists in HTTP messages.
    """
    cleaned_username = username.strip()
    if not cleaned_username or not password:
        return None, "INVALID_CREDENTIALS"

    staff = db.scalar(select(Staff).where(Staff.username == cleaned_username))
    if staff is None:
        return None, "INVALID_CREDENTIALS"

    if not verify_password(password, staff.password_hash):
        return None, "INVALID_CREDENTIALS"

    if staff.account_status != AccountStatus.ACTIVE.value:
        return None, "ACCOUNT_INACTIVE"

    return staff, None


def get_current_staff(
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Staff:
    """FastAPI dependency returning the authenticated active Staff member."""
    if not token:
        raise DomainError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="NOT_AUTHENTICATED",
            message="Authentication credentials were not provided.",
        )

    payload = decode_access_token(token)
    try:
        staff_id = int(payload["sub"])
    except (ValueError, KeyError, TypeError) as exc:
        raise DomainError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_TOKEN",
            message="Invalid token subject claim.",
        ) from exc

    staff = db.scalar(select(Staff).where(Staff.id == staff_id))
    if staff is None:
        raise DomainError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_TOKEN",
            message="Authenticated staff account no longer exists.",
        )

    if staff.account_status != AccountStatus.ACTIVE.value:
        raise DomainError(
            status_code=status.HTTP_403_FORBIDDEN,
            code="ACCOUNT_INACTIVE",
            message="Staff account is inactive or suspended.",
        )

    return staff
