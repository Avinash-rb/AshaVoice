from __future__ import annotations

from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..deps import audit, current_user, own_beneficiary
from ..engine.scheduler import expected_delivery, reschedule
from ..models import Asha, Beneficiary, Household
from ..serialize import household, patient_summary, trends, visit_detail, visit_summary

router = APIRouter(prefix="/patients")


@router.get("")
def list_patients(
    q: Optional[str] = Query(default=None, max_length=60),
    kind: Optional[Literal["woman", "child", "pregnant"]] = None,
    risk: Optional[Literal["high", "watch"]] = None,
    user: Asha = Depends(current_user),
    db: Session = Depends(get_db),
):
    query = (db.query(Beneficiary).join(Household).filter(Household.asha_id == user.id)
             .options(selectinload(Beneficiary.visits), selectinload(Beneficiary.household),
                      selectinload(Beneficiary.mother)))
    if kind == "pregnant":
        query = query.filter(Beneficiary.kind == "woman", Beneficiary.lmp.isnot(None))
    elif kind:
        query = query.filter(Beneficiary.kind == kind)
    if q and q.strip():
        term = q.strip()
        like = f"%{term}%"
        # pg_trgm similarity also finds names that speech recognition spelled differently
        query = query.filter(or_(Beneficiary.name.ilike(like), Household.head_name.ilike(like),
                                 func.similarity(Beneficiary.name, term) > 0.25))
    today = date.today()
    rows = [patient_summary(b, today) for b in query.order_by(Beneficiary.name).all()]
    if risk == "high":
        rows = [r for r in rows if r["risk"] == "high"]
    elif risk == "watch":
        rows = [r for r in rows if r["risk"] in ("high", "watch")]
    counts = {"all": len(rows)}
    return {"items": rows, "counts": counts}


@router.get("/{patient_id}")
def patient_detail(patient_id: int, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    b = own_beneficiary(db, patient_id, user)
    today = date.today()
    visits = sorted(b.visits, key=lambda v: (v.due_date, v.seq_index))
    return {
        **patient_summary(b, today),
        "household": household(b.household),
        "mother": {"id": b.mother.id, "name": b.mother.name} if b.mother else None,
        "children": [{"id": c.id, "name": c.name, "dob": c.dob.isoformat() if c.dob else None} for c in b.children],
        "visits": [visit_detail(v) if v.status == "done" else visit_summary(v, today) for v in visits],
        "trends": trends(b),
    }


class PatientPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    phone: Optional[str] = Field(default=None, pattern=r"^[0-9+ -]{6,15}$")
    dob: Optional[date] = None
    lmp: Optional[date] = None

    @field_validator("dob", "lmp")
    @classmethod
    def not_future(cls, v):
        if v and v > date.today():
            raise ValueError("Date cannot be in the future")
        return v


@router.patch("/{patient_id}")
def update_patient(patient_id: int, body: PatientPatch, user: Asha = Depends(current_user),
                   db: Session = Depends(get_db)):
    b = own_beneficiary(db, patient_id, user)
    changed = body.model_dump(exclude_unset=True)
    dates_changed = False
    if "name" in changed and body.name:
        b.name = body.name.strip()
    if "phone" in changed:
        b.phone = body.phone
    if "dob" in changed and b.kind == "child" and body.dob and body.dob != b.dob:
        b.dob, dates_changed = body.dob, True
    if "lmp" in changed and b.kind == "woman" and body.lmp != b.lmp:
        b.lmp, dates_changed = body.lmp, True
        b.edd = expected_delivery(body.lmp) if body.lmp else None
    if dates_changed:
        reschedule(db, b, date.today())
    audit(db, user, "person_updated", "beneficiary", b.id, fields=sorted(changed), rescheduled=dates_changed)
    db.commit()
    db.refresh(b)
    return patient_summary(b, date.today())


class CardIn(BaseModel):
    notes: list[str] = Field(default_factory=list, max_length=30)
    blood_group: Optional[str] = Field(default=None, max_length=5)


@router.put("/{patient_id}/emergency-card")
def update_card(patient_id: int, body: CardIn, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    b = own_beneficiary(db, patient_id, user)
    card = dict(b.emergency_card or {})
    card["notes"] = [n.strip()[:200] for n in body.notes if n.strip()]
    if body.blood_group is not None:
        card["blood_group"] = body.blood_group.strip().upper() or None
    b.emergency_card = card
    audit(db, user, "emergency_card_updated", "beneficiary", b.id)
    db.commit()
    return card


