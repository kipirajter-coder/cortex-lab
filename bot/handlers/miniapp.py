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

    streak = payload.get("streak", 1)
    xp = payload.get("totalXp", 0)
    await message.answer(
        f"✅ <b>Синхронизировано</b>\n"
        f"Серия: <b>{streak} дн. 🔥</b> · Опыт: <b>{xp} XP</b>",
        parse_mode="HTML",
    )
