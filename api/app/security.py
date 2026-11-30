"""PIN hashing and session tokens. Standard library only; no secret key is needed in code."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import time

ITERATIONS = 200_000


def hash_pin(pin: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, ITERATIONS)
    return f"pbkdf2_sha256${ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_pin(pin: str, stored: str) -> bool:
    try:
        _algo, iterations, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt_hex), int(iterations))
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class LoginThrottle:
    """Lock an ID for a while after too many wrong PINs (in memory; one API process)."""

    def __init__(self, max_fails: int = 5, window_s: int = 300):
        self.max_fails, self.window_s = max_fails, window_s
        self._fails: dict[str, list[float]] = {}

    def _recent(self, key: str) -> list[float]:
        now = time.time()
        fails = [t for t in self._fails.get(key, []) if now - t < self.window_s]
        self._fails[key] = fails
        return fails

    def locked_for(self, key: str) -> int:
        fails = self._recent(key)
        if len(fails) < self.max_fails:
            return 0
        return int(self.window_s - (time.time() - fails[0])) + 1

    def fail(self, key: str) -> None:
        self._recent(key).append(time.time())

    def clear(self, key: str) -> None:
        self._fails.pop(key, None)
