"""Turn database rows into JSON for the web app."""
from __future__ import annotations

from datetime import date

from .engine.claims import local_date
from .engine.scheduler import display_status
from .engine.templates import all_templates, get_template
from .models import Asha, Beneficiary, Household, Visit


def user_dict(a: Asha) -> dict:
    return {"id": a.id, "code": a.code, "name": a.name, "village": a.village, "state": a.state, "role": a.role}


def person(b: Beneficiary) -> dict:
    return {
        "id": b.id,
        "kind": b.kind,
        "name": b.name,
        "phone": b.phone,
        "dob": b.dob.isoformat() if b.dob else None,
        "lmp": b.lmp.isoformat() if b.lmp else None,
        "edd": b.edd.isoformat() if b.edd else None,
        "mother_id": b.mother_id,
        "mother_name": b.mother.name if b.mother else None,
        "household_id": b.household_id,
        "emergency_card": b.emergency_card or {},
    }


def household(h: Household) -> dict:
    return {"id": h.id, "village": h.village, "head_name": h.head_name, "phone": h.phone}


def visit_summary(v: Visit, today: date | None = None) -> dict:
    today = today or date.today()
    t = get_template(v.template_id, v.template_version)
    b = v.beneficiary
    return {
        "id": v.id,
        "template_id": v.template_id,
        "template_version": v.template_version,
        "template_title": t["title"],
        "subject": t["subject"],
        "seq_label": v.seq_label,
        "due_date": v.due_date.isoformat(),
        "done_at": v.done_at.isoformat() if v.done_at else None,
        "status": display_status(v, today),
        "mode": v.mode,
        "alerts": v.alerts or [],
        "origin": v.origin,
        "beneficiary": person(b),
        "household": household(b.household),
    }


def visit_detail(v: Visit) -> dict:
    d = visit_summary(v)
    d.update(
        {
            "consent": v.consent,
            "answers": v.answers or {},
            "evidence": v.evidence or {},
            "extra_notes": v.extra_notes or [],
            "transcript": v.transcript or "",
            "template": get_template(v.template_id, v.template_version),
            "context": visit_context(v),
        }
    )
    return d


def visit_context(v: Visit) -> dict:
    """What the form's rules may use besides this visit's answers:
    _ctx  = the person's stage (baby's age in days, weeks of pregnancy) on the visit day
    _prev = answers from this person's previous completed visit of the same form
    So questions adapt: e.g. "jaundice better now?" is asked only if the last visit found jaundice."""
    b = v.beneficiary
    ref = local_date(v.done_at) if v.done_at else date.today()
    ctx = {}
    if b.dob:
        ctx["age_days"] = (ref - b.dob).days
    if b.lmp:
        ctx["weeks"] = (ref - b.lmp).days // 7
    earlier = [x for x in b.visits if x.template_id == v.template_id and x.id != v.id and x.status == "done"
               and x.done_at and (v.done_at is None or x.done_at < v.done_at)]
    prev = max(earlier, key=lambda x: x.done_at) if earlier else None
    return {"_ctx": ctx, "_prev": dict(prev.answers or {}) if prev else {}}


# ---------------------------------------------------------------- patients
def latest_done(b: Beneficiary) -> dict[str, Visit]:
    """The most recent completed visit per form type."""
    latest: dict[str, Visit] = {}
    for v in b.visits:
        if v.status == "done" and v.done_at:
            cur = latest.get(v.template_id)
            if cur is None or v.done_at > cur.done_at:
                latest[v.template_id] = v
    return latest


def current_alerts(b: Beneficiary) -> list[dict]:
    """Alerts from the latest visit of each form: what is still a concern today."""
    out = []
    for v in latest_done(b).values():
        for a in v.alerts or []:
            out.append({**a, "visit_id": v.id, "seq_label": v.seq_label, "date": local_date(v.done_at).isoformat()})
    order = {"refer": 0, "watch": 1, "advise": 2}
    return sorted(out, key=lambda a: order.get(a["severity"], 9))


def risk_level(alerts: list[dict]) -> str:
    sev = {a["severity"] for a in alerts}
    return "high" if "refer" in sev else "watch" if "watch" in sev else "normal"


def patient_summary(b: Beneficiary, today: date) -> dict:
    visits = sorted(b.visits, key=lambda v: (v.due_date, v.seq_index))
    done = [v for v in visits if v.status == "done" and v.done_at]
    upcoming = [v for v in visits if v.status in ("pending", "in_progress")]
    last = max(done, key=lambda v: v.done_at) if done else None
    nxt = upcoming[0] if upcoming else None
    alerts = current_alerts(b)
    return {
        **person(b),
        "household": household(b.household),
        "visits_done": len(done),
        "visits_total": len(visits),
        "last_visit": {
            "id": last.id, "seq_label": last.seq_label, "template_id": last.template_id,
            "date": local_date(last.done_at).isoformat(),
        } if last else None,
        "next_visit": {
            "id": nxt.id, "seq_label": nxt.seq_label, "template_id": nxt.template_id,
            "due_date": nxt.due_date.isoformat(), "status": display_status(nxt, today),
        } if nxt else None,
        "alerts": alerts,
        "risk": risk_level(alerts),
    }


def trends(b: Beneficiary) -> list[dict]:
    """Number and BP readings across completed visits, for charts on the profile."""
    out = []
    by_template: dict[str, list[Visit]] = {}
    for v in sorted((v for v in b.visits if v.status == "done" and v.done_at), key=lambda v: v.done_at):
        by_template.setdefault(v.template_id, []).append(v)
    templates = all_templates()
    for tid, vs in by_template.items():
        t = templates.get(tid)
        if not t:
            continue
        for f in t["fields"]:
            if f["type"] == "number":
                pts = [_pt(v, v.answers.get(f["key"])) for v in vs if isinstance(v.answers.get(f["key"]), (int, float))]
                if len(pts) >= 2:
                    out.append({"template_id": tid, "field": f["key"], "label": f["label"], "unit": f.get("unit"),
                                "series": [{"name": f["label"], "points": pts}]})
            elif f["type"] == "bp":
                readings = [(v, v.answers.get(f["key"])) for v in vs if isinstance(v.answers.get(f["key"]), dict)]
                if len(readings) >= 2:
                    out.append({
                        "template_id": tid, "field": f["key"], "label": f["label"], "unit": "mmHg",
                        "series": [
                            {"name": {"en": "Systolic", "hi": "ऊपर"}, "points": [_pt(v, r["sys"]) for v, r in readings]},
                            {"name": {"en": "Diastolic", "hi": "नीचे"}, "points": [_pt(v, r["dia"]) for v, r in readings]},
                        ],
                    })
    return out


def _pt(v: Visit, value) -> dict:
    return {"visit_id": v.id, "label": v.seq_label, "date": local_date(v.done_at).isoformat(), "value": value}
