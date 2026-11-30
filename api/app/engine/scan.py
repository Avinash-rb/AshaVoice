"""Rules-only pass over a piece of conversation, run alongside the AI.

For each statement (questions are skipped, because "बुखार तो नहीं?" is not an answer),
any field whose template keywords appear is read with the deterministic parser.
Yes/no fields are read only from the clause that mentions them, so
"मुझे बुखार नहीं है, पर खून थोड़ा ज़्यादा आ रहा है" gives fever = no AND bleeding = yes.

This fills the easy fields even when the AI is busy or down, and is the second
opinion the AI is cross-checked against.
"""
from __future__ import annotations

import re

from . import parser

SPLIT_RE = re.compile(r"([।!?\n]|(?<!\d)\.(?!\d))")
SPEAKER_RE = re.compile(r"^\s*[^\s:]{1,15}:\s*")


def sentences(text: str) -> list[tuple[str, bool]]:
    """[(sentence without speaker label, is_question)]"""
    parts = SPLIT_RE.split(text or "")
    out: list[tuple[str, bool]] = []
    for i in range(0, len(parts), 2):
        sentence = SPEAKER_RE.sub("", parts[i]).strip()
        delim = parts[i + 1] if i + 1 < len(parts) else ""
        if sentence:
            out.append((sentence, delim == "?"))
    return out


def _mentions(text: str, keywords: list[str]) -> bool:
    norm = parser.normalize(text)
    return any(k and k in norm for k in keywords)


def _read(field: dict, sentence: str, keywords: list[str]) -> tuple[object, str] | None:
    """(value, quote) for one field from one statement, or None."""
    if field["type"] == "yesno":
        clauses = [c for c in parser.split_clauses(sentence) if _mentions(c, keywords)]
        values = {parser.parse_yesno(c, field.get("neg_words")) for c in clauses} - {None}
        if len(values) == 1:
            return values.pop(), ", ".join(clauses)
        return None
    value = parser.parse_answer(field, sentence)
    return (value, sentence) if value is not None else None


def scan(template: dict, text: str) -> tuple[dict[str, dict], list[str]]:
    """Return ({field: {value, quote}}, statements that matched no field).
    Later statements win, so a correction later in the conversation replaces an earlier value."""
    found: dict[str, dict] = {}
    leftovers: list[str] = []
    fields = [(f, [parser.normalize(k) for k in f.get("keywords", [])]) for f in template["fields"]]
    for sentence, is_question in sentences(text):
        if is_question:
            continue
        matched = False
        for field, keywords in fields:
            if not _mentions(sentence, keywords):
                continue
            matched = True
            # Whose answer is it? "माँ को बुखार है, 101 डिग्री" is the mother's, not the baby's.
            requires = [parser.normalize(w) for w in field.get("requires_words", [])]
            excludes = [parser.normalize(w) for w in field.get("exclude_words", [])]
            if (requires and not _mentions(sentence, requires)) or (excludes and _mentions(sentence, excludes)):
                continue
            result = _read(field, sentence, keywords)
            if result is not None:
                found[field["key"]] = {"value": result[0], "quote": result[1]}
        if not matched:
            leftovers.append(sentence)
    return found, leftovers
