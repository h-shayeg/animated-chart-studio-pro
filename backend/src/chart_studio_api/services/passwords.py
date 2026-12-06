"""Password hashing with Argon2id.

Only the hash is stored. It carries its own salt and settings, so the settings can be raised
later: a hash made with weaker settings is replaced the next time its owner signs in.
"""

import secrets
from functools import lru_cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

# The library's defaults follow the recommendation of RFC 9106. Tests swap in a faster hasher.
hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return hasher.hash(password)


def verify_password(stored_hash: str, password: str) -> bool:
    try:
        return hasher.verify(stored_hash, password)
    except VerificationError, InvalidHashError:
        return False


def needs_rehash(stored_hash: str) -> bool:
    return hasher.check_needs_rehash(stored_hash)


@lru_cache(maxsize=1)
def _dummy_hash() -> str:
    return hash_password(secrets.token_urlsafe(16))


def spend_the_same_time(password: str) -> None:
    """Checks the password against a hash of nothing, so that an unknown email address takes as
    long to refuse as a wrong password and the answer time does not say which accounts exist."""
    verify_password(_dummy_hash(), password)
