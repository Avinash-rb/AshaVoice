import pytest

from app.engine import parser
from app.engine.templates import field_map, load_from_dir

T = load_from_dir()
HBNC = field_map(T["hbnc_visit"])
ANC = field_map(T["anc_visit"])


@pytest.mark.parametrize("text,expected", [
    ("हाँ", True),
    ("हां दीदी", True),
    ("नहीं", False),
    ("नहीं दीदी, बुखार नहीं है", False),
    ("जी हाँ", True),
    ("नहीं जी", False),
    ("हाँ... नहीं नहीं, नहीं है", False),
    ("दूध ठीक से नहीं पी रहा दीदी", False),
    ("बुखार है", True),
    ("कल रात बच्चे को झटके आए थे", True),
    ("haan ji", True),
    ("nahi", False),
    ("होय", True),
    ("नाही", False),
    ("पता नहीं", None),
    ("ठीक है ना", True),
    ("बुखार नहीं हो रहा", False),
    # long answer whose only "no" is late: leave it to the AI
    ("सिर्फ अपना दूध देती हूँ, पानी या घुट्टी नहीं देती", None),
    ("", None),
])
def test_yesno(text, expected):
    assert parser.parse_yesno(text) == expected


@pytest.mark.parametrize("text,expected", [
    ("वज़न 2.8 किलो है", 2.8),
    ("२.८ किलो", 2.8),
    ("ढाई किलो", 2.5),
    ("डेढ़ किलो", 1.5),
    ("साढ़े तीन किलो", 3.5),
    ("2 किलो 600 ग्राम", 2.6),
    ("2800 ग्राम", 2.8),
    ("baby ka weight dhai kilo hai", 2.5),
    ("तीन किलो", 3),
])
def test_weight(text, expected):
    assert parser.parse_number_for_field(text, HBNC["baby_weight_kg"]) == pytest.approx(expected)


@pytest.mark.parametrize("text,expected", [
    ("100.4 डिग्री", 100.4),
    ("99 डिग्री... नहीं नहीं, 100.4 डिग्री है", 100.4),
    ("सौ पॉइंट चार", 100.4),
    ("98 point 6", 98.6),
])
def test_temperature(text, expected):
    assert parser.parse_number_for_field(text, HBNC["temperature_f"]) == pytest.approx(expected)


def test_breaths_ignores_out_of_range_numbers():
    assert parser.parse_number_for_field("64 बार, 1 मिनट में", HBNC["breaths_per_min"]) == 64


@pytest.mark.parametrize("text,expected", [
    ("ढाई सौ", [250]),
    ("डेढ़ सौ", [150]),
    ("सवा सौ", [125]),
    ("पौने दो सौ", [175]),
    ("दो सौ पचास", [250]),
    ("दो हज़ार", [2000]),
    ("200... नहीं, 250", [200, 250]),
])
def test_number_words(text, expected):
    assert parser.parse_numbers(text) == pytest.approx(expected)


@pytest.mark.parametrize("text,expected", [
    ("बीपी 150 बाय 95 आया है", {"sys": 150, "dia": 95}),
    ("120/80", {"sys": 120, "dia": 80}),
    ("एक सौ चालीस बाय नब्बे", {"sys": 140, "dia": 90}),
    ("बीपी ठीक है", None),
    ("150 नहीं 140 बाय 90", {"sys": 140, "dia": 90}),
])
def test_bp(text, expected):
    assert parser.parse_bp(text) == expected


@pytest.mark.parametrize("text,expected", [
    ("नाल सूख गई है, कोई मवाद नहीं है", "dry"),
    ("नाल लाल हो गई है और मवाद आ रहा है", "infected"),
    ("सूखी है", "dry"),
])
def test_cord_choice(text, expected):
    assert parser.parse_answer(HBNC["cord_status"], text) == expected


@pytest.mark.parametrize("text,expected", [
    ("सरकारी अस्पताल में", "govt_facility"),
    ("घर पर ही करेंगे", "home"),
    ("प्राइवेट अस्पताल", "private_facility"),
    ("अभी पता नहीं", "undecided"),
])
def test_delivery_place(text, expected):
    assert parser.parse_answer(ANC["delivery_place"], text) == expected


def test_coerce_rejects_out_of_range():
    assert parser.coerce_value(HBNC["baby_weight_kg"], 25) is None
    assert parser.coerce_value(HBNC["baby_weight_kg"], "2.6") == 2.6
    assert parser.coerce_value(ANC["bp"], {"sys": 150, "dia": 95}) == {"sys": 150, "dia": 95}
    assert parser.coerce_value(ANC["bp"], {"sys": 80, "dia": 120}) is None
    assert parser.coerce_value(HBNC["cord_status"], "blue") is None
    assert parser.coerce_value(HBNC["cord_status"], "pus") == "infected"  # synonym
    assert parser.coerce_value(HBNC["cord_status"], "infected") == "infected"


@pytest.mark.parametrize("text,expected", [
    ("मुझे बुखार नहीं है, पर खून थोड़ा ज़्यादा आ रहा है", None),  # mixed clauses -> AI decides
    ("नहीं दीदी, पीली नहीं है", False),
    ("चेहरे और हाथों पर सूजन है", True),
    ("मैं ठीक हूँ", True),
])
def test_yesno_clauses(text, expected):
    assert parser.parse_yesno(text) == expected


DAYS = {"key": "days", "type": "number", "unit": "days", "min": 0, "max": 60}


@pytest.mark.parametrize("text,expected", [
    ("कल से", 1),
    ("परसों से ठीक से नहीं पी रहा", 2),
    ("3 दिन से", 3),
    ("दो हफ्ते से", 14),
    ("2 हफ़्ते", 14),
    ("एक हफ्ता हो गया", 7),
    ("आज सुबह से", 0),
])
def test_days(text, expected):
    assert parser.parse_number_for_field(text, DAYS) == expected


@pytest.mark.parametrize("text,expected", [
    ("नई", False),        # speech recognition often writes "नहीं" like this
    ("हम्म", True),
    ("हान", True),
    ("ok", True),
    ("नहीं जी", False),
    ("नई नई बात है", False),
])
def test_short_answer_variants(text, expected):
    assert parser.parse_yesno(text) == expected
