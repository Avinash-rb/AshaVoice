"""The rules-only pass over the two sample conversations (no AI)."""
from app.engine.scan import scan, sentences
from app.engine.templates import load_from_dir
from app.llm.extract import clean_notes

T = load_from_dir()


def test_questions_are_skipped_and_speakers_stripped():
    s = sentences("आशा: बुखार तो नहीं? उमा: नहीं दीदी, पीली नहीं है।")
    assert s == [("बुखार तो नहीं", True), ("नहीं दीदी, पीली नहीं है", False)]


def test_hbnc_sample_conversation():
    t = T["hbnc_visit"]
    found, leftovers = scan(t, "\n".join(t["demo_transcript"]))
    got = {k: v["value"] for k, v in found.items()}
    assert got["baby_weight_kg"] == 2.4
    assert got["temperature_f"] == 100.4  # "99 डिग्री... नहीं नहीं, 100.4"
    assert got["breaths_per_min"] == 64
    assert got["cord_status"] == "dry"  # "कोई मवाद नहीं" is not pus
    assert got["jaundice"] is False
    assert got["convulsions"] is False
    assert got["baby_active"] is True
    assert got["kept_warm"] is True
    assert got["breastfeeding_well"] is False  # "ठीक से दूध नहीं पी रहा, बहुत कम चूसता है"
    # A mixed sentence is left for the AI instead of guessed
    assert "only_breastmilk" not in got
    # Nothing was invented for fields nobody talked about
    assert "chest_indrawing" not in got and "feeds_per_day" not in got
    notes = clean_notes(leftovers, "")
    assert any("ब्लड ग्रुप" in n for n in notes)
    assert any("गाड़ी" in n for n in notes)


def test_two_answers_in_one_sentence():
    t = T["hbnc_visit"]
    found, _ = scan(t, "मुझे बुखार नहीं है, पर खून थोड़ा ज़्यादा आ रहा है")
    assert found["mother_fever"]["value"] is False
    assert found["mother_heavy_bleeding"]["value"] is True


def test_answers_go_to_the_right_person():
    t = T["hbnc_visit"]
    found, _ = scan(t, "माँ को बुखार है, कल से 101 डिग्री")
    assert found["mother_fever"]["value"] is True
    assert "temperature_f" not in found  # the mother's temperature is not the baby's
    found, _ = scan(t, "baby ko bukhar nahi hai, temperature 98.4 hai")
    assert found["temperature_f"]["value"] == 98.4
    assert "mother_fever" not in found  # the baby's fever is not the mother's


def test_short_synonyms_need_whole_words():
    t = T["hbnc_visit"]
    assert scan(t, "नाभि से थोड़ा पस निकल रहा है")[0]["cord_status"]["value"] == "infected"
    assert "only_breastmilk" not in scan(t, "बच्चे को गुनगुने पानी से नहलाया")[0]


def test_field_specific_negative_words():
    anc, hbnc = T["anc_visit"], T["hbnc_visit"]
    assert scan(anc, "बच्चा पेट में आजकल कम हिल रहा है")[0]["fetal_movement_ok"]["value"] is False
    assert scan(anc, "आयरन की गोली कभी-कभी लेती हूँ, रोज़ नहीं")[0]["ifa_daily"]["value"] is False
    assert scan(hbnc, "बच्चा बहुत सुस्त है, रोता भी नहीं")[0]["baby_active"]["value"] is False
    assert scan(anc, "हाँ दोनों टीडी टीके लग गए, खून नहीं आया")[0]["td_done"]["value"] is True


def test_anc_sample_conversation():
    t = T["anc_visit"]
    found, leftovers = scan(t, "\n".join(t["demo_transcript"]))
    got = {k: v["value"] for k, v in found.items()}
    assert got["bp"] == {"sys": 150, "dia": 95}
    assert got["severe_headache"] is True
    assert got["swelling"] is True
    assert got["weight_kg"] == 58
    assert got["td_done"] is True
    assert got["bleeding"] is False
    assert got["fever"] is False
    assert got["fetal_movement_ok"] is True
    assert got["delivery_place"] == "govt_facility"
    assert got["transport_ready"] is False
    assert "hb_g_dl" not in got
    assert any("ऑपरेशन" in n for n in clean_notes(leftovers, ""))


def test_day_counts_go_to_their_own_subject():
    """Seen in testing: "कल से ... दूध नहीं पी रहा" also filled the fever duration."""
    t = T["hbnc_visit"]
    found, _ = scan(t, "कल से बच्चा ठीक से दूध नहीं पी रहा। बुखार परसों से है।")
    assert found["feeding_problem_days"]["value"] == 1
    assert found["fever_days"]["value"] == 2
    found, _ = scan(t, "कल से बच्चा ठीक से दूध नहीं पी रहा")
    assert "fever_days" not in found
