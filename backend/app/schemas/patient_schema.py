from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AssessmentStatus = Literal["not_assessed", "none_reported", "recorded"]
WorkflowReviewCategory = Literal[
    "Immediate review",
    "Urgent review",
    "Routine review",
    "Needs review",
]
WorkflowReviewStatus = Literal[
    "Awaiting Staff Assessment",
    "Staff Review Required",
    "In Progress",
    "Reassessment Due",
    "Completed",
]
ClinicalPriorityLevel = Literal[
    "Unassigned",
    "Priority 1 - Immediate",
    "Priority 2 - Urgent",
    "Priority 3 - Semi-Urgent",
    "Priority 4 - Standard",
]


class PatientCreate(BaseModel):
    """Schema for patient intake registration (supports partial registration)."""

    patient_code: str | None = Field(default=None, min_length=2, max_length=32)
    full_name: str = Field(..., min_length=1, max_length=150)
    age: int | None = Field(default=None, ge=0, le=125)
    sex: str | None = Field(default=None, max_length=32)
    contact_info: str | None = Field(default=None, max_length=255)
    arrival_time: datetime | None = None

    chief_complaint: str = Field(..., min_length=1, max_length=500)
    onset_duration: str | None = Field(default=None, max_length=255)
    symptoms: list[str] = Field(default_factory=list)
    medical_history: str | None = Field(default=None, max_length=4000)
    additional_observations: str | None = Field(default=None, max_length=4000)

    allergies: list[str] = Field(default_factory=list)
    allergy_status: AssessmentStatus | None = None

    current_medications: list[str] = Field(default_factory=list)
    medication_status: AssessmentStatus | None = None

    # Staff-controlled workflow & clinical labels (never algorithmically determined)
    review_category: WorkflowReviewCategory = "Needs review"
    clinical_priority: ClinicalPriorityLevel = "Unassigned"
    review_status: WorkflowReviewStatus = "Awaiting Staff Assessment"
    assigned_staff_id: int | None = Field(default=None, ge=1)

    # Optional clinical observations captured during registration
    heart_rate: int | None = Field(default=None, ge=20, le=260)
    systolic_bp: int | None = Field(default=None, ge=40, le=280)
    diastolic_bp: int | None = Field(default=None, ge=20, le=180)
    respiratory_rate: int | None = Field(default=None, ge=4, le=70)
    spo2: int | None = Field(default=None, ge=40, le=100)
    temperature: float | None = Field(default=None, ge=30.0, le=44.0)
    pain_score: int | None = Field(default=None, ge=0, le=10)
    consciousness: str | None = Field(default=None, max_length=32)
    observation_time: datetime | None = None
    observation_notes: str | None = Field(default=None, max_length=1000)

    @field_validator("full_name", "chief_complaint")
    @classmethod
    def require_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank or whitespace only.")
        return cleaned

    @field_validator("sex", "contact_info", "medical_history", "patient_code", "onset_duration", "additional_observations", "observation_notes", "consciousness")
    @classmethod
    def normalize_optional_str(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("symptoms", "allergies", "current_medications")
    @classmethod
    def normalize_string_list(cls, items: list[str]) -> list[str]:
        return [item.strip() for item in items if item and item.strip()]

    @model_validator(mode="after")
    def align_assessment_statuses(self):
        if self.allergy_status is None:
            self.allergy_status = "recorded" if self.allergies else "not_assessed"
        if self.allergy_status == "recorded" and not self.allergies:
            raise ValueError(
                "Specify at least one allergy or set allergy_status to 'none_reported' or 'not_assessed'."
            )

        if self.medication_status is None:
            self.medication_status = "recorded" if self.current_medications else "not_assessed"
        if self.medication_status == "recorded" and not self.current_medications:
            raise ValueError(
                "Specify current medications or set medication_status to 'none_reported' or 'not_assessed'."
            )
        return self


class PatientUpdate(BaseModel):
    """Schema for updating an existing patient intake record."""

    full_name: str | None = Field(default=None, min_length=1, max_length=150)
    age: int | None = Field(default=None, ge=0, le=125)
    sex: str | None = Field(default=None, max_length=32)
    contact_info: str | None = Field(default=None, max_length=255)
    arrival_time: datetime | None = None

    chief_complaint: str | None = Field(default=None, min_length=1, max_length=500)
    onset_duration: str | None = Field(default=None, max_length=255)
    symptoms: list[str] | None = None
    medical_history: str | None = Field(default=None, max_length=4000)
    additional_observations: str | None = Field(default=None, max_length=4000)

    allergies: list[str] | None = None
    allergy_status: AssessmentStatus | None = None

    current_medications: list[str] | None = None
    medication_status: AssessmentStatus | None = None

    review_category: WorkflowReviewCategory | None = None
    review_status: WorkflowReviewStatus | None = None
    assigned_staff_id: int | None = Field(default=None, ge=1)

    @field_validator("full_name", "chief_complaint")
    @classmethod
    def validate_non_blank_if_provided(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank or whitespace only.")
        return cleaned

    @field_validator("sex", "contact_info", "medical_history", "onset_duration", "additional_observations")
    @classmethod
    def normalize_optional_str(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("symptoms", "allergies", "current_medications")
    @classmethod
    def normalize_optional_list(cls, items: list[str] | None) -> list[str] | None:
        if items is None:
            return None
        return [item.strip() for item in items if item and item.strip()]


class PatientResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_code: str
    full_name: str
    age: int | None
    sex: str | None
    contact_info: str | None
    arrival_time: datetime
    chief_complaint: str
    onset_duration: str | None = None
    symptoms: list[str]
    medical_history: str | None
    additional_observations: str | None = None
    allergies: list[str]
    allergy_status: str
    current_medications: list[str]
    medication_status: str
    review_category: str
    clinical_priority: str = "Unassigned"
    priority_assigned_by_staff_id: int | None = None
    priority_assigned_by_name: str | None = None
    priority_assigned_at: datetime | None = None
    priority_reason: str | None = None
    review_status: str = "Awaiting Staff Assessment"
    ai_status: str = "Pending"
    ai_flags: list[str] = Field(default_factory=list)
    ai_warning_category: str = "AI Analysis Pending/Failed"
    ai_warning_reason: str | None = None
    ai_warning_evidence: list[str] = Field(default_factory=list)
    ai_suggested_rank: int | None = None
    assigned_staff_id: int | None
    last_reassessment_at: datetime | None = None
    missing_fields: list[str] = Field(default_factory=list)
    is_archived: bool
    archived_at: datetime | None
    archive_reason: str | None
    created_at: datetime
    updated_at: datetime


class PatientListResponse(BaseModel):
    items: list[PatientResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class PatientArchiveResponse(BaseModel):
    id: int
    patient_code: str
    is_archived: bool
    archived_at: datetime
    archive_reason: str
    message: str
