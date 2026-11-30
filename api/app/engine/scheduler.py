"""Create due visits from a beneficiary's dates (birth date for children, LMP for pregnancies)."""
from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy.orm import Session

from ..models import Beneficiary, Visit
from .templates import all_templates

PREGNANCY_DAYS = 280
GRACE_DAYS = 2  # a visit done within 2 days of its due date counts as on time


def expected_delivery(lmp: date) -> date:
    return lmp + timedelta(days=PREGNANCY_DAYS)


def offsets_in_days(schedule: dict) -> list[int]:
    if "offsets_days" in schedule:
        return list(schedule["offsets_days"])
    if "offsets_weeks" in schedule:
        return [w * 7 for w in schedule["offsets_weeks"]]
    if "offsets_months" in schedule:
        return [round(m * 30.44) for m in schedule["offsets_months"]]
    return []


def schedule_for(db: Session, b: Beneficiary, skip_before: date | None = None) -> list[Visit]:
    """Add pending visits for every template whose subject and anchor date match.
    `skip_before`: when registering someone new, don't create visits that were due long ago."""
    created: list[Visit] = []
    existing = {(v.template_id, v.seq_index) for v in b.visits}
    for t in all_templates().values():
        sched = t.get("schedule")
        if not sched or t["subject"] != b.kind:
            continue
        anchor = getattr(b, sched["anchor"], None)
        if anchor is None:
            continue
        labels = sched.get("labels", [])
        for i, offset in enumerate(offsets_in_days(sched)):
            due = anchor + timedelta(days=offset)
            if (t["id"], i) in existing or (skip_before and due < skip_before):
                continue
            v = Visit(
                beneficiary=b,
                template_id=t["id"],
                template_version=t["version"],
                seq_index=i,
                seq_label=labels[i] if i < len(labels) else f"#{i + 1}",
                due_date=due,
                status="pending",
                answers={},
                evidence={},
                alerts=[],
                extra_notes=[],
                transcript="",
            )
            db.add(v)
            created.append(v)
    return created


def reschedule(db: Session, b: Beneficiary, today: date) -> None:
    """After a date correction: drop visits not yet started and schedule again."""
    for v in list(b.visits):
        if v.status == "pending":
            b.visits.remove(v)
            db.delete(v)
    db.flush()
    schedule_for(db, b, skip_before=today - timedelta(days=7))


FOLLOWUP_ID = "referral_followup"


def schedule_referral_followup(db: Session, v: Visit, alerts: list[dict], today: date) -> Visit | None:
    """After a visit with a 'refer' danger sign, add a check-up visit for tomorrow:
    did the family reach the facility, and how is the patient now?
    (Follow-up tasks are a core idea of the Community Health Toolkit.)"""
    refer = [a for a in alerts if a.get("severity") == "refer"]
    t = all_templates().get(FOLLOWUP_ID)
    if not refer or t is None:
        return None
    b = v.beneficiary
    if any(x.template_id == FOLLOWUP_ID and x.status in ("pending", "in_progress") for x in b.visits):
        return None  # one open follow-up at a time
    n = sum(1 for x in b.visits if x.template_id == FOLLOWUP_ID)
    f = Visit(
        beneficiary=b, template_id=FOLLOWUP_ID, template_version=t["version"], seq_index=n,
        seq_label=f"Check {n + 1}", due_date=today + timedelta(days=1), status="pending",
        answers={}, evidence={}, alerts=[], extra_notes=[], transcript="",
        origin={"visit_id": v.id, "template_id": v.template_id, "seq_label": v.seq_label,
                "alerts": [{"id": a["id"], "severity": a["severity"], "msg": a["msg"]} for a in refer]},
    )
    db.add(f)
    return f


def display_status(v: Visit, today: date) -> str:
    """pending visits become due / overdue / upcoming for display."""
    if v.status != "pending":
        return v.status
    if v.due_date < today:
        return "overdue"
    if v.due_date == today:
        return "due"
    return "upcoming"
