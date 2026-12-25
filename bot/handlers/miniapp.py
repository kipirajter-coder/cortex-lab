import json
from aiogram import F, Router
from aiogram.types import Message

from bot.config import load_tz_offset
from bot.services.database import BotDatabase

router = Router(name="miniapp")


@router.message(F.web_app_data)
async def handle_web_app_data(message: Message, db: BotDatabase) -> None:
    """Receives summary payloads when launched via KeyboardButton."""
    if message.from_user:
        db.upsert_user(message.from_user.id, message.from_user.first_name or "")
        db.mark_active(message.from_user.id, load_tz_offset())

    try:
        payload = json.loads(message.web_app_data.data)
    except Exception:
        await message.answer("Прогресс синхронизирован.")
        return

    try:
        raw_streak = int(payload.get("streak", 1))
    except (TypeError, ValueError):
        raw_streak = 1
    try:
        raw_xp = int(payload.get("totalXp", 0))
    except (TypeError, ValueError):
        raw_xp = 0
    streak = max(0, min(9999, raw_streak))
    xp = max(0, min(10_000_000, raw_xp))
    await message.answer(
        f"✅ <b>Синхронизировано</b>\n"
        f"Серия: <b>{streak} дн. 🔥</b> · Опыт: <b>{xp} XP</b>",
        parse_mode="HTML",
    )
