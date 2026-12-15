import json
from aiogram import F, Router
from aiogram.types import Message

router = Router(name="miniapp")


@router.message(F.web_app_data)
async def handle_web_app_data(message: Message) -> None:
    """Receives summary payloads if Mini App is launched via KeyboardButton."""
    try:
        payload = json.loads(message.web_app_data.data)
    except Exception:
        await message.answer("Данные от Mini App получены.")
        return

    readiness = payload.get("readiness", "—")
    drag = payload.get("netDrag", "—")
    await message.answer(
        f"📊 <b>Отчёт синхронизирован</b>\n"
        f"Ресурс мозга: <b>{readiness}%</b> · Утечка: <b>{drag} б.</b>",
        parse_mode="HTML",
    )
