from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import CONTEXT_CHARS
from ..db import get_db
from ..deps import audit, current_user, own_visit
from ..engine import parser, rules
from ..engine.scan import scan
from ..engine.scheduler import schedule_referral_followup
from ..engine.templates import field_map, get_template
from ..llm.client import LLMUnavailable
from ..llm.extract import clean_notes, extract, quote_in_text
from ..models import Asha, Visit
from ..serialize import visit_context, visit_detail

router = APIRouter(prefix="/visits")


class StartIn(BaseModel):
    mode: Literal["guided", "listen"]
    consent: Optional[bool] = None
    consent_text: Optional[str] = Field(default=None, max_length=300)


class AnswerIn(BaseModel):
    field: str = Field(max_length=60)
    text: Optional[str] = Field(default=None, max_length=1000)  # what was heard (guided mode)
    # Other transcripts the browser offered for the same speech (short words like "हाँ" are
    # often only right in the 2nd or 3rd guess).
    alternatives: list[str] = Field(default_factory=list, max_length=8)
    value: Any = None  # a value entered by hand (tap / keypad)
    use_ai: bool = True


class ChunkIn(BaseModel):
    text: str = Field(max_length=4000)


class SaveIn(BaseModel):
    answers: dict
    evidence: dict = {}
    extra_notes: list[str] = Field(default_factory=list, max_length=30)


def _template(db: Session, v: Visit) -> dict:
    return get_template(v.template_id, v.template_version, db)


def _not_done(v: Visit) -> None:
    if v.status == "done":
        raise HTTPException(409, "This visit is already completed.")


@router.get("/{visit_id}")
def get_visit(visit_id: int, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    return visit_detail(own_visit(db, visit_id, user))


@router.post("/{visit_id}/start")
def start(visit_id: int, body: StartIn, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    v = own_visit(db, visit_id, user)
    _not_done(v)
    if body.mode == "listen" and not body.consent:
        raise HTTPException(400, "Listening needs the family's consent.")
    v.mode = body.mode
    if body.consent is not None:
        v.consent = body.consent
        v.consent_text = body.consent_text
    v.status = "in_progress"
    audit(db, user, "visit_started", "visit", v.id, mode=body.mode, consent=bool(body.consent))
    db.commit()
    return visit_detail(v)


@router.post("/{visit_id}/answer")
def answer(visit_id: int, body: AnswerIn, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    """One answer in guided mode: rules first, the AI only if the rules can't tell."""
    v = own_visit(db, visit_id, user)
    _not_done(v)
    t = _template(db, v)
    field = field_map(t).get(body.field)
    if not field:
        raise HTTPException(400, f"Unknown field {body.field}")

    value, quote, source, check, ai_error = None, None, None, False, None
    if body.value is not None:
        value, source = parser.coerce_value(field, body.value), "manual"
        if value is None:
            raise HTTPException(400, "That value is not valid for this field.")
    elif body.text and body.text.strip():
        quote = body.text.strip()
        value = parser.parse_answer(field, quote)
        if value is None:
            for alt in body.alternatives:
                alt = (alt or "").strip()[:1000]
                if alt and alt != quote and (alt_value := parser.parse_answer(field, alt)) is not None:
                    value, quote = alt_value, alt
                    break
        source = "parser" if value is not None else None
        if value is None and body.use_ai:
            question = field["q"].get("hi") or field["label"].get("en")
            try:
                # The question gives the context, so short answers like "नहीं" need no keyword.
                result = extract(t, quote, fields=[field], question=question, check_relevance=False)
                item = result["filled"].get(field["key"])
                if item:
                    value, source, check = item["value"], "ai", item["check"]
            except LLMUnavailable as e:
                ai_error = str(e)
        v.transcript = (v.transcript + "\n" if v.transcript else "") + f"[{field['key']}] {quote}"

    if value is not None:
        v.answers = {**(v.answers or {}), field["key"]: value}
        v.evidence = {**(v.evidence or {}), field["key"]: {"quote": quote, "source": source, "check": check}}
    db.commit()
    return {
        "field": field["key"],
        "value": value,
        "quote": quote,
        "source": source,
        "check": check,
        "ai_error": ai_error,
        "answers": v.answers,
        "evidence": v.evidence,
        "missing": rules.missing_fields(t, v.answers or {}, visit_context(v)),
    }


@router.post("/{visit_id}/chunk")
def chunk(visit_id: int, body: ChunkIn, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    """A new piece of conversation in listen mode."""
    v = own_visit(db, visit_id, user)
    _not_done(v)
    t = _template(db, v)
    text = body.text.strip()
    if not text:
        return {"filled": {}, "notes": [], "answers": v.answers, "evidence": v.evidence,
                "extra_notes": v.extra_notes, "missing": rules.missing_fields(t, v.answers or {}, visit_context(v))}

    # 1. Rules over the new piece only.  2. The AI over the new piece plus some earlier context.
    rule_found, leftovers = scan(t, text)
    context = (v.transcript or "")[-CONTEXT_CHARS:]
    window = f"{context}\n{text}".strip()
    ai_error = None
    try:
        result = extract(t, window)
    except LLMUnavailable as e:
        # Still useful: keep what the rules found, and tell the app the AI was not available.
        result, ai_error = {"filled": {}, "rejected": []}, str(e)

    candidates: dict[str, dict] = {
        k: {**item, "source": "parser", "check": False} for k, item in rule_found.items()
    }
    for key, item in result["filled"].items():
        rule = rule_found.get(key)
        if rule is None:
            candidates[key] = {**item, "source": "ai"}
        elif rule["value"] != item["value"]:
            # They disagree: keep the rule's reading (deterministic, from the clause that names
            # the field) and flag it for the ASHA to check. In testing the rule was right each time.
            candidates[key]["check"] = True

    # Follow-up questions only count when they apply: "BP medicine?" only after a high BP,
    # "how much bleeding?" only if there was bleeding. Otherwise a stray word could fill them
    # in the background and raise a false alert.
    context = visit_context(v)
    proposed = {**(v.answers or {}), **{k: c["value"] for k, c in candidates.items()}}
    applies = {f["key"] for f in rules.visible_fields(t, proposed, context)}
    candidates = {k: c for k, c in candidates.items() if k in applies}

    answers, evidence = dict(v.answers or {}), dict(v.evidence or {})
    filled = {}
    for key, item in candidates.items():
        if (evidence.get(key) or {}).get("source") == "manual":
            continue  # never overwrite what the ASHA entered herself
        if answers.get(key) == item["value"] and key in evidence:
            continue
        # The window repeats some earlier conversation for context. A field that is already
        # filled may only be changed by words in the NEW piece (a real correction),
        # not by the model re-reading old text differently.
        if key in answers and not quote_in_text(item["quote"], text):
            continue
        answers[key] = item["value"]
        evidence[key] = {"quote": item["quote"], "source": item["source"], "check": item["check"]}
        filled[key] = {"value": item["value"], "quote": item["quote"], "check": item["check"], "source": item["source"]}

    # Extra notes are the family's own sentences that fit no field but matter in an emergency.
    notes = list(v.extra_notes or [])
    new_notes = [n for n in clean_notes(leftovers, text) if n.lower() not in {x.lower() for x in notes}]
    v.answers, v.evidence, v.extra_notes = answers, evidence, notes + new_notes
    v.transcript = (v.transcript + "\n" if v.transcript else "") + text
    db.commit()
    return {
        "filled": filled,
        "notes": new_notes,
        "answers": answers,
        "evidence": evidence,
        "extra_notes": v.extra_notes,
        "rejected": result["rejected"],
        "ai_error": ai_error,
        "missing": rules.missing_fields(t, answers, visit_context(v)),
    }


@router.put("/{visit_id}/answers")
def save(visit_id: int, body: SaveIn, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    v = own_visit(db, visit_id, user)
    _not_done(v)
    t = _template(db, v)
    v.answers, v.evidence = _clean(t, body.answers, body.evidence, visit_context(v))
    v.extra_notes = [n.strip()[:200] for n in body.extra_notes if n.strip()]
    db.commit()
    return visit_detail(v)


@router.post("/{visit_id}/complete")
def complete(visit_id: int, body: SaveIn, user: Asha = Depends(current_user), db: Session = Depends(get_db)):
    """The ASHA has confirmed the answers. Work out alerts, close the visit, update the emergency card."""
    v = own_visit(db, visit_id, user)
    _not_done(v)
    t = _template(db, v)
    context = visit_context(v)
    answers, evidence = _clean(t, body.answers, body.evidence, context)
    if not answers:
        raise HTTPException(422, "Record at least one answer before submitting.")
    v.answers, v.evidence = answers, evidence
    v.extra_notes = [n.strip()[:200] for n in body.extra_notes if n.strip()]
    v.alerts = rules.danger_alerts(t, answers, context)
    v.status = "done"
    v.done_at = datetime.now(timezone.utc)
    v.completed_by = user.id

    if v.extra_notes:
        b = v.beneficiary
        card = dict(b.emergency_card or {})
        existing = card.get("notes", [])
        card["notes"] = existing + [n for n in v.extra_notes if n not in existing]
        b.emergency_card = card
    followup = schedule_referral_followup(db, v, v.alerts, date.today())
    audit(db, user, "visit_completed", "visit", v.id, template=v.template_id, label=v.seq_label,
          answered=len(answers), alerts=[a["id"] for a in v.alerts])
    db.commit()
    out = visit_detail(v)
    out["followup"] = {"id": followup.id, "due_date": followup.due_date.isoformat()} if followup else None
    return out


def _clean(t: dict, answers: dict, evidence: dict, context: dict | None = None) -> tuple[dict, dict]:
    """Keep only known, valid values for fields that are visible given the other answers."""
    fields = field_map(t)
    clean = {}
    for key, value in answers.items():
        if key in fields and value is not None:
            coerced = parser.coerce_value(fields[key], value)
            if coerced is not None:
                clean[key] = coerced
    visible = {f["key"] for f in rules.visible_fields(t, clean, context)}
    clean = {k: val for k, val in clean.items() if k in visible}
    ev = {k: e for k, e in (evidence or {}).items() if k in clean and isinstance(e, dict)}
    return clean, ev
