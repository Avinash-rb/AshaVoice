import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+psycopg://asha:asha@localhost:5432/asha")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "240"))
TEMPLATES_DIR = Path(os.getenv("TEMPLATES_DIR", str(BASE_DIR / "form_templates")))
DEMO_STATE = os.getenv("DEMO_STATE", "MH")

# Demo mode shows the demo logins on the login screen and allows "Reset demo data".
DEMO_MODE = os.getenv("DEMO_MODE", "true").lower() in ("1", "true", "yes")
SESSION_DAYS = int(os.getenv("SESSION_DAYS", "7"))

# How much of the earlier transcript to send with each new piece in listen mode.
CONTEXT_CHARS = int(os.getenv("CONTEXT_CHARS", "400"))
