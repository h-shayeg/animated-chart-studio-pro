from argon2 import PasswordHasher

from chart_studio_api.services import passwords


def test_a_password_matches_its_own_hash_only() -> None:
    stored = passwords.hash_password("correct horse battery")

    assert stored.startswith("$argon2id$")
    assert passwords.verify_password(stored, "correct horse battery")
    assert not passwords.verify_password(stored, "Correct horse battery")


def test_a_damaged_hash_matches_nothing() -> None:
    assert not passwords.verify_password("not a hash", "anything")


def test_a_hash_with_other_settings_needs_replacing() -> None:
    other = PasswordHasher(time_cost=2, memory_cost=2048, parallelism=1).hash("secret")

    assert passwords.needs_rehash(other)
    assert not passwords.needs_rehash(passwords.hash_password("secret"))


def test_an_unknown_address_costs_a_check_too() -> None:
    passwords.spend_the_same_time("anything")

    assert passwords._dummy_hash().startswith("$argon2id$")
