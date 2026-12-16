import secrets
from aiogram import F, Router
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import CallbackQuery, Message

from bot.config import load_webapp_url
from bot.keyboards.inline import (
    get_duel_share_keyboard,
    get_main_keyboard,
    get_notify_keyboard,
)
from bot.services.database import BotDatabase

router = Router(name="start")


@router.message(CommandStart())
async def cmd_start(
    message: Message,
    command: CommandObject,
    db: BotDatabase,
    bot_username: str = "",
) -> None:
    if message.from_user:
        db.upsert_user(message.from_user.id, message.from_user.first_name or "")

    webapp_url = load_webapp_url()
    args = (command.args or "").strip()

    if args.startswith("duel_"):
        seed = args.removeprefix("duel_")[:24]
        await message.answer(
            "⚔️ <b>Тебе бросили дуэль в Cortex!</b>\n\n"
            "Одинаковый набор из 5 раундов: расчёт, факты и визуальная логика. "
            "Жми кнопку ниже и проверь свой счёт:",
            reply_markup=get_main_keyboard(webapp_url, duel_seed=seed, bot_username=bot_username),
            parse_mode="HTML",
        )
        return

    await message.answer(
        "<b>Cortex — трасса ясного ума</b>\n\n"
        "• <b>8 глав и бесконечная Арена:</b> расчёт, фильтр графиков, точная речь и логика\n"
        "• <b>1 урок в день:</b> продлевает серию 🔥 и открывает сундуки с картинами\n"
        "• <b>Наглядные схемы + Блиц + Дуэль с друзьями</b>\n\n"
        "Старт займёт 45 секунд — открывай кнопкой ниже.",
        reply_markup=get_main_keyboard(webapp_url, bot_username=bot_username),
        parse_mode="HTML",
    )


@router.message(Command("duel"))
async def cmd_duel(message: Message, db: BotDatabase) -> None:
    if message.from_user:
        db.upsert_user(message.from_user.id, message.from_user.first_name or "")
    webapp_url = load_webapp_url()
    me = await message.bot.get_me()
    seed = secrets.token_hex(4)
    duel_link = f"https://t.me/{me.username}?start=duel_{seed}"
    await message.answer(
        f"⚔️ <b>Дуэль создана</b> (код <code>{seed}</code>)\n\n"
        f"Отправь ссылку другу — вы пройдёте <b>одинаковые</b> 5 раундов:\n{duel_link}",
        reply_markup=get_duel_share_keyboard(me.username or "", seed, webapp_url),
        parse_mode="HTML",
    )


@router.message(Command("notify"))
async def cmd_notify(message: Message, db: BotDatabase) -> None:
    if not message.from_user:
        return
    db.upsert_user(message.from_user.id, message.from_user.first_name or "")
    info = db.get_user(message.from_user.id)
    enabled, hour = info if info else (1, 20)
    await message.answer(
        "🔔 <b>Ежедневные напоминания</b>\n\n"
        "Присылаю 1 короткий пинг в день (по МСК), чтобы не сгорела серия 🔥. Выбери удобный час:",
        reply_markup=get_notify_keyboard(bool(enabled), hour),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "notify_menu")
async def cb_notify_menu(callback: CallbackQuery, db: BotDatabase) -> None:
    await callback.answer()
    if not callback.from_user:
        return
    db.upsert_user(callback.from_user.id, callback.from_user.first_name or "")
    info = db.get_user(callback.from_user.id)
    enabled, hour = info if info else (1, 20)
    await callback.message.answer(
        "🔔 <b>Напоминания о серии</b>\nВыбери час (по МСК) или отключи:",
        reply_markup=get_notify_keyboard(bool(enabled), hour),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("set_notify:"))
async def cb_set_notify(callback: CallbackQuery, db: BotDatabase) -> None:
    if not callback.from_user:
        return
    db.upsert_user(callback.from_user.id, callback.from_user.first_name or "")
    val = (callback.data or "").split(":", 1)[1]
    if val == "off":
        db.set_notify(callback.from_user.id, False)
        await callback.answer("Напоминания отключены")
        enabled, hour = False, 20
    else:
        hour = int(val)
        db.set_notify(callback.from_user.id, True, hour)
        await callback.answer(f"Поставил на {hour:02d}:00 МСК")
        enabled = True
    try:
        await callback.message.edit_reply_markup(reply_markup=get_notify_keyboard(enabled, hour))
    except Exception:
        pass


@router.callback_query(F.data == "create_duel")
async def cb_create_duel(callback: CallbackQuery, db: BotDatabase) -> None:
    await callback.answer()
    if callback.from_user:
        db.upsert_user(callback.from_user.id, callback.from_user.first_name or "")
    webapp_url = load_webapp_url()
    me = await callback.bot.get_me()
    seed = secrets.token_hex(4)
    duel_link = f"https://t.me/{me.username}?start=duel_{seed}"
    await callback.message.answer(
        f"⚔️ <b>Дуэль создана</b> (код <code>{seed}</code>)\n\n"
        f"Перешли ссылку другу — у вас будут одинаковые матрицы и задачи:\n{duel_link}",
        reply_markup=get_duel_share_keyboard(me.username or "", seed, webapp_url),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "about_science")
async def cb_about_science(callback: CallbackQuery) -> None:
    await callback.answer()
    await callback.message.answer(
        "📚 <b>На чём основан Cortex</b>\n\n"
        "• <b>Недосып:</b> 6 ч сна 14 дней = 24 ч без сна (Van Dongen, 2003)\n"
        "• <b>Короткие видео:</b> падение контроля импульсов r = −0.41 (Psych. Bull., 2025)\n"
        "• <b>ИИ-аутсорсинг:</b> снижение ЭЭГ-связности памяти (MIT, 2025)\n"
        "• <b>Эффект практики:</b> +4.9 балла со 2-й попытки IQ-теста (Scharfen, 2018)\n"
        "• <b>Что реально бустит:</b> системная учёба (+1–5 б/год), сон, кардио, креатин.\n\n"
        "Все карточки с первоисточниками — внутри Mini App во вкладке «Прогресс».",
        parse_mode="HTML",
    )
