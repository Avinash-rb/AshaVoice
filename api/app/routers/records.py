"""All completed visits, searchable."""
from __future__ import annotations

from datetime import date, datetime, time
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..deps import current_user
from ..engine.claims import month_bounds
from ..models import Asha, Beneficiary, Household, Visit
from ..serialize import visit_summary

router = APIRouter()


@router.get("/records")
def records(
    q: Optional[str] = Query(default=None, max_length=60),
    template: Optional[str] = Query(default=None, max_length=40),
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    alerts: bool = False,
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    user: Asha = Depends(current_user),
    db: Session = Depends(get_db),
):
    query = (db.query(Visit).join(Beneficiary).join(Household)
             .options(selectinload(Visit.beneficiary).selectinload(Beneficiary.household))
             .filter(Household.asha_id == user.id, Visit.status == "done"))
    if template:
        query = query.filter(Visit.template_id == template)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(Beneficiary.name.ilike(like), Household.head_name.ilike(like)))
    if month:
        start, end = month_bounds(month)
        # month boundaries at local (Indian) midnight, not UTC
        lo, hi = (datetime.combine(d, time.min).astimezone() for d in (start, end))
        query = query.filter(Visit.done_at >= lo, Visit.done_at < hi)
    rows = query.order_by(Visit.done_at.desc()).all()
    if alerts:
        rows = [v for v in rows if v.alerts]
    total = len(rows)
    today = date.today()
    items = []
    for v in rows[(page - 1) * size: page * size]:
        s = visit_summary(v, today)
        s["answered"] = len(v.answers or {})
        s["sources"] = sorted({(e or {}).get("source") for e in (v.evidence or {}).values()} - {None})
        items.append(s)
    return {"items": items, "total": total, "page": page, "size": size}
