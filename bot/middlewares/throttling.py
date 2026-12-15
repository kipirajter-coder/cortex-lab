import time
from typing import Any, Awaitable, Callable, Dict

from aiogram import BaseMiddleware
from aiogram.types import TelegramObject


class ThrottlingMiddleware(BaseMiddleware):
    """Simple per-user rate limit to protect against spam and Telegram 429s."""

    def __init__(self, rate_limit_sec: float = 0.7) -> None:
        self.rate_limit_sec = rate_limit_sec
        self._last_seen: Dict[int, float] = {}

    async def __call__(
        self,
        handler: Callable[[TelegramObject, Dict[str, Any]], Awaitable[Any]],
        event: TelegramObject,
        data: Dict[str, Any],
    ) -> Any:
        user = data.get("event_from_user")
        if user is not None:
            now = time.monotonic()
            prev = self._last_seen.get(user.id, 0.0)
            if now - prev < self.rate_limit_sec:
                return None
            self._last_seen[user.id] = now
        return await handler(event, data)
