"""Rules-first answer parsing for short spoken answers (Hindi, Marathi, Hinglish, English).

Handles most guided-mode answers instantly, without calling the AI:
  yes/no      हाँ / नहीं / ho / nako ...       ("पता नहीं" -> unknown)
  numbers     digits, Devanagari digits, number words, ढाई / डेढ़ / साढ़े / सवा / पौने, सौ / हज़ार
  corrections "99... नहीं, 100.4" -> 100.4   (the last value wins)
  kg + grams  "2 किलो 800 ग्राम" -> 2.8
  BP          "150 बाय 95" / "150/95" -> {"sys": 150, "dia": 95}
  choices     template synonyms, ignoring negated mentions ("मवाद नहीं")
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any

DEV_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
PUNCT_RE = re.compile(r"[!?,;:\"'()\[\]{}“”‘’…।॥\-–—_*]")
LONE_DOT_RE = re.compile(r"(?<!\d)\.|\.(?!\d)")
NUM_RE = re.compile(r"^\d+(?:\.\d+)?$")

NEG = {
    "नहीं", "नही", "नहि", "नाहीं", "नाही", "नको", "मत",
    "no", "nahi", "nahin", "nai", "nako", "nope", "not", "never",
}
POS = {
    "हाँ", "हां", "हा", "हान", "हाँजी", "हांजी", "होय", "बिल्कुल", "बिलकुल", "ज़रूर", "जरूर", "सही",
    "yes", "haan", "han", "haa", "hoy", "bilkul", "jarur", "zaroor", "sahi", "yeah", "yep",
}
# These are also filler/helper words ("है ना?", "हो गया", "नहीं जी"),
# so they only count as an answer when they are the first word.
# Short answers as speech recognition often writes them: "नई" for "नहीं", "हम्म" for yes.
NEG_START_ONLY = {"ना", "na", "naa", "नई", "नइ", "नै"}
POS_START_ONLY = {"हो", "जी", "ho", "ji", "ha", "हम्म", "हम", "हं", "ok", "okay", "ओके"}
# Weak "yes": a plain statement without negation ("बुखार है", "पी रहा है").
WEAK_POS = {
    "है", "हैं", "था", "थी", "थे", "हूँ", "हूं", "आहे", "आहेत", "रहा", "रही", "रहे", "गया", "गई", "गए",
    "लगा", "लगे", "लगी", "hai", "hain", "tha", "thi", "hoon", "hu", "aahe", "raha", "rahi", "gaya", "gayi", "lage",
}
UNKNOWN_PHRASES = [
    "पता नहीं", "नहीं पता", "मालूम नहीं", "नहीं मालूम", "माहित नाही", "माहिती नाही",
    "pata nahi", "nahi pata", "malum nahi", "maloom nahi", "don't know", "dont know", "not sure",
]

WORD_NUM: dict[str, float] = {
    # Hindi
    "शून्य": 0, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "छः": 6, "छे": 6,
    "सात": 7, "आठ": 8, "नौ": 9, "दस": 10, "ग्यारह": 11, "बारह": 12, "तेरह": 13, "चौदह": 14,
    "पंद्रह": 15, "पन्द्रह": 15, "सोलह": 16, "सत्रह": 17, "अठारह": 18, "उन्नीस": 19, "बीस": 20,
    "इक्कीस": 21, "बाईस": 22, "तेईस": 23, "चौबीस": 24, "पच्चीस": 25, "छब्बीस": 26, "सत्ताईस": 27,
    "अट्ठाईस": 28, "उनतीस": 29, "तीस": 30, "पैंतीस": 35, "चालीस": 40, "पैंतालीस": 45, "पचास": 50,
    "पचपन": 55, "साठ": 60, "पैंसठ": 65, "सत्तर": 70, "पचहत्तर": 75, "अस्सी": 80, "पचासी": 85, "नब्बे": 90,
    # Marathi
    "दोन": 2, "पाच": 5, "सहा": 6, "नऊ": 9, "दहा": 10, "वीस": 20, "पन्नास": 50, "शंभर": 100,
    # Romanised Hindi
    "ek": 1, "do": 2, "teen": 3, "tin": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6,
    "saat": 7, "aath": 8, "nau": 9, "das": 10, "gyarah": 11, "barah": 12, "bees": 20, "tees": 30,
    "chalis": 40, "pachas": 50, "saath": 60, "sattar": 70, "assi": 80, "nabbe": 90,
    # English
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20, "thirty": 30,
    "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
FRACTION: dict[str, float] = {
    "डेढ़": 1.5, "डेढ": 1.5, "ढाई": 2.5, "अढ़ाई": 2.5, "आधा": 0.5, "आधी": 0.5, "दीड": 1.5, "अडीच": 2.5,
    "dedh": 1.5, "dhai": 2.5, "dhaai": 2.5, "adhai": 2.5, "adha": 0.5, "aadha": 0.5, "half": 0.5,
}
PREFIX: dict[str, float] = {
    "साढ़े": 0.5, "साढे": 0.5, "साडे": 0.5, "सवा": 0.25, "सव्वा": 0.25, "पौने": -0.25, "पावणे": -0.25,
    "saadhe": 0.5, "sadhe": 0.5, "sawa": 0.25, "sava": 0.25, "paune": -0.25,
}
MULT: dict[str, float] = {
    "सौ": 100, "sau": 100, "hundred": 100, "हज़ार": 1000, "हजार": 1000, "hazaar": 1000, "hazar": 1000,
    "thousand": 1000,
}
DECIMAL_WORDS = {"दशमलव", "point", "पॉइंट", "पॉइन्ट", "पॉईंट"}
BP_SEP = r"(?:/|by|बाय|बटा|बटे|over|पर|ऑन)"
KG_WORDS = r"(?:किलो|किग्रा|केजी|kilo|kilos|kg|kgs)"
GRAM_WORDS = r"(?:ग्राम|gram|grams|gm|gms)"


def normalize(text: str | None) -> str:
    t = unicodedata.normalize("NFC", text or "").translate(DEV_DIGITS).lower()
    t = PUNCT_RE.sub(" ", t)
    t = LONE_DOT_RE.sub(" ", t)
    return " ".join(t.split())


def tokens(text: str) -> list[str]:
    return normalize(text).split()


# ---------------------------------------------------------------- yes / no
CLAUSE_SPLIT_RE = re.compile(r"[,;।॥]|\s(?:पर|लेकिन|मगर|और|पण|आणि|but|and)\s")


def split_clauses(text: str) -> list[str]:
    return [c.strip() for c in CLAUSE_SPLIT_RE.split(f" {text or ''} ") if c and c.strip()]


def _clause_polarity(clause: str, extra_neg: list[str] | None = None) -> bool | None:
    norm = normalize(clause)
    # Field-specific "not normal" words: "कम हिल रहा" = moving LESS, "सुस्त" = lethargic.
    if extra_neg and any(normalize(w) in norm for w in extra_neg):
        return False
    toks = norm.split()
    last: bool | None = None
    for i, tok in enumerate(toks):
        if tok in NEG or (i == 0 and tok in NEG_START_ONLY):
            last = False
        elif tok in POS or (i == 0 and tok in POS_START_ONLY):
            last = True
    if last is not None:
        return last  # the last strong word wins: "हाँ... नहीं नहीं" -> no
    if any(tok in WEAK_POS for tok in toks):
        return True
    return None


def parse_yesno(text: str, extra_neg: list[str] | None = None) -> bool | None:
    norm = normalize(text)
    if not norm:
        return None
    if any(p in norm for p in UNKNOWN_PHRASES):
        return None
    found = {p for p in (_clause_polarity(c, extra_neg) for c in split_clauses(text)) if p is not None}
    # Clauses that disagree are ambiguous for a rule:
    # "सिर्फ अपना दूध देती हूँ, पानी या घुट्टी नहीं देती" means YES to "only breast milk?".
    # Leave those to the AI.
    if len(found) == 1:
        return found.pop()
    return None


# ---------------------------------------------------------------- numbers
def _base_at(toks: list[str], i: int) -> tuple[float, int] | None:
    if i >= len(toks):
        return None
    tok = toks[i]
    if NUM_RE.match(tok):
        return float(tok), i + 1
    if tok in WORD_NUM:
        return float(WORD_NUM[tok]), i + 1
    return None


def parse_numbers(text: str) -> list[float]:
    """All numbers mentioned, in order of appearance."""
    toks = tokens(text)
    vals: list[float] = []
    i = 0
    while i < len(toks):
        tok = toks[i]
        value: float | None = None
        if tok in PREFIX:
            base = _base_at(toks, i + 1)
            if base:
                value, i = base[0] + PREFIX[tok], base[1]
            elif i + 1 < len(toks) and toks[i + 1] in MULT:  # "सवा सौ" = 125
                value, i = 1 + PREFIX[tok], i + 1
            else:
                i += 1
                continue
        elif tok in FRACTION:
            value, i = FRACTION[tok], i + 1
        elif tok in MULT:  # a bare "सौ" = 100
            value = 1.0
        else:
            base = _base_at(toks, i)
            if not base:
                i += 1
                continue
            value, i = base

        # "ढाई सौ", "दो सौ पचास"
        if i < len(toks) and toks[i] in MULT:
            mult = MULT[toks[i]]
            value *= mult
            i += 1
            rest = _base_at(toks, i)
            if rest and rest[0] < mult:
                value += rest[0]
                i = rest[1]
        # "100 point 4", "सौ पॉइंट चार"
        if i + 1 < len(toks) and toks[i] in DECIMAL_WORDS:
            if toks[i + 1].isdigit():
                value = float(f"{int(value)}.{toks[i + 1]}")
                i += 2
            elif toks[i + 1] in WORD_NUM and WORD_NUM[toks[i + 1]] < 10:
                value = int(value) + WORD_NUM[toks[i + 1]] / 10
                i += 2
        vals.append(value)
    return vals


def _in_range(v: float, field: dict) -> bool:
    lo, hi = field.get("min"), field.get("max")
    return (lo is None or v >= lo) and (hi is None or v <= hi)


DAY_PHRASES = [
    ("परसों से", 2), ("कल रात से", 1), ("कल से", 1), ("आज सुबह से", 0), ("आज से", 0), ("हफ्ते भर", 7), ("हफ़्ते भर", 7),
    ("parso se", 2), ("kal se", 1), ("aaj se", 0), ("since yesterday", 1),
]
WEEK_RE = re.compile(r"(\S+)\s*(?:हफ्ते|हफ़्ते|हफ्ता|हफ़्ता|हफ़्तों|हफ्तों|weeks?|hafte)")


def parse_number_for_field(text: str, field: dict) -> float | None:
    norm = normalize(text)
    if field.get("unit") == "days":
        m = WEEK_RE.search(norm)  # "2 हफ्ते", "दो हफ्ते", "एक हफ़्ता" -> days
        if m:
            base = _base_at([m.group(1)], 0)
            return int((base[0] if base else 1) * 7)
        hits = [(norm.rfind(normalize(p)), d) for p, d in DAY_PHRASES if normalize(p) in norm]
        if hits and not re.search(r"\d", norm):
            return max(hits)[1]  # the phrase said last wins
    if field.get("unit") == "kg":
        m = None
        for m in re.finditer(rf"(\d+(?:\.\d+)?)\s*{KG_WORDS}\s*(\d+)\s*{GRAM_WORDS}", norm):
            pass
        if m:
            return round(float(m.group(1)) + float(m.group(2)) / 1000, 3)
    vals = parse_numbers(text)
    if field.get("unit") == "kg" and re.search(GRAM_WORDS, norm):
        vals = [v / 1000 if v > 100 else v for v in vals]
    vals = [v for v in vals if _in_range(v, field)]
    if not vals:
        return None
    v = vals[-1]
    return int(v) if float(v).is_integer() else v


# ---------------------------------------------------------------- BP
def parse_bp(text: str) -> dict | None:
    norm = normalize(text)
    matches = list(re.finditer(rf"(\d{{2,3}})\s*{BP_SEP}\s*(\d{{2,3}})", norm))
    if matches:
        sys_, dia = float(matches[-1].group(1)), float(matches[-1].group(2))
    else:
        nums = [v for v in parse_numbers(text) if 30 <= v <= 260]
        if len(nums) < 2:
            return None
        sys_, dia = nums[-2], nums[-1]
    if not (60 <= sys_ <= 260 and 30 <= dia <= 160 and sys_ > dia):
        return None
    return {"sys": int(sys_), "dia": int(dia)}


# ---------------------------------------------------------------- choice
def parse_choice(text: str, options: list[dict]) -> str | None:
    norm = normalize(text)
    best: tuple[int, str] | None = None
    for opt in options:
        words = [opt["key"], *opt.get("synonyms", []), *opt.get("label", {}).values()]
        for w in words:
            w = normalize(w)
            if not w:
                continue
            # Short words must be whole words ("पस" = pus, but not inside "पसंद").
            pattern = rf"(?<!\S){re.escape(w)}(?!\S)" if len(w) <= 3 else re.escape(w)
            for m in re.finditer(pattern, norm):
                after = norm[m.end():].split()[:2]
                if any(a in NEG for a in after):
                    continue  # "मवाद नहीं" is not a mention of pus
                if best is None or m.start() > best[0]:
                    best = (m.start(), opt["key"])
    return best[1] if best else None


# ---------------------------------------------------------------- dispatch
def parse_answer(field: dict, text: str) -> Any:
    """Return the parsed value for `field`, or None if the rules can't tell."""
    t = field["type"]
    if t == "yesno":
        return parse_yesno(text, field.get("neg_words"))
    if t == "number":
        return parse_number_for_field(text, field)
    if t == "bp":
        return parse_bp(text)
    if t == "choice":
        return parse_choice(text, field.get("options", []))
    if t == "text":
        cleaned = " ".join((text or "").split())
        return cleaned or None
    return None


def coerce_value(field: dict, value: Any) -> Any:
    """Validate/convert a value from the AI or a manual entry. Returns None if invalid."""
    t = field["type"]
    if value is None:
        return None
    if t == "yesno":
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return parse_yesno(value) if value.lower() not in ("true", "false") else value.lower() == "true"
        return None
    if t == "number":
        try:
            v = float(value)
        except (TypeError, ValueError):
            if isinstance(value, str):
                return parse_number_for_field(value, field)
            return None
        if not _in_range(v, field):
            return None
        return int(v) if v.is_integer() else v
    if t == "bp":
        if isinstance(value, str):
            return parse_bp(value)
        if isinstance(value, dict):
            try:
                s, d = float(value.get("sys")), float(value.get("dia"))
            except (TypeError, ValueError):
                return None
            if 60 <= s <= 260 and 30 <= d <= 160 and s > d:
                return {"sys": int(s), "dia": int(d)}
        return None
    if t == "choice":
        keys = [o["key"] for o in field.get("options", [])]
        if value in keys:
            return value
        return parse_choice(str(value), field.get("options", []))
    if t in ("text", "date"):
        return str(value).strip() or None
    return None
