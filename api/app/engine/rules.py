"""Tiny rule language used by templates for `ask_if` and `danger`.

Leaf:    {"field": "bp.sys", "op": ">=", "value": 140}
Combine: {"all": [...]}, {"any": [...]}, {"not": {...}}
Ops:     == != > >= < <= in present missing

The same logic lives in web/src/rules.ts. Keep them in sync.
"""
from __future__ import annotations

from typing import Any

SEVERITY_ORDER = {"refer": 0, "watch": 1, "advise": 2}


def get_path(answers: dict, path: str) -> Any:
    cur: Any = answers
    for part in path.split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        else:
            return None
    return cur


def evaluate(rule: dict | None, answers: dict) -> bool:
    if rule is None:
        return True
    if "all" in rule:
        return all(evaluate(r, answers) for r in rule["all"])
    if "any" in rule:
        return any(evaluate(r, answers) for r in rule["any"])
    if "not" in rule:
        return not evaluate(rule["not"], answers)

    value = get_path(answers, rule["field"])
    op = rule.get("op", "==")
    target = rule.get("value")

    if op == "present":
        return value is not None
    if op == "missing":
        return value is None
    if value is None:
        return False
    try:
        if op == "==":
            return value == target
        if op == "!=":
            return value != target
        if op == "in":
            return value in target
        v, t = float(value), float(target)
        if op == ">":
            return v > t
        if op == ">=":
            return v >= t
        if op == "<":
            return v < t
        if op == "<=":
            return v <= t
    except (TypeError, ValueError):
        return False
    raise ValueError(f"Unknown op {op!r}")


def _scope(answers: dict, context: dict | None) -> dict:
    """Answers plus visit context, so rules can say {"field": "_ctx.weeks", ...} or
    {"field": "_prev.jaundice", ...} (the same field at this person's previous visit)."""
    return {**answers, **(context or {})}


def visible_fields(template: dict, answers: dict, context: dict | None = None) -> list[dict]:
    scope = _scope(answers, context)
    return [f for f in template["fields"] if evaluate(f.get("ask_if"), scope)]


def missing_fields(template: dict, answers: dict, context: dict | None = None) -> list[str]:
    return [f["key"] for f in visible_fields(template, answers, context) if answers.get(f["key"]) is None]


def danger_alerts(template: dict, answers: dict, context: dict | None = None) -> list[dict]:
    scope = _scope(answers, context)
    alerts = [
        {"id": d["id"], "severity": d["severity"], "msg": d["msg"]}
        for d in template.get("danger", [])
        if evaluate(d["when"], scope)
    ]
    alerts.sort(key=lambda a: SEVERITY_ORDER.get(a["severity"], 9))
    return alerts
