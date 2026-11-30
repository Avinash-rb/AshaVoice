from app.engine import rules
from app.engine.templates import load_from_dir
from app.llm.extract import quote_in_text, validate

T = load_from_dir()


def ids(alerts):
    return [a["id"] for a in alerts]


def test_hbnc_danger_signs():
    a = rules.danger_alerts(T["hbnc_visit"], {
        "breastfeeding_well": False, "temperature_f": 100.4, "breaths_per_min": 64, "baby_weight_kg": 2.4,
    })
    assert {"not_feeding", "fever", "fast_breathing", "low_weight"} <= set(ids(a))
    # "refer" alerts come before "watch"
    assert a[-1]["severity"] == "watch"


def test_normal_baby_has_no_alerts():
    a = rules.danger_alerts(T["hbnc_visit"], {
        "breastfeeding_well": True, "temperature_f": 98.4, "breaths_per_min": 44, "baby_weight_kg": 3.0,
        "feeds_per_day": 10, "cord_status": "dry", "jaundice": False, "baby_active": True,
    })
    assert a == []


def test_preeclampsia_combined_rule():
    t = T["anc_visit"]
    a = rules.danger_alerts(t, {"bp": {"sys": 150, "dia": 95}, "severe_headache": True})
    assert "preeclampsia" in ids(a)
    a = rules.danger_alerts(t, {"bp": {"sys": 150, "dia": 95}, "severe_headache": False, "swelling": False})
    assert "preeclampsia" not in ids(a) and "high_bp" in ids(a)
    a = rules.danger_alerts(t, {"bp": {"sys": 118, "dia": 76}, "severe_headache": True})
    assert "preeclampsia" not in ids(a)


def test_in_operator_and_missing_values():
    t = T["anc_visit"]
    assert "home_delivery" in ids(rules.danger_alerts(t, {"delivery_place": "home"}))
    assert rules.danger_alerts(t, {}) == []


def test_ask_if_and_missing():
    t = {"fields": [
        {"key": "fever", "type": "yesno"},
        {"key": "fever_days", "type": "number", "ask_if": {"field": "fever", "op": "==", "value": True}},
    ]}
    assert rules.missing_fields(t, {}) == ["fever"]
    assert rules.missing_fields(t, {"fever": True}) == ["fever_days"]
    assert rules.missing_fields(t, {"fever": False}) == []


def test_quote_check():
    text = "आशा: तापमान देखती हूँ। 99 डिग्री... नहीं नहीं, 100.4 डिग्री है।"
    assert quote_in_text("100.4 डिग्री है", text)
    assert not quote_in_text("बच्चे का वज़न 3 किलो", text)
    assert not quote_in_text("", text)


def test_validate_rejects_made_up_values():
    fields = T["hbnc_visit"]["fields"]
    transcript = "वज़न 2.4 किलो आया है। मैंने एक मिनट साँस गिनी, 64 बार हुई।"
    data = {"fields": {
        "baby_weight_kg": {"value": 2.4, "quote": "वज़न 2.4 किलो"},          # ok
        "breaths_per_min": {"value": 46, "quote": "64 बार हुई"},           # number not in quote
        "temperature_f": {"value": 98.6, "quote": "तापमान 98.6"},           # quote not in transcript
        "cord_status": {"value": "blue", "quote": "वज़न 2.4 किलो"},          # invalid choice
    }}
    ok, rejected = validate(fields, data, transcript)
    assert list(ok) == ["baby_weight_kg"]
    assert {r["field"] for r in rejected} == {"breaths_per_min", "temperature_f", "cord_status"}


def test_validate_rejects_quotes_about_another_field():
    """Seen in testing: the model paired 'chest in-drawing = no' with the umbilical-cord sentence."""
    fields = T["hbnc_visit"]["fields"]
    transcript = "उमा: नाल तो सूख गई है, कोई मवाद नहीं है। उमा: झटके कभी नहीं आए।"
    data = {"items": [
        {"field": "chest_indrawing", "value": "false", "quote": "नाल तो सूख गई है, कोई मवाद नहीं है"},
        {"field": "breastfeeding_well", "value": "true", "quote": "झटके कभी नहीं आए"},
        {"field": "cord_status", "value": "dry", "quote": "नाल तो सूख गई है"},
        {"field": "convulsions", "value": "false", "quote": "झटके कभी नहीं आए"},
    ]}
    ok, rejected = validate(fields, data, transcript)
    assert ok["cord_status"]["value"] == "dry" and ok["convulsions"]["value"] is False
    assert {r["field"] for r in rejected} == {"chest_indrawing", "breastfeeding_well"}
    assert all(r["reason"] == "quote is not about this field" for r in rejected)


def test_validate_list_format_last_item_wins():
    fields = T["hbnc_visit"]["fields"]
    transcript = "तापमान 99 डिग्री है... नहीं नहीं, 100.4 डिग्री है"
    data = {"items": [
        {"field": "temperature_f", "value": "99", "quote": "तापमान 99 डिग्री है"},
        {"field": "temperature_f", "value": "100.4", "quote": "100.4 डिग्री है"},
    ]}
    ok, _ = validate(fields, data, transcript)
    assert ok["temperature_f"]["value"] == 100.4


def test_clean_notes_keeps_only_useful_facts():
    from app.llm.extract import clean_notes
    notes = ["उमा: मेरा ब्लड ग्रुप B पॉज़िटिव है।", "आशा: बच्चा कैसा है?", "Baby cries and moves", "No vehicle at night"]
    assert clean_notes(notes, "") == ["मेरा ब्लड ग्रुप B पॉज़िटिव है।", "No vehicle at night"]


def test_validate_flags_answers_that_disagree_with_rules():
    fields = T["hbnc_visit"]["fields"]
    transcript = "नाल तो सूख गई है। मुझे बुखार नहीं है।"
    data = {"fields": {
        "cord_status": {"value": "infected", "quote": "नाल तो सूख गई है"},
        "mother_fever": {"value": True, "quote": "मुझे बुखार नहीं है"},
    }}
    ok, _ = validate(fields, data, transcript)
    assert ok["cord_status"]["check"] is True
    assert ok["mother_fever"]["check"] is True


def test_validate_rejects_the_babys_fever_as_the_mothers():
    fields = T["hbnc_visit"]["fields"]
    transcript = "बच्चे को बुखार नहीं है।"
    data = {"items": [{"field": "mother_fever", "value": "false", "quote": "बच्चे को बुखार नहीं है"}]}
    ok, rejected = validate(fields, data, transcript)
    assert ok == {} and rejected[0]["reason"] == "quote is not about this field"
