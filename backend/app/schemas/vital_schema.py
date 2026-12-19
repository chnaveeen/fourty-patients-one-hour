from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from backend.app.schemas.patient_schema import ClinicalPriorityLevel, WorkflowReviewStatus

WorkflowReviewCategory = Literal[
    "Immediate review",
    "Urgent review",
    "Routine review",
    "Needs review",
]

ConsciousnessLevel = Literal[
    "Alert",
    "Voice",
    "Pain",
    "Unresponsive",
    "Not assessed",
]


class VitalSignCreate(BaseModel):
    """Schema for recording a vital signs observation (partial measurements allowed)."""

    heart_rate: int | None = Field(default=None, ge=20, le=260)
    systolic_bp: int | None = Field(default=None, ge=40, le=280)
    diastolic_bp: int | None = Field(default=None, ge=20, le=180)
    respiratory_rate: int | None = Field(default=None, ge=4, le=70)
    spo2: int | None = Field(default=None, ge=40, le=100)
    temperature: float | None = Field(default=None, ge=30.0, le=44.0)
    pain_score: int | None = Field(default=None, ge=0, le=10)
    consciousness: ConsciousnessLevel | None = "Alert"
    recorded_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_at_least_one_measurement(self):
        has_numeric = any(
            getattr(self, field) is not None
            for field in (
                "heart_rate",
                "systolic_bp",
                "diastolic_bp",
                "respiratory_rate",
                "spo2",
                "temperature",
                "pain_score",
            )
        )
        if not has_numeric:
            raise ValueError("Provide at least one vital sign measurement.")
        return self


class VitalSignResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: int
    recorded_by_staff_id: int | None
    recorded_by_name: str
    recorded_at: datetime
    heart_rate: int | None
    systolic_bp: int | None
    diastolic_bp: int | None
    respiratory_rate: int | None
    spo2: int | None
    temperature: float | None
    pain_score: int | None
    consciousness: str | None
    notes: str | None
    missing_parameters: list[str]
    flagged_parameters: list[str]
    created_at: datetime


class ReassessmentCreate(BaseModel):
    outcome: str = Field(..., min_length=3, max_length=255)
    notes: str = Field(..., min_length=3, max_length=2000)
    new_review_category: WorkflowReviewCategory | None = None

    @field_validator("outcome", "notes")
    @classmethod
    def require_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class ReassessmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: int
    staff_id: int | None
    staff_name: str
    outcome: str
    notes: str
    previous_review_category: str
    new_review_category: str
    acknowledged: bool
    completed_at: datetime


class ClinicalPriorityAssignRequest(BaseModel):
    clinical_priority: ClinicalPriorityLevel
    review_status: WorkflowReviewStatus | None = None
    assigned_staff_id: int | None = Field(default=None, ge=1)
    reason: str = Field(..., min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def clean_priority_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Reason must be at least 3 characters.")
        return cleaned


class ReviewCategoryUpdateRequest(BaseModel):
    review_category: WorkflowReviewCategory
    reason: str = Field(..., min_length=5, max_length=500)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Reason must be at least 5 characters.")
        return cleaned
