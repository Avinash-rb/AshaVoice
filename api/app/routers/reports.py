from __future__ import annotations

from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from jinja2 import Environment, FileSystemLoader, select_autoescape
from sqlalchemy.orm import Session

from ..db import get_db
from ..engine import rules
from ..engine.claims import compute_claims
from ..engine.templates import get_template
from ..deps import current_user, own_visit
from ..models import Asha
from ..serialize import visit_context

router = APIRouter()

env = Environment(
    loader=FileSystemLoader(Path(__file__).resolve().parent.parent / "reports"),
    autoescape=select_autoescape(["html"]),
)


def format_value(field: dict, value) -> str:
    if value is None:
        return "—"
    t = field["type"]
    if t == "yesno":
        return "हाँ / Yes" if value else "नहीं / No"
    if t == "choice":
        for o in field.get("options", []):
            if o["key"] == value:
                return f"{o['label'].get('hi', '')} / {o['label'].get('en', value)}".strip(" /")
        return str(value)
    if t == "bp":
        return f"{value.get('sys')}/{value.get('dia')} mmHg"
    if t == "number" and field.get("unit") == "days":
        return f"{value} दिन / {value} day{'' if value == 1 else 's'}"
    if t == "number" and field.get("unit"):
        return f"{value} {field['unit']}"
    return str(value)


@router.get("/visits/{visit_id}/report", response_class=HTMLResponse)
def visit_report(visit_id: int, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    v = own_visit(db, visit_id, user)
    t = get_template(v.template_id, v.template_version, db)
    answers = v.answers or {}
    evidence = v.evidence or {}
    rows = []
    context = visit_context(v)
    for i, f in enumerate(rules.visible_fields(t, answers, context), start=1):
        ev = evidence.get(f["key"]) or {}
        rows.append(
            {
                "n": i,
                "label_hi": f["label"].get("hi", ""),
                "label_en": f["label"].get("en", f["key"]),
                "value": format_value(f, answers.get(f["key"])),
                "missing": answers.get(f["key"]) is None,
                "quote": ev.get("quote"),
                "source": ev.get("source"),
            }
        )
    b = v.beneficiary
    alerts = v.alerts if v.status == "done" else rules.danger_alerts(t, answers, context)
    html = env.get_template("visit_report.html").render(
        t=t,
        v=v,
        b=b,
        h=b.household,
        asha=b.household.asha,
        rows=rows,
        alerts=alerts,
        generated=date.today().isoformat(),
    )
    return HTMLResponse(html)


@router.get("/claims")
def claims(month: str | None = None, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    month = month or date.today().strftime("%Y-%m")
    try:
        return compute_claims(db, user, month)
    except ValueError:
        raise HTTPException(400, "month must look like 2026-11")
