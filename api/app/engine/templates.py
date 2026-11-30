"""Load form templates (JSON files) and keep every version in the database."""
from __future__ import annotations

import json
import logging
from pathlib import Path

from sqlalchemy.orm import Session

from ..config import TEMPLATES_DIR

log = logging.getLogger(__name__)

FIELD_TYPES = {"yesno", "number", "choice", "bp", "date", "text"}
REQUIRED_KEYS = {"id", "version", "title", "subject", "fields"}

_latest: dict[str, dict] = {}


class TemplateError(ValueError):
    pass


def validate(t: dict, source: str = "") -> None:
    missing = REQUIRED_KEYS - t.keys()
    if missing:
        raise TemplateError(f"{source}: missing keys {sorted(missing)}")
    seen = set()
    for f in t["fields"]:
        key = f.get("key")
        if not key or key in seen:
            raise TemplateError(f"{source}: missing or duplicate field key {key!r}")
        seen.add(key)
        if f.get("type") not in FIELD_TYPES:
            raise TemplateError(f"{source}: field {key} has unknown type {f.get('type')!r}")
        if f["type"] == "choice" and not f.get("options"):
            raise TemplateError(f"{source}: choice field {key} needs options")
        if "q" not in f or "label" not in f:
            raise TemplateError(f"{source}: field {key} needs 'q' and 'label'")


def load_from_dir(directory: Path = TEMPLATES_DIR) -> dict[str, dict]:
    templates: dict[str, dict] = {}
    for path in sorted(directory.glob("*.json")):
        t = json.loads(path.read_text(encoding="utf-8"))
        validate(t, path.name)
        templates[t["id"]] = t
    return templates


def load_templates(db: Session | None = None) -> dict[str, dict]:
    """Read templates from disk, cache them, and store each (id, version) in the database."""
    from ..models import FormTemplate

    global _latest
    _latest = load_from_dir()
    if db is not None:
        for t in _latest.values():
            db.merge(FormTemplate(id=t["id"], version=t["version"], definition=t))
        db.commit()
    log.info("Loaded templates: %s", ", ".join(f"{k} v{v['version']}" for k, v in _latest.items()))
    return _latest


def all_templates() -> dict[str, dict]:
    if not _latest:
        load_templates()
    return _latest


def get_template(template_id: str, version: int | None = None, db: Session | None = None) -> dict:
    t = all_templates().get(template_id)
    if t and (version is None or t["version"] == version):
        return t
    if db is not None and version is not None:
        from ..models import FormTemplate

        row = db.get(FormTemplate, (template_id, version))
        if row:
            return row.definition
    if t:
        return t
    raise KeyError(template_id)


def field_map(t: dict) -> dict[str, dict]:
    return {f["key"]: f for f in t["fields"]}
