"""Shared request dependencies: the logged-in ASHA, and ownership checks.

Every record belongs to one ASHA through its household. Asking for someone else's
record returns 404, the same as a record that does not exist.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from .db import get_db
from .models import Asha, AuditLog, AuthSession, Beneficiary, Household, Visit
from .security import token_hash


def current_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> Asha:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Please log in.")
    session = db.get(AuthSession, token_hash(authorization[7:].strip()))
    if not session or session.expires_at < datetime.now(timezone.utc):
        raise HTTPException(401, "Your session has ended. Please log in again.")
    return session.asha


def own_household(db: Session, household_id: int, user: Asha) -> Household:
    h = db.get(Household, household_id)
    if not h or h.asha_id != user.id:
        raise HTTPException(404, "Household not found")
    return h


def own_beneficiary(db: Session, beneficiary_id: int, user: Asha) -> Beneficiary:
    b = db.get(Beneficiary, beneficiary_id)
    if not b or b.household.asha_id != user.id:
        raise HTTPException(404, "Person not found")
    return b


def own_visit(db: Session, visit_id: int, user: Asha) -> Visit:
    v = db.get(Visit, visit_id)
    if not v or v.beneficiary.household.asha_id != user.id:
        raise HTTPException(404, "Visit not found")
    return v


def audit(db: Session, user: Asha | None, action: str, entity: str, entity_id: int | None = None, **details) -> None:
    """Record who did what. The caller commits."""
    db.add(AuditLog(asha_id=user.id if user else None, action=action, entity=entity,
                    entity_id=entity_id, details=details))
