import time
from typing import Any, Awaitable, Callable, Dict

from aiogram import BaseMiddleware
from aiogram.types import TelegramObject


class ThrottlingMiddleware(BaseMiddleware):
    """Per-user rate limit with bounded TTL eviction to prevent memory growth."""

    def __init__(self, rate_limit_sec: float = 0.7, ttl_sec: float = 120.0, max_entries: int = 2000) -> None:
        self.rate_limit_sec = rate_limit_sec
        self.ttl_sec = ttl_sec
        self.max_entries = max_entries
        self._last_seen: Dict[int, float] = {}

    def _evict_stale(self, now: float) -> None:
        cutoff = now - self.ttl_sec
        stale = [uid for uid, ts in self._last_seen.items() if ts < cutoff]
        for uid in stale:
            del self._last_seen[uid]
        if len(self._last_seen) > self.max_entries:
            oldest = sorted(self._last_seen.items(), key=lambda kv: kv[1])
            for uid, _ in oldest[: len(self._last_seen) - self.max_entries]:
                del self._last_seen[uid]

    async def __call__(
        self,
        handler: Callable[[TelegramObject, Dict[str, Any]], Awaitable[Any]],
        event: TelegramObject,
        data: Dict[str, Any],
    ) -> Any:
        user = data.get("event_from_user")
        if user is not None:
            now = time.monotonic()
            if len(self._last_seen) >= self.max_entries:
                self._evict_stale(now)
            prev = self._last_seen.get(user.id, 0.0)
            if now - prev < self.rate_limit_sec:
                return None
            self._last_seen[user.id] = now
        return await handler(event, data)
