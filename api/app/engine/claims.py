"""Monthly incentive claim, built from completed visits and the rates table."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime

from sqlalchemy.orm import Session, selectinload

from ..models import Asha, Beneficiary, Household, IncentiveRate, Visit
from .templates import all_templates


def local_date(dt: datetime) -> date:
    """Calendar date in the server's time zone (TZ in docker-compose), not UTC."""
    return dt.astimezone().date()


def month_bounds(month: str) -> tuple[date, date]:
    start = datetime.strptime(month, "%Y-%m").date().replace(day=1)
    end = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
    return start, end


def asha_visits(db: Session, asha: Asha) -> list[Visit]:
    return (
        db.query(Visit)
        .join(Beneficiary)
        .join(Household)
        .options(selectinload(Visit.beneficiary).selectinload(Beneficiary.household))
        .filter(Household.asha_id == asha.id)
        .order_by(Visit.beneficiary_id, Visit.template_id, Visit.seq_index)
        .all()
    )


def compute_claims(db: Session, asha: Asha, month: str, visits: list[Visit] | None = None) -> dict:
    start, end = month_bounds(month)
    rates = {r.code: r for r in db.query(IncentiveRate).filter(IncentiveRate.state == asha.state)}
    visits = visits if visits is not None else asha_visits(db, asha)
    templates = all_templates()
    lines: list[dict] = []

    by_template: dict[str, list[Visit]] = defaultdict(list)
    for v in visits:
        by_template[v.template_id].append(v)

    for tid, t in templates.items():
        inc = t.get("incentive")
        if not inc:
            continue
        rate = rates.get(inc["code"])
        amount = float(rate.amount) if rate else 0.0
        tv = by_template.get(tid, [])

        if inc["when"] == "each_visit":
            for v in tv:
                if v.status == "done" and v.done_at and start <= local_date(v.done_at) < end:
                    lines.append(_line(t, inc, rate, amount, v.beneficiary, "earned", v.seq_label, [v],
                                       {"done": 1, "total": 1}))

        elif inc["when"] == "all_scheduled_done":
            by_person: dict[int, list[Visit]] = defaultdict(list)
            for v in tv:
                by_person[v.beneficiary_id].append(v)
            for vs in by_person.values():
                done = [v for v in vs if v.status == "done"]
                if not done:
                    continue
                person = vs[0].beneficiary
                progress = {"done": len(done), "total": len(vs)}
                last = max(v.done_at for v in done if v.done_at)
                if len(done) == len(vs):
                    if start <= local_date(last) < end:
                        lines.append(_line(t, inc, rate, amount, person, "earned", "All visits done", vs, progress))
                elif local_date(last) < end:
                    remaining = [v for v in vs if v.status != "done"]
                    nxt = min(remaining, key=lambda v: v.due_date)
                    detail = f"{len(remaining)} visit(s) left; next {nxt.seq_label} due {nxt.due_date:%d %b}"
                    lines.append(_line(t, inc, rate, amount, person, "pending", detail, vs, progress))

    done_in_month = sorted(
        (v for v in visits if v.status == "done" and v.done_at and start <= local_date(v.done_at) < end),
        key=lambda v: v.done_at,
        reverse=True,
    )
    completed = [
        {
            "visit_id": v.id,
            "beneficiary": {"id": v.beneficiary.id, "name": v.beneficiary.name},
            "template_id": v.template_id,
            "title": templates[v.template_id]["title"] if v.template_id in templates else {"en": v.template_id},
            "seq_label": v.seq_label,
            "done_at": v.done_at.isoformat(),
            "alerts": len(v.alerts or []),
            "pays": (templates.get(v.template_id, {}).get("incentive") or {}).get("when"),
        }
        for v in done_in_month
    ]
    earned = sum(line["amount"] for line in lines if line["status"] == "earned")
    pending = sum(line["amount"] for line in lines if line["status"] == "pending")
    return {
        "month": month,
        "asha": {"id": asha.id, "name": asha.name, "village": asha.village, "state": asha.state},
        "lines": lines,
        "completed": completed,
        "total_earned": earned,
        "total_pending": pending,
        "note": "Amounts are illustrative placeholders. Real rates differ by state; set them in incentive_rates.",
    }


def _line(t, inc, rate, amount, person: Beneficiary, status: str, detail: str, visits: list[Visit],
          progress: dict) -> dict:
    return {
        "code": inc["code"],
        "template_id": t["id"],
        "title": t["title"],
        "rule": inc["when"],
        "description": rate.description if rate else inc["code"],
        "beneficiary": {"id": person.id, "name": person.name},
        "status": status,
        "detail": detail,
        "amount": amount,
        "progress": progress,
        "visit_ids": [v.id for v in visits],
    }
