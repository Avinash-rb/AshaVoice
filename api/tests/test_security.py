from app.security import LoginThrottle, hash_pin, token_hash, verify_pin


def test_pin_hash_roundtrip_and_salt():
    h1, h2 = hash_pin("1234"), hash_pin("1234")
    assert h1 != h2  # random salt
    assert verify_pin("1234", h1) and verify_pin("1234", h2)
    assert not verify_pin("1235", h1)
    assert not verify_pin("1234", "garbage")


def test_tokens_are_stored_hashed():
    assert len(token_hash("abc")) == 64 and token_hash("abc") != "abc"


def test_throttle_locks_after_five_failures():
    t = LoginThrottle(max_fails=5, window_s=300)
    for _ in range(4):
        t.fail("ASHA1")
    assert t.locked_for("ASHA1") == 0
    t.fail("ASHA1")
    assert t.locked_for("ASHA1") > 0
    assert t.locked_for("ASHA2") == 0
    t.clear("ASHA1")
    assert t.locked_for("ASHA1") == 0
