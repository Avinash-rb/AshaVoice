from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import DEMO_MODE, SESSION_DAYS
from ..db import get_db
from ..deps import audit, current_user
from ..models import Asha, AuthSession
from ..security import LoginThrottle, new_token, token_hash, verify_pin
from ..serialize import user_dict

router = APIRouter(prefix="/auth")
throttle = LoginThrottle()

DEMO_ACCOUNTS = [
    {"code": "ASHA1001", "pin": "1234", "name": "Sunanda Jadhav", "village": "Shivni"},
    {"code": "ASHA1002", "pin": "5678", "name": "Lata Pawar", "village": "Kothali"},
]


class LoginIn(BaseModel):
    code: str = Field(min_length=3, max_length=32)
    pin: str = Field(min_length=4, max_length=8, pattern=r"^\d+$")


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    key = body.code.strip().upper()
    wait = throttle.locked_for(key)
    if wait:
        raise HTTPException(429, f"Too many wrong PINs. Try again in {max(1, wait // 60)} minute(s).")
    asha = db.query(Asha).filter(func.upper(Asha.code) == key).first()
    if not asha or not verify_pin(body.pin, asha.pin_hash):
        throttle.fail(key)
        raise HTTPException(401, "Wrong ASHA ID or PIN.")
    throttle.clear(key)
    token = new_token()
    db.add(AuthSession(token_hash=token_hash(token), asha_id=asha.id,
                       expires_at=datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)))
    audit(db, asha, "login", "asha", asha.id)
    db.commit()
    return {"token": token, "user": user_dict(asha)}


@router.get("/me")
def me(user: Asha = Depends(current_user)):
    return user_dict(user)


@router.post("/logout")
def logout(authorization: str | None = Header(default=None), db: Session = Depends(get_db),
           user: Asha = Depends(current_user)):
    if authorization:
        db.query(AuthSession).filter(AuthSession.token_hash == token_hash(authorization[7:].strip())).delete()
        db.commit()
    return {"ok": True}


@router.get("/demo")
def demo_accounts():
    """Shown on the login screen in demo mode only."""
    return {"demo": DEMO_MODE, "accounts": DEMO_ACCOUNTS if DEMO_MODE else []}
