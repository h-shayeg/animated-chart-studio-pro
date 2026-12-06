import pytest

from chart_studio_api.services import rate_limit
from chart_studio_api.services.rate_limit import RateLimiter


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_attempts_above_the_limit_are_refused_until_the_window_passes() -> None:
    clock = Clock()
    limiter = RateLimiter(2, 60, clock=clock)

    allowed = [limiter.hit("a"), limiter.hit("a"), limiter.hit("a")]
    clock.now += 59.9
    still = limiter.hit("a")
    clock.now += 0.2
    later = limiter.hit("a")

    assert allowed == [True, True, False]
    assert still is False
    assert later is True


def test_each_key_has_its_own_count() -> None:
    limiter = RateLimiter(1, 60, clock=Clock())

    assert limiter.hit("a")
    assert limiter.hit("b")
    assert not limiter.hit("a")


def test_resetting_clears_every_limiter() -> None:
    limiter = RateLimiter(1, 60, clock=Clock())
    limiter.hit("a")

    rate_limit.reset_all()

    assert limiter.hit("a")


def test_old_keys_are_dropped_when_there_are_many(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rate_limit, "_PRUNE_ABOVE", 3)
    clock = Clock()
    limiter = RateLimiter(1, 60, clock=clock)
    for key in ("a", "b", "c", "d"):
        limiter.hit(key)

    clock.now += 61
    limiter.hit("e")

    assert set(limiter._attempts) == {"e"}
