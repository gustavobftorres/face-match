import pytest

from app.services.password_service import hash_password, verify_password


def test_password_roundtrip_and_rejection():
    encoded = hash_password("correct-horse-battery-staple")
    assert encoded.startswith("scrypt$")
    assert verify_password("correct-horse-battery-staple", encoded) is True
    assert verify_password("wrong-password", encoded) is False
    assert verify_password("anything", None) is False
    assert verify_password("anything", "invalid-format") is False


def test_short_password_rejected():
    with pytest.raises(ValueError):
        hash_password("short")
