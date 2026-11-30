"""Measure field accuracy on tests/utterances.json (needs Ollama running).

    docker compose exec api python -m tests.eval_extraction

Three ways, per expected field: correct / wrong / missed, plus "extra" = a field filled
that nobody talked about (a made-up answer):
  rules     the deterministic pass (engine/scan.py), no AI
  ai        the local model with all guards (llm/extract.py)
  combined  what listen mode does: the rules first, the AI fills the gaps
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

from app.engine.rules import visible_fields
from app.engine.scan import scan
from app.engine.templates import load_from_dir
from app.llm.client import LLMUnavailable
from app.llm.extract import extract

# Default: the tuning set. Pass a file name to use another, e.g. utterances_holdout.json
# (sentences the rules were NOT tuned on, which gives the honest number).
_FILE = sys.argv[1] if len(sys.argv) > 1 else "utterances.json"
# A typical stage for these sentences: a 30-week pregnancy, a 14-day-old baby, no earlier visit.
EVAL_CONTEXT = {"_ctx": {"weeks": 30, "age_days": 14}, "_prev": {}}
CASES = json.loads((Path(__file__).parent / _FILE).read_text(encoding="utf-8"))


def same(a, b) -> bool:
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        return abs(a - b) < 0.051
    return a == b


def score(got: dict, expected: dict, tally: dict) -> list[str]:
    marks = []
    for key, want in expected.items():
        if key not in got:
            tally["missed"] += 1
            marks.append(f"{key}: missed")
        elif same(got[key], want):
            tally["correct"] += 1
        else:
            tally["wrong"] += 1
            marks.append(f"{key}: WRONG {got[key]!r}")
    for key in set(got) - set(expected):
        tally["extra"] += 1
        marks.append(f"{key}: EXTRA {got[key]!r}")
    return marks


def main() -> int:
    templates = load_from_dir()
    tallies = {name: {"correct": 0, "wrong": 0, "missed": 0, "extra": 0} for name in ("rules", "ai", "combined")}
    started = time.time()
    for i, case in enumerate(CASES, 1):
        t = templates[case["template"]]
        expected = case["expected"]

        found, _ = scan(t, case["text"])
        rules = {k: v["value"] for k, v in found.items()}
        try:
            ai = {k: v["value"] for k, v in extract(t, case["text"])["filled"].items()}
        except LLMUnavailable as e:
            print(f"AI not available: {e}")
            return 1
        combined = {**ai, **rules}
        # Like listen mode: drop answers to follow-up questions that don't apply here.
        applies = lambda got: {f["key"] for f in visible_fields(t, got, EVAL_CONTEXT)}
        rules = {k: v for k, v in rules.items() if k in applies(rules)}
        ai = {k: v for k, v in ai.items() if k in applies(ai)}
        combined = {k: v for k, v in combined.items() if k in applies(combined)}

        line = []
        for name, got in (("rules", rules), ("ai", ai), ("combined", combined)):
            marks = score(got, expected, tallies[name])
            if marks:
                line.append(f"{name}[{'; '.join(marks)}]")
        print(f"{i:2}. {case['text'][:48]:48}  {' '.join(line) or 'all ok'}")

    total = sum(len(c["expected"]) for c in CASES)
    print(f"\n--- Summary: {len(CASES)} utterances, {total} expected fields ---")
    for name, s in tallies.items():
        print(f"{name:9} {s['correct']:2}/{total} correct ({100 * s['correct'] / total:3.0f}%)  "
              f"wrong {s['wrong']}  missed {s['missed']}  extra {s['extra']}")
    print(f"Time: {time.time() - started:.0f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
