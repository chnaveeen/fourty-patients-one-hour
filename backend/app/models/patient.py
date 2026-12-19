from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Patient(Base):
    """
    Patient intake record model.

    Supports partial registration without treating unrecorded values as normal.
    Deletion is implemented as controlled archival (is_archived) to preserve clinical traceability.
    """

    __tablename__ = "patients"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    patient_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sex: Mapped[str | None] = mapped_column(String(32), nullable=True)
    contact_info: Mapped[str | None] = mapped_column(String(255), nullable=True)
    arrival_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )

    chief_complaint: Mapped[str] = mapped_column(String(500), nullable=False)
    onset_duration: Mapped[str | None] = mapped_column(String(255), nullable=True)
    symptoms: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    medical_history: Mapped[str | None] = mapped_column(Text, nullable=True)
    additional_observations: Mapped[str | None] = mapped_column(Text, nullable=True)

    allergies: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    allergy_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="not_assessed"
    )

    current_medications: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    medication_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="not_assessed"
    )

    # Staff-controlled workflow & clinical protocol priority labels (never algorithmically determined)
    review_category: Mapped[str] = mapped_column(
        String(40), nullable=False, default="Needs review", index=True
    )
    clinical_priority: Mapped[str] = mapped_column(
        String(60), nullable=False, default="Unassigned", index=True
    )
    priority_assigned_by_staff_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("staff.id", ondelete="SET NULL"), nullable=True
    )
    priority_assigned_by_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    priority_assigned_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    priority_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    review_status: Mapped[str] = mapped_column(
        String(48), nullable=False, default="Awaiting Staff Assessment", index=True
    )

    # Automatic background Gemini analysis status, warnings, and non-diagnostic flags
    ai_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="Pending", index=True
    )
    ai_flags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    ai_warning_category: Mapped[str] = mapped_column(
        String(60), nullable=False, default="AI Analysis Pending/Failed", index=True
    )
    ai_warning_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_warning_evidence: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    ai_suggested_rank: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Relationship preparation for staff assignment & future clinical modules
    assigned_staff_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("staff.id", ondelete="SET NULL"), nullable=True, index=True
    )
    assigned_staff = relationship(
        "Staff",
        back_populates="assigned_patients",
        foreign_keys=[assigned_staff_id],
    )

    last_reassessment_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )

    vital_signs = relationship(
        "VitalSign",
        back_populates="patient",
        order_by="desc(VitalSign.recorded_at)",
        cascade="all, delete-orphan",
    )
    reassessments = relationship(
        "Reassessment",
        back_populates="patient",
        order_by="desc(Reassessment.completed_at)",
        cascade="all, delete-orphan",
    )

    # Controlled archival flags instead of irreversible deletion of clinical records
    is_archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    archive_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
