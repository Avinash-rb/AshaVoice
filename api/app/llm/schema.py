"""Turn template fields into the JSON schema the model must follow, and into prompt text.

The model returns a short list of only the fields it found:
  {"items": [{"field": "baby_weight_kg", "value": "2.4", "quote": "वज़न 2.4 किलो"}], "notes": [...]}
A list (instead of one key per field) keeps small models from writing out every field,
which made them slow and invited made-up answers. Values come back as text and are
checked and converted per field type by parser.coerce_value().
"""
from __future__ import annotations


def build_schema(fields: list[dict], with_notes: bool = True) -> dict:
    item = {
        "type": "object",
        "properties": {
            "field": {"type": "string", "enum": [f["key"] for f in fields]},
            "value": {"type": "string"},
            "quote": {"type": "string"},
        },
        "required": ["field", "value", "quote"],
    }
    schema: dict = {
        "type": "object",
        "properties": {"items": {"type": "array", "items": item}},
        "required": ["items"],
    }
    if with_notes:
        schema["properties"]["notes"] = {"type": "array", "items": {"type": "string"}}
        schema["required"].append("notes")
    return schema


def describe_fields(fields: list[dict]) -> str:
    lines = []
    for f in fields:
        t = f["type"]
        if t == "yesno":
            kind = "true or false"
        elif t == "number":
            kind = f"a number in {f['unit']}" if f.get("unit") else "a number"
        elif t == "bp":
            kind = "blood pressure like 120/80"
        elif t == "choice":
            kind = "one of: " + ", ".join(f"{o['key']} ({o['label'].get('en', o['key'])})" for o in f["options"])
        else:
            kind = "short text"
        lines.append(f"- {f['key']}: {f.get('describe') or f['label'].get('en', f['key'])}. Value: {kind}.")
    return "\n".join(lines)
