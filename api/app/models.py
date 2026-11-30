from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, Numeric, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def _created():
    return mapped_column(DateTime(timezone=True), server_default=func.now())


class Asha(Base):
    __tablename__ = "ashas"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(Text, unique=True)  # login ID, e.g. ASHA1001
    name: Mapped[str] = mapped_column(Text)
    village: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(Text)
    phone: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    role: Mapped[str] = mapped_column(Text, default="asha")  # asha | anm (Phase 2)
    pin_hash: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = _created()

    households: Mapped[list[Household]] = relationship(back_populates="asha", cascade="all, delete-orphan")


class AuthSession(Base):
    """Login sessions. Only a SHA-256 of the token is stored."""

    __tablename__ = "auth_sessions"

    token_hash: Mapped[str] = mapped_column(Text, primary_key=True)
    asha_id: Mapped[int] = mapped_column(ForeignKey("ashas.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = _created()
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    asha: Mapped[Asha] = relationship()


class AuditLog(Base):
    __tablename__ = "audit_log"
    __table_args__ = (Index("ix_audit_asha_at", "asha_id", "at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    asha_id: Mapped[Optional[int]] = mapped_column(ForeignKey("ashas.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(Text)
    entity: Mapped[str] = mapped_column(Text)
    entity_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    at: Mapped[datetime] = _created()
    details: Mapped[dict] = mapped_column(JSONB, default=dict)


class Household(Base):
    __tablename__ = "households"

    id: Mapped[int] = mapped_column(primary_key=True)
    asha_id: Mapped[int] = mapped_column(ForeignKey("ashas.id", ondelete="CASCADE"), index=True)
    village: Mapped[str] = mapped_column(Text)
    head_name: Mapped[str] = mapped_column(Text)
    phone: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = _created()

    asha: Mapped[Asha] = relationship(back_populates="households")
    members: Mapped[list[Beneficiary]] = relationship(back_populates="household", cascade="all, delete-orphan")


class Beneficiary(Base):
    __tablename__ = "beneficiaries"
    __table_args__ = (
        Index("ix_beneficiaries_name_trgm", "name", postgresql_using="gin", postgresql_ops={"name": "gin_trgm_ops"}),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    household_id: Mapped[int] = mapped_column(ForeignKey("households.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(Text)  # 'woman' | 'child'
    name: Mapped[str] = mapped_column(Text)
    phone: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    dob: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    lmp: Mapped[Optional[date]] = mapped_column(Date, nullable=True)  # last menstrual period
    edd: Mapped[Optional[date]] = mapped_column(Date, nullable=True)  # expected delivery date
    mother_id: Mapped[Optional[int]] = mapped_column(ForeignKey("beneficiaries.id", ondelete="SET NULL"), nullable=True)
    emergency_card: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    household: Mapped[Household] = relationship(back_populates="members")
    mother: Mapped[Optional[Beneficiary]] = relationship(remote_side=[id], back_populates="children")
    children: Mapped[list[Beneficiary]] = relationship(back_populates="mother")
    visits: Mapped[list[Visit]] = relationship(back_populates="beneficiary", cascade="all, delete-orphan")


class FormTemplate(Base):
    __tablename__ = "form_templates"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    version: Mapped[int] = mapped_column(Integer, primary_key=True)
    definition: Mapped[dict] = mapped_column(JSONB)


class Visit(Base):
    __tablename__ = "visits"
    __table_args__ = (Index("ix_visits_due_status", "due_date", "status"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    beneficiary_id: Mapped[int] = mapped_column(ForeignKey("beneficiaries.id", ondelete="CASCADE"), index=True)
    template_id: Mapped[str] = mapped_column(Text)
    template_version: Mapped[int] = mapped_column(Integer)
    seq_index: Mapped[int] = mapped_column(Integer, default=0)
    seq_label: Mapped[str] = mapped_column(Text, default="")
    due_date: Mapped[date] = mapped_column(Date)
    done_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_by: Mapped[Optional[int]] = mapped_column(ForeignKey("ashas.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(Text, default="pending")  # pending | in_progress | done
    mode: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # guided | listen
    consent: Mapped[Optional[bool]] = mapped_column(nullable=True)
    consent_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    answers: Mapped[dict] = mapped_column(JSONB, default=dict)
    evidence: Mapped[dict] = mapped_column(JSONB, default=dict)  # {field: {quote, source, check}}
    alerts: Mapped[list] = mapped_column(JSONB, default=list)
    extra_notes: Mapped[list] = mapped_column(JSONB, default=list)
    transcript: Mapped[str] = mapped_column(Text, default="")
    # For follow-up visits: which visit and danger signs triggered it.
    origin: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    beneficiary: Mapped[Beneficiary] = relationship(back_populates="visits")


class IncentiveRate(Base):
    __tablename__ = "incentive_rates"

    state: Mapped[str] = mapped_column(Text, primary_key=True)
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    amount: Mapped[float] = mapped_column(Numeric(10, 2))
    description: Mapped[str] = mapped_column(Text)
