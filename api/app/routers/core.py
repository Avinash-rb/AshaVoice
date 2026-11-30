from __future__ import annotations

from datetime import date, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session, selectinload

from ..config import DEMO_MODE
from ..db import get_db
from ..deps import audit, current_user, own_household
from ..engine.claims import local_date
from ..engine.scheduler import expected_delivery, schedule_for
from ..engine.templates import all_templates, get_template
from ..llm import client as llm
from ..models import Asha, Beneficiary, Household, Visit
from ..seed import seed
from ..serialize import household, patient_summary, person, visit_summary

router = APIRouter()

UPCOMING_DAYS = 7


@router.get("/health")
def health():
    return {"ok": True, "llm": llm.status()}


@router.get("/today")
def today(user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    today_ = date.today()
    visits = (
        db.query(Visit)
        .join(Beneficiary)
        .join(Household)
        .options(selectinload(Visit.beneficiary).selectinload(Beneficiary.household))
        .filter(Household.asha_id == user.id)
        .all()
    )
    groups: dict[str, list] = {"overdue": [], "due": [], "in_progress": [], "upcoming": []}
    for v in sorted(visits, key=lambda v: (v.due_date, v.id)):
        if v.status in ("pending", "in_progress") and v.due_date <= today_ + timedelta(days=UPCOMING_DAYS):
            s = visit_summary(v, today_)
            groups.setdefault(s["status"], []).append(s)
    month_start = today_.replace(day=1)
    done_today = sum(1 for v in visits if v.status == "done" and v.done_at and local_date(v.done_at) == today_)
    done_month = sum(1 for v in visits if v.status == "done" and v.done_at and local_date(v.done_at) >= month_start)

    people = {v.beneficiary.id: v.beneficiary for v in visits}
    high_risk = [p for p in (patient_summary(b, today_) for b in people.values()) if p["risk"] == "high"]
    return {
        "date": today_.isoformat(),
        "asha": {"id": user.id, "name": user.name, "village": user.village, "state": user.state},
        "stats": {
            "to_do": len(groups["due"]) + len(groups["overdue"]) + len(groups["in_progress"]),
            "overdue": len(groups["overdue"]),
            "done_today": done_today,
            "done_month": done_month,
            "high_risk": len(high_risk),
        },
        "high_risk": high_risk[:5],
        **groups,
    }


# ---------------------------------------------------------------- households
class HouseholdIn(BaseModel):
    head_name: str = Field(min_length=2, max_length=80)
    village: Optional[str] = Field(default=None, max_length=80)
    phone: Optional[str] = Field(default=None, pattern=r"^[0-9+ -]{6,15}$")


class MemberIn(BaseModel):
    kind: Literal["woman", "child"]
    name: str = Field(min_length=2, max_length=80)
    phone: Optional[str] = Field(default=None, pattern=r"^[0-9+ -]{6,15}$")
    dob: Optional[date] = None
    lmp: Optional[date] = None
    mother_id: Optional[int] = None

    @field_validator("dob")
    @classmethod
    def dob_ok(cls, v):
        if v and not (date.today() - timedelta(days=5 * 366) <= v <= date.today()):
            raise ValueError("Date of birth must be within the last 5 years and not in the future")
        return v

    @field_validator("lmp")
    @classmethod
    def lmp_ok(cls, v):
        if v and not (date.today() - timedelta(days=300) <= v <= date.today()):
            raise ValueError("LMP must be within the last 300 days and not in the future")
        return v


@router.get("/households")
def households(user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    rows = (db.query(Household).options(selectinload(Household.members))
            .filter(Household.asha_id == user.id).order_by(Household.head_name).all())
    return [{**household(h), "members": [person(m) for m in h.members]} for h in rows]


@router.post("/households", status_code=201)
def create_household(body: HouseholdIn, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    h = Household(asha_id=user.id, head_name=body.head_name.strip(), village=(body.village or user.village).strip(),
                  phone=body.phone)
    db.add(h)
    db.flush()
    audit(db, user, "household_created", "household", h.id, head_name=h.head_name)
    db.commit()
    return {**household(h), "members": []}


@router.get("/households/{household_id}")
def household_detail(household_id: int, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    h = own_household(db, household_id, user)
    today_ = date.today()
    members = []
    for m in sorted(h.members, key=lambda b: (b.kind != "woman", b.id)):
        visits = sorted(m.visits, key=lambda v: (v.template_id, v.seq_index))
        members.append({**patient_summary(m, today_), "visits": [visit_summary(v, today_) for v in visits]})
    return {**household(h), "members": members}


@router.post("/households/{household_id}/members", status_code=201)
def add_member(household_id: int, body: MemberIn, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    h = own_household(db, household_id, user)
    if body.kind == "child" and not body.dob:
        raise HTTPException(422, "A child needs a date of birth.")
    mother = None
    if body.mother_id is not None:
        mother = next((m for m in h.members if m.id == body.mother_id and m.kind == "woman"), None)
        if mother is None:
            raise HTTPException(422, "The mother must be a woman in the same household.")
    b = Beneficiary(household=h, kind=body.kind, name=body.name.strip(), phone=body.phone,
                    dob=body.dob if body.kind == "child" else None,
                    lmp=body.lmp if body.kind == "woman" else None,
                    edd=expected_delivery(body.lmp) if body.kind == "woman" and body.lmp else None,
                    mother=mother, emergency_card={})
    db.add(b)
    db.flush()
    created = schedule_for(db, b, skip_before=date.today() - timedelta(days=7))
    audit(db, user, "person_registered", "beneficiary", b.id, kind=b.kind, visits_scheduled=len(created))
    db.commit()
    return {**patient_summary(b, date.today()), "visits_scheduled": len(created)}


# ---------------------------------------------------------------- templates, demo
@router.get("/templates")
def templates(user: Asha = Depends(current_user)):
    return [{"id": t["id"], "version": t["version"], "title": t["title"], "subject": t["subject"]}
            for t in all_templates().values()]


@router.get("/templates/{template_id}")
def template(template_id: str, version: int | None = None, user: Asha = Depends(current_user),
             db: Session = Depends(get_db)):
    try:
        return get_template(template_id, version, db)
    except KeyError:
        raise HTTPException(404, "Template not found")


@router.post("/demo/reset")
def demo_reset(user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    """Re-create the demo households with dates relative to today. Logins are kept."""
    if not DEMO_MODE:
        raise HTTPException(403, "Demo reset is disabled.")
    seed(db, reset=True)
    audit(db, user, "demo_reset", "system")
    db.commit()
    return {"ok": True}
