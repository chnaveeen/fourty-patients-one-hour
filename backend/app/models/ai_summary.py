from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class AISummary(Base):
    """
    AI-generated intake summary and structured extraction draft.

    Safety rule: AI-generated documentation remains a non-diagnostic draft
    (is_approved=False) until reviewed and explicitly approved by qualified staff.
    """

    __tablename__ = "ai_summaries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    patient_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )

    summary_text: Mapped[str] = mapped_column(Text, nullable=False)
    structured_extraction: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    documented_facts: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    patient_reported_info: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    missing_information: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    unclear_or_contradictory: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    ai_flags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    warning_category: Mapped[str] = mapped_column(
        String(60), nullable=False, default="AI Analysis Pending/Failed", index=True
    )
    warning_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    warning_evidence: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    suggested_review_rank: Mapped[int | None] = mapped_column(Integer, nullable=True)

    source_language: Mapped[str] = mapped_column(String(32), nullable=False, default="en")
    target_language: Mapped[str | None] = mapped_column(String(32), nullable=True)
    translated_summary: Mapped[str | None] = mapped_column(Text, nullable=True)

    model_name: Mapped[str] = mapped_column(String(64), nullable=False)
    safety_disclaimer: Mapped[str] = mapped_column(String(500), nullable=False)

    # Background analysis job lifecycle + editable draft & explicit staff approval
    job_status: Mapped[str] = mapped_column(String(32), nullable=False, default="Completed", index=True)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft", index=True)
    is_approved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)

    created_by_staff_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("staff.id", ondelete="SET NULL"), nullable=True
    )
    edited_by_staff_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("staff.id", ondelete="SET NULL"), nullable=True
    )
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    approved_by_staff_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("staff.id", ondelete="SET NULL"), nullable=True
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    staff_review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
