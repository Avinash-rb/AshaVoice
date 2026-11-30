"""Demo data with dates relative to today, so "due today" always works in a demo.

Two ASHA logins (see routers/auth.py DEMO_ACCOUNTS). All names are made up.
Visit history goes back ~3 months so the profile trends and analytics have something to show;
alerts on past visits are worked out with the real danger rules.

Run directly:  python -m app.seed --reset
Or press "Reset demo data" in the app.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from .config import DEMO_STATE
from .engine import rules
from .engine.claims import local_date
from .engine.scheduler import expected_delivery, schedule_for, schedule_referral_followup
from .engine.templates import get_template
from .models import Asha, Beneficiary, Household, IncentiveRate, Visit
from .security import hash_pin

ASHAS = [
    # code, pin, name, village
    ("ASHA1001", "1234", "Sunanda Jadhav", "Shivni"),
    ("ASHA1002", "5678", "Lata Pawar", "Kothali"),
]

# Illustrative only. Real amounts differ by state.
RATES = [
    ("HBNC", 250, "Home-based newborn care: all visits completed (illustrative amount)"),
    ("ANC_VISIT", 50, "Antenatal check-up visit (illustrative amount)"),
]

HBNC_GROWTH = [-0.10, 0.0, 0.15, 0.35, 0.55, 0.95]  # kg vs birth weight at days 3, 7, 14, 21, 28, 42


def hbnc_answers(i: int, birth_kg: float) -> dict:
    return {
        "baby_weight_kg": round(birth_kg + HBNC_GROWTH[min(i, 5)], 2), "breastfeeding_well": True,
        "feeds_per_day": 9 + i % 3, "only_breastmilk": True, "temperature_f": round(98.2 + 0.1 * (i % 4), 1),
        "breaths_per_min": 40 + 2 * (i % 4), "chest_indrawing": False, "cord_status": "dry", "jaundice": False,
        "baby_active": True, "convulsions": False, "kept_warm": True, "mother_fever": False,
        "mother_heavy_bleeding": False,
    }


def anc_answers(i: int, base_kg: float) -> dict:
    return {
        "bp": {"sys": 112 + 4 * i, "dia": 72 + 2 * i}, "weight_kg": round(base_kg + 2.5 * i, 1),
        "hb_g_dl": 11.6, "ifa_daily": True, "td_done": i >= 1, "severe_headache": False, "swelling": False,
        "bleeding": False, "fever": False, "fetal_movement_ok": True, "delivery_place": "govt_facility",
        "transport_ready": i >= 2,
    }


def _done(v: Visit, answers: dict, when: date, template: dict) -> None:
    v.status = "done"
    v.mode = "guided"
    v.done_at = datetime.combine(when, time(10, 30)).astimezone()
    v.answers = dict(answers)
    v.evidence = {k: {"quote": None, "source": "seed", "check": False} for k in answers}
    v.alerts = rules.danger_alerts(template, answers)


class Builder:
    def __init__(self, db: Session, asha: Asha, today: date):
        self.db, self.asha, self.today = db, asha, today
        self.hbnc, self.anc = get_template("hbnc_visit"), get_template("anc_visit")
        self.fu = get_template("referral_followup")

    def followup_done(self, person: Beneficiary, template_id: str, seq_index: int, answers: dict) -> None:
        """The referral check-up that followed a past visit with a 'refer' sign, already done."""
        src = next(v for v in person.visits if v.template_id == template_id and v.seq_index == seq_index)
        f = schedule_referral_followup(self.db, src, src.alerts, local_date(src.done_at))
        if f:
            _done(f, answers, min(f.due_date, self.today), self.fu)

    def house(self, head: str) -> Household:
        h = Household(asha=self.asha, village=self.asha.village, head_name=head)
        self.db.add(h)
        return h

    def woman(self, h: Household, name: str, notes: list[str] | None = None) -> Beneficiary:
        w = Beneficiary(household=h, kind="woman", name=name, emergency_card={"notes": notes} if notes else {})
        self.db.add(w)
        return w

    def child(self, h, mother, name, age_days, done_upto, birth_kg=2.9, changes=None, late=None) -> Beneficiary:
        """HBNC visits; the first `done_upto` are completed (on the due date unless `late`)."""
        c = Beneficiary(household=h, kind="child", name=name, dob=self.today - timedelta(days=age_days),
                        mother=mother, emergency_card={})
        self.db.add(c)
        self.db.flush()
        for v in schedule_for(self.db, c):
            if v.template_id == "hbnc_visit" and v.seq_index < done_upto:
                ans = {**hbnc_answers(v.seq_index, birth_kg), **(changes or {}).get(v.seq_index, {})}
                when = min(v.due_date + timedelta(days=(late or {}).get(v.seq_index, 0)), self.today)
                _done(v, ans, when, self.hbnc)
        return c

    def pregnant(self, h, name, weeks, done_upto, base_kg=50.0, changes=None, notes=None) -> Beneficiary:
        lmp = self.today - timedelta(days=round(weeks * 7))
        w = Beneficiary(household=h, kind="woman", name=name, lmp=lmp, edd=expected_delivery(lmp),
                        emergency_card={"notes": notes} if notes else {})
        self.db.add(w)
        self.db.flush()
        for v in schedule_for(self.db, w):
            if v.template_id == "anc_visit" and v.seq_index < done_upto:
                ans = {**anc_answers(v.seq_index, base_kg), **(changes or {}).get(v.seq_index, {})}
                _done(v, ans, min(v.due_date, self.today), self.anc)
        return w


def ensure_ashas(db: Session) -> list[Asha]:
    out = []
    for code, pin, name, village in ASHAS:
        a = db.query(Asha).filter(Asha.code == code).first()
        if a is None:
            a = Asha(code=code, pin_hash=hash_pin(pin), name=name, village=village, state=DEMO_STATE, role="asha")
            db.add(a)
        out.append(a)
    db.flush()
    return out


def clear_demo(db: Session) -> None:
    for model in (Visit, Beneficiary, Household, IncentiveRate):
        db.query(model).delete()
    db.flush()


def seed(db: Session, reset: bool = False) -> bool:
    """Create demo data. Returns False if data already existed and no reset was asked."""
    ashas = ensure_ashas(db)
    if reset:
        clear_demo(db)
    elif db.query(Household).count():
        db.commit()
        return False

    today = date.today()
    for code, amount, desc in RATES:
        db.merge(IncentiveRate(state=DEMO_STATE, code=code, amount=amount, description=desc))

    # ------------------------------------------------ ASHA1001: Sunanda, Shivni
    s = Builder(db, ashas[0], today)

    # Main demo: Uma's baby, low birth weight, day-14 visit due today.
    h = s.house("Ramesh Pawar")
    uma = s.woman(h, "Uma Pawar")
    # Jaundice at day 7 -> today's visit asks the follow-up question "is it better now?".
    uma_baby = s.child(h, uma, "Baby of Uma", 14, done_upto=2, birth_kg=2.4, changes={1: {"jaundice": True}})
    s.followup_done(uma_baby, "hbnc_visit", 1,
                    {"reached_facility": True, "treatment_received": True, "condition_now": "better"})

    h = s.house("Santosh Shinde")
    rekha = s.woman(h, "Rekha Shinde")
    s.child(h, rekha, "Baby of Rekha", 3, done_upto=0)

    # Sunita, 30 weeks: BP has been rising; ANC 3 due today (the role-play gives 150/95).
    s.pregnant(s.house("Vijay Kamble"), "Sunita Kamble", 30, done_upto=2, base_kg=53,
               changes={1: {"bp": {"sys": 128, "dia": 84}, "hb_g_dl": 10.4}})

    s.pregnant(s.house("Anil More"), "Meena More", 10 - 1 / 7, done_upto=0, base_kg=47)

    # Kavita's baby: jaundice at day 7 (referred, then fine); day 21 done late; day 42 due in 2 days.
    h = s.house("Prakash Gaikwad")
    kavita = s.woman(h, "Kavita Gaikwad")
    kavita_baby = s.child(h, kavita, "Baby of Kavita", 40, done_upto=5, birth_kg=3.0,
                          changes={1: {"jaundice": True}}, late={3: 3})
    s.followup_done(kavita_baby, "hbnc_visit", 1,
                    {"reached_facility": True, "treatment_received": True, "condition_now": "better"})

    # Pooja's baby: all six visits done, the last one today.
    h = s.house("Mahesh Salve")
    pooja = s.woman(h, "Pooja Salve", notes=["Blood group O+", "Husband works nights; call neighbour Lata"])
    s.child(h, pooja, "Baby of Pooja", 42, done_upto=6, birth_kg=2.8)

    # Anita, 34 weeks: high BP with swelling at ANC 3 -> currently high risk.
    s.pregnant(s.house("Sunil Bhosale"), "Anita Bhosale", 34, done_upto=3, base_kg=55,
               changes={2: {"bp": {"sys": 146, "dia": 92}, "swelling": True, "hb_g_dl": 9.6}},
               notes=["Previous delivery by C-section"])

    h = s.house("Ganesh Kale")
    sangita = s.woman(h, "Sangita Kale")
    s.child(h, sangita, "Baby of Sangita", 75, done_upto=6, birth_kg=3.1, late={4: 4})

    h = s.house("Rahul Jagtap")
    savita = s.woman(h, "Savita Jagtap")
    s.child(h, savita, "Baby of Savita", 100, done_upto=6, birth_kg=2.7,
            changes={0: {"feeds_per_day": 6}})

    s.pregnant(s.house("Deepak Shinde"), "Priya Shinde", 16, done_upto=1, base_kg=49)

    # ------------------------------------------------ ASHA1002: Lata, Kothali
    lata = Builder(db, ashas[1], today)
    h = lata.house("Ajay Kulkarni")
    neha = lata.woman(h, "Neha Kulkarni")
    lata.child(h, neha, "Baby of Neha", 7, done_upto=1, birth_kg=3.2)
    lata.pregnant(lata.house("Vikas Patil"), "Kiran Patil", 22, done_upto=2, base_kg=51)

    db.commit()
    return True


if __name__ == "__main__":
    from .db import SessionLocal, init_db
    from .engine.templates import load_templates

    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true", help="delete existing demo data first")
    args = ap.parse_args()
    init_db()
    with SessionLocal() as session:
        load_templates(session)
        created = seed(session, reset=args.reset)
    print("Seeded demo data." if created else "Data already exists (use --reset).")
