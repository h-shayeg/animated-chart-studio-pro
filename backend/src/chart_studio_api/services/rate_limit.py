"""A small limit on how often something may be tried, such as signing in.

The counts live in the memory of the process, which is right while the backend runs as one
container. A shared store replaces it if the backend is ever run as several.
"""

import time
from collections import deque
from collections.abc import Callable
from threading import Lock

# Every limiter made, so the tests can clear them all between tests.
_ALL: list[RateLimiter] = []
# Above this many keys, keys whose attempts have all expired are dropped.
_PRUNE_ABOVE = 10_000


class RateLimiter:
    """Allows at most `limit` attempts per key within any `window` seconds."""

    def __init__(
        self, limit: int, window: float, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self.limit = limit
        self.window = window
        self._clock = clock
        self._attempts: dict[str, deque[float]] = {}
        self._lock = Lock()
        _ALL.append(self)

    def hit(self, key: str) -> bool:
        """Counts an attempt and says whether it is allowed."""
        now = self._clock()
        with self._lock:
            if len(self._attempts) > _PRUNE_ABOVE:
                self._prune(now)
            attempts = self._attempts.setdefault(key, deque())
            while attempts and attempts[0] <= now - self.window:
                attempts.popleft()
            if len(attempts) >= self.limit:
                return False
            attempts.append(now)
            return True

    def reset(self) -> None:
        with self._lock:
            self._attempts.clear()

    def _prune(self, now: float) -> None:
        stale = [
            key
            for key, attempts in self._attempts.items()
            if not attempts or attempts[-1] <= now - self.window
        ]
        for key in stale:
            del self._attempts[key]


def reset_all() -> None:
    for limiter in _ALL:
        limiter.reset()
