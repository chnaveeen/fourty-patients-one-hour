from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from backend.app.security.authorization import AccountStatus, StaffRole


class StaffBase(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    username: str = Field(..., min_length=3, max_length=80, pattern=r"^[a-zA-Z0-9._-]+$")
    email: EmailStr
    role: StaffRole
    account_status: AccountStatus = AccountStatus.ACTIVE

    @field_validator("full_name", "username")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class StaffCreate(StaffBase):
    staff_code: str | None = Field(default=None, min_length=2, max_length=32)
    password: str = Field(..., min_length=8, max_length=128)


class StaffResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    staff_code: str
    full_name: str
    username: str
    email: EmailStr
    role: str
    account_status: str
    created_at: datetime
    updated_at: datetime


class StaffListResponse(BaseModel):
    items: list[StaffResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=80)
    password: str = Field(..., min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    staff: StaffResponse


class LogoutResponse(BaseModel):
    message: str

