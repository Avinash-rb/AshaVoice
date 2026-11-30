"""Fill form fields from a transcript with the local model, then check every value.

Guards against made-up answers (all deterministic, no AI):
  1. The value must be valid for the field type and inside its min/max.
  2. The quote must actually appear in the transcript.
  3. The quote must be about the field: it has to contain one of the field's template keywords.
  4. Numbers and BP readings must appear in their quote.
  5. Yes/no and choice answers that the rules read differently are kept but flagged "check".
"""
from __future__ import annotations

import json
import logging
import re
from difflib import SequenceMatcher

from ..engine import parser
from .client import LLMUnavailable, chat_json
from .schema import build_schema, describe_fields

log = logging.getLogger(__name__)

SYSTEM = """You fill a visit form for an ASHA (an Indian community health worker) from a transcript of a home visit.
The transcript is in Hindi, Marathi or English, often mixed, and may contain speech-recognition mistakes.

Return "items": one item for EVERY field that the transcript answers, including answers that are a "no"
("नहीं", "कभी नहीं आए" -> false). Leave out only the fields that are not discussed at all. Never guess.
- "field": the field name from the list.
- "value": true/false for yes-no fields, a plain number for numbers ("2 किलो 600 ग्राम" = 2.6), 120/80 for blood pressure,
  or the option name for choices. Read the whole sentence: "सिर्फ माँ का दूध देती हूँ, पानी नहीं" means only breast milk = true.
- "quote": the exact words from the transcript that answer this field. Copy them; do not translate.
If someone corrects themselves ("99... नहीं, 100.4"), use the final value.

Example. Fields: weight (number in kg), fever (true or false), cough (true or false).
Transcript: "आशा: वज़न 3 किलो है। बुखार तो नहीं? माँ: नहीं।"
Answer: {"items": [{"field": "weight", "value": "3", "quote": "वज़न 3 किलो"},
                   {"field": "fever", "value": "false", "quote": "बुखार तो नहीं? माँ: नहीं"}]}
(cough was not discussed, so it is not in the items.)"""

# Extra notes come from the family's own sentences (not from the AI, which invented one in testing),
# and are kept only if they mention something useful in an emergency.
NOTE_HINTS = [
    "blood", "ब्लड", "group", "ग्रुप", "vehicle", "transport", "गाड़ी", "गाडी", "ambulance", "एम्बुलेंस",
    "c-section", "caesarean", "cesarean", "operation", "ऑपरेशन", "सिजेरियन", "previous", "पिछली", "last time",
    "phone", "फ़ोन", "फोन", "number", "नंबर", "allerg", "एलर्जी", "alone", "अकेली", "husband", "पति",
    "far", "दूर", "money", "पैसे", "night", "रात", "disab", "twin", "जुड़वा", "diabet", "शुगर", "asthma",
    "hiv", "tb", "टीबी", "anaemi", "anemi", "खून की कमी", "migrat", "बाहर",
]
SPEAKER_RE = re.compile(r"^\s*[^\s:]{1,15}:\s*")


def _norm(s: str) -> str:
    return parser.normalize(s)


def quote_in_text(quote: str, text: str) -> bool:
    q, t = _norm(quote), _norm(text)
    if not q:
        return False
    if q in t:
        return True
    # Allow small differences (spacing, a changed word): fuzzy match over windows of the transcript.
    qt, tt = q.split(), t.split()
    if not qt:
        return False
    if len(set(qt) & set(tt)) / len(set(qt)) >= 0.75:
        return True
    n = len(qt)
    for i in range(max(1, len(tt) - n + 1)):
        window = " ".join(tt[i:i + n])
        if SequenceMatcher(None, q, window).ratio() >= 0.8:
            return True
    return False


def quote_is_about(field: dict, quote: str) -> bool:
    """Does the quote mention the field at all? Uses the template's keywords, plus
    requires_words / exclude_words: "कल से" alone is not a fever duration unless fever is
    mentioned, and the mother's temperature is not the baby's."""
    q = _norm(quote)
    keywords = field.get("keywords")
    if keywords and not any(_norm(k) in q for k in keywords):
        return False
    requires = field.get("requires_words")
    if requires and not any(_norm(w) in q for w in requires):
        return False
    excludes = field.get("exclude_words")
    if excludes and any(_norm(w) in q for w in excludes):
        return False
    return True


def _number_in_quote(value: float, quote: str, field: dict) -> bool:
    nums = parser.parse_numbers(quote)
    parsed = parser.parse_number_for_field(quote, field)
    if parsed is not None:
        nums.append(parsed)
    return any(abs(n - value) < 0.051 for n in nums)


def _items(data: dict) -> list[dict]:
    """Accept the list format, and the older {"fields": {key: {value, quote}}} format."""
    if isinstance(data.get("items"), list):
        return [i for i in data["items"] if isinstance(i, dict)]
    if isinstance(data.get("fields"), dict):
        return [{"field": k, **v} for k, v in data["fields"].items() if isinstance(v, dict)]
    return []


def validate(fields: list[dict], data: dict, transcript: str, check_relevance: bool = True) -> tuple[dict, list[dict]]:
    """Return ({key: {value, quote, check}}, rejected) after all guards.
    If a field appears more than once, the last valid item wins (self-correction)."""
    by_key = {f["key"]: f for f in fields}
    accepted: dict[str, dict] = {}
    rejected: list[dict] = []
    for item in _items(data):
        key = item.get("field")
        field = by_key.get(key)
        if field is None:
            continue
        quote = str(item.get("quote") or "").strip()
        raw = item.get("value")
        value = parser.coerce_value(field, raw)
        reason = None
        if value is None:
            reason = "invalid value"
        elif not quote_in_text(quote, transcript):
            reason = "quote not in transcript"
        elif check_relevance and not quote_is_about(field, quote):
            reason = "quote is not about this field"
        elif field["type"] == "number" and not _number_in_quote(float(value), quote, field):
            reason = "number not in quote"
        elif field["type"] == "bp" and parser.parse_bp(quote) != value:
            reason = "BP not in quote"
        if reason:
            rejected.append({"field": key, "value": raw, "quote": quote, "reason": reason})
            continue
        # Flag (don't drop) answers where the rules read the same quote differently.
        check = False
        if field["type"] in ("yesno", "choice"):
            rule_value = parser.parse_answer(field, quote)
            check = rule_value is not None and rule_value != value
        accepted[key] = {"value": value, "quote": quote, "check": check}
    return accepted, rejected


def clean_notes(notes: list, transcript: str) -> list[str]:
    out: list[str] = []
    for n in notes or []:
        n = SPEAKER_RE.sub("", str(n)).strip()
        low = n.lower()
        if not n or len(n) > 120 or n.endswith("?"):
            continue
        if not any(h in low for h in NOTE_HINTS):
            continue
        if n not in out:
            out.append(n)
    return out[:5]


def extract(template: dict, transcript: str, fields: list[dict] | None = None,
            question: str | None = None, with_notes: bool = False, check_relevance: bool = True) -> dict:
    """Ask the model to fill `fields` (default: all template fields) from `transcript`.
    Notes are off by default; see clean_notes() and engine/scan.py for where notes come from."""
    fields = fields or template["fields"]
    title = template["title"].get("en", template["id"])
    user = f"Form: {title}\nFields:\n{describe_fields(fields)}\n\n"
    if question:
        user += f"The ASHA asked: {question}\n"
    user += f'Transcript:\n"""\n{transcript.strip()}\n"""'

    raw = chat_json(
        [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}],
        build_schema(fields, with_notes=with_notes),
    )
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        raise LLMUnavailable(f"Model returned invalid JSON: {raw[:200]}") from e

    filled, rejected = validate(fields, data, transcript, check_relevance=check_relevance)
    notes = clean_notes(data.get("notes") or [], transcript) if with_notes else []
    if rejected:
        log.info("Rejected AI values: %s", rejected)
    return {"filled": filled, "notes": notes, "rejected": rejected}
