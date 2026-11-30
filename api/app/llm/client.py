"""Minimal client for the Ollama server running in our own container. No API keys."""
from __future__ import annotations

import logging

import httpx

from ..config import LLM_TIMEOUT, OLLAMA_MODEL, OLLAMA_URL

log = logging.getLogger(__name__)


class LLMUnavailable(RuntimeError):
    pass


def chat_json(messages: list[dict], schema: dict, timeout: float = LLM_TIMEOUT) -> str:
    """Chat call whose reply is forced to match `schema`. Returns the raw JSON string."""
    payload = {
        "model": OLLAMA_MODEL,
        "messages": messages,
        "format": schema,
        "stream": False,
        "keep_alive": "30m",
        "options": {"temperature": 0, "num_ctx": 4096},
    }
    try:
        r = httpx.post(f"{OLLAMA_URL}/api/chat", json=payload, timeout=timeout)
    except httpx.HTTPError as e:
        raise LLMUnavailable(f"Cannot reach the model server: {e}") from e
    if r.status_code != 200:
        raise LLMUnavailable(f"Model server returned {r.status_code}: {r.text[:200]}")
    return r.json()["message"]["content"]


def status() -> dict:
    """Is Ollama up, and is our model downloaded?"""
    try:
        r = httpx.get(f"{OLLAMA_URL}/api/tags", timeout=3)
        names = [m.get("name", "") for m in r.json().get("models", [])]
    except Exception:
        return {"up": False, "model_ready": False, "model": OLLAMA_MODEL}
    wanted = OLLAMA_MODEL if ":" in OLLAMA_MODEL else f"{OLLAMA_MODEL}:latest"
    return {"up": True, "model_ready": wanted in names, "model": OLLAMA_MODEL}


def warm_up() -> bool:
    """Load the model into memory so the first real request is faster."""
    try:
        httpx.post(
            f"{OLLAMA_URL}/api/generate",
            json={"model": OLLAMA_MODEL, "prompt": "", "keep_alive": "30m"},
            timeout=LLM_TIMEOUT,
        )
        return True
    except httpx.HTTPError:
        return False
