"""Numbers for the analytics screen, all computed from this ASHA's own records."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import current_user
from ..engine.claims import asha_visits, compute_claims, local_date
from ..engine.scheduler import GRACE_DAYS
from ..engine.templates import all_templates
from ..models import Asha, AuditLog, Beneficiary, Household
from ..serialize import patient_summary

router = APIRouter()


def _short(msg: dict) -> dict:
    """'Not feeding well: refer…' -> 'Not feeding well'."""
    return {k: v.split(":")[0].split("(")[0].strip() for k, v in msg.items()}


def _months_back(today: date, n: int) -> list[str]:
    y, m, out = today.year, today.month, []
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    return list(reversed(out))


@router.get("/analytics")
def analytics(user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    today = date.today()
    templates = all_templates()
    visits = asha_visits(db, user)
    done = [v for v in visits if v.status == "done" and v.done_at]
    month_start = today.replace(day=1)

    # --- headline numbers
    done_month = [v for v in done if local_date(v.done_at) >= month_start]
    pending = [v for v in visits if v.status in ("pending", "in_progress")]
    overdue = [v for v in pending if v.due_date < today]
    recent = [v for v in done if local_date(v.done_at) >= today - timedelta(days=90)]
    on_time = [v for v in recent if local_date(v.done_at) <= v.due_date + timedelta(days=GRACE_DAYS)]

    people = {v.beneficiary.id: v.beneficiary for v in visits}
    summaries = [patient_summary(b, today) for b in people.values()]
    high_risk = [s for s in summaries if s["risk"] == "high"]

    # --- visits done per week, last 8 weeks (weeks start on Monday)
    this_monday = today - timedelta(days=today.weekday())
    weeks = [this_monday - timedelta(weeks=i) for i in range(7, -1, -1)]
    per_week = []
    for start in weeks:
        end = start + timedelta(days=7)
        counts = Counter(v.template_id for v in done if start <= local_date(v.done_at) < end)
        per_week.append({"week_start": start.isoformat(), **{tid: counts.get(tid, 0) for tid in templates}})

    # --- danger signs found, last 90 days
    signs: Counter = Counter()
    sign_info: dict = {}
    for v in recent:
        for a in v.alerts or []:
            if a["severity"] not in ("refer", "watch"):
                continue  # advice is not a danger sign
            key = (v.template_id, a["id"])
            signs[key] += 1
            sign_info[key] = {"severity": a["severity"], "label": _short(a["msg"])}
    danger = [{"template_id": tid, "id": aid, "count": n, **sign_info[(tid, aid)]}
              for (tid, aid), n in signs.most_common(8)]

    # --- coverage per programme: of visits due by today, how many are done
    coverage = []
    for tid, t in templates.items():
        tv = [v for v in visits if v.template_id == tid and v.due_date <= today]
        n_done = sum(1 for v in tv if v.status == "done")
        coverage.append({"template_id": tid, "title": t["title"], "due": len(tv), "done": n_done,
                         "overdue": sum(1 for v in tv if v.status != "done")})

    # --- how answers were captured (visits recorded in the app; demo history excluded)
    sources: Counter = Counter()
    for v in done:
        for e in (v.evidence or {}).values():
            s = (e or {}).get("source")
            if s in ("parser", "ai", "manual"):
                sources[s] += 1
    modes = Counter(v.mode for v in done if v.mode and any(
        (e or {}).get("source") in ("parser", "ai", "manual") for e in (v.evidence or {}).values()))

    # --- incentive earned per month, last 6 months
    incentives = []
    for ym in _months_back(today, 6):
        c = compute_claims(db, user, ym, visits)
        incentives.append({"month": ym, "earned": c["total_earned"]})

    # --- by status of the people looked after
    population = defaultdict(int)
    everyone = db.query(Beneficiary).join(Household).filter(Household.asha_id == user.id).all()
    for b in everyone:
        if b.kind == "child":
            population["children"] += 1
        elif b.lmp:
            population["pregnant"] += 1
        else:
            population["mothers"] += 1

    activity = (db.query(AuditLog).filter(AuditLog.asha_id == user.id)
                .order_by(AuditLog.at.desc()).limit(12).all())
    demo_history = any((e or {}).get("source") == "seed" for v in done for e in (v.evidence or {}).values())

    return {
        "date": today.isoformat(),
        "kpis": {
            "done_month": len(done_month),
            "due_today": sum(1 for v in pending if v.due_date == today),
            "overdue": len(overdue),
            "high_risk": len(high_risk),
            "on_time_rate": round(100 * len(on_time) / len(recent)) if recent else None,
            "earned_month": incentives[-1]["earned"] if incentives else 0,
            "people": len(everyone),
        },
        "population": dict(population),
        "templates": {tid: t["title"] for tid, t in templates.items()},
        "per_week": per_week,
        "danger": danger,
        "coverage": coverage,
        "sources": dict(sources),
        "modes": dict(modes),
        "incentives": incentives,
        "high_risk": high_risk[:10],
        "activity": [{"action": a.action, "entity": a.entity, "entity_id": a.entity_id,
                      "at": a.at.isoformat(), "details": a.details} for a in activity],
        "demo_history": demo_history,
    }
