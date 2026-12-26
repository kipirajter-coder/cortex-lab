import html
import re
import secrets
from aiogram import F, Router
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import CallbackQuery, Message

from bot.config import load_admin_ids, load_tz_offset, load_webapp_url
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
    args = (command.args or "").strip()
    source = "direct"
    if args.startswith("src_"):
        source = args.removeprefix("src_")[:32] or "direct"
    elif args.startswith("duel_"):
        source = "duel"

    if message.from_user:
        db.upsert_user(
            message.from_user.id,
            message.from_user.first_name or "",
            source=source,
            tz_offset_hours=load_tz_offset(),
        )

    webapp_url = load_webapp_url()

    if args.startswith("duel_"):
        raw_seed = args.removeprefix("duel_").strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", raw_seed):
            await message.answer(
                "Код дуэли повреждён или устарел. Попроси друга прислать новую ссылку.",
                reply_markup=get_main_keyboard(webapp_url, bot_username=bot_username),
            )
            return
        await message.answer(
            "⚔️ <b>Тебе бросили дуэль в Cortex!</b>\n\n"
            "5 случайных раундов на реакцию, память и логику. "
            "Жми кнопку ниже и проверь свой счёт:",
            reply_markup=get_main_keyboard(webapp_url, duel_seed=raw_seed, bot_username=bot_username),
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


async def _send_duel_created(
    target_msg: Message,
    bot_username: str,
    intro_line: str,
) -> None:
    webapp_url = load_webapp_url()
    uname = bot_username
    if not uname:
        me = await target_msg.bot.get_me()
        uname = me.username or ""
    seed = secrets.token_hex(4)
    safe_seed = html.escape(seed)
    duel_link = f"https://t.me/{uname}?start=duel_{seed}"
    await target_msg.answer(
        f"⚔️ <b>Дуэль создана</b> (код <code>{safe_seed}</code>)\n\n"
        f"{intro_line}\n{html.escape(duel_link)}",
        reply_markup=get_duel_share_keyboard(uname, seed, webapp_url),
        parse_mode="HTML",
    )


async def _send_notify_menu(target_msg: Message, db: BotDatabase, user_id: int, text: str) -> None:
    info = db.get_user(user_id)
    enabled, hour = info if info else (1, 20)
    await target_msg.answer(
        text,
        reply_markup=get_notify_keyboard(bool(enabled), hour),
        parse_mode="HTML",
    )


@router.message(Command("duel"))
async def cmd_duel(message: Message, db: BotDatabase, bot_username: str = "") -> None:
    if message.from_user:
        db.upsert_user(message.from_user.id, message.from_user.first_name or "")
    await _send_duel_created(
        message,
        bot_username,
        "Отправь ссылку другу — вы пройдёте <b>одинаковые</b> 5 раундов:",
    )


@router.message(Command("notify"))
async def cmd_notify(message: Message, db: BotDatabase) -> None:
    if not message.from_user:
        return
    db.upsert_user(message.from_user.id, message.from_user.first_name or "")
    await _send_notify_menu(
        message,
        db,
        message.from_user.id,
        "🔔 <b>Ежедневные напоминания</b>\n\n"
        "Присылаю 1 короткий пинг в день (по времени сервера), чтобы не сгорела серия 🔥. Выбери удобный час:",
    )


@router.callback_query(F.data == "notify_menu")
async def cb_notify_menu(callback: CallbackQuery, db: BotDatabase) -> None:
    await callback.answer()
    if not callback.from_user or not callback.message:
        return
    db.upsert_user(callback.from_user.id, callback.from_user.first_name or "")
    await _send_notify_menu(
        callback.message,
        db,
        callback.from_user.id,
        "🔔 <b>Напоминания о серии</b>\nВыбери час или отключи:",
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
        try:
            hour = int(val)
        except ValueError:
            await callback.answer("Некорректный час", show_alert=True)
            return
        if not (0 <= hour <= 23):
            await callback.answer("Некорректный час", show_alert=True)
            return
        db.set_notify(callback.from_user.id, True, hour)
        await callback.answer(f"Поставил на {hour:02d}:00")
        enabled = True
    try:
        if callback.message:
            await callback.message.edit_reply_markup(reply_markup=get_notify_keyboard(enabled, hour))
    except Exception:
        pass


@router.callback_query(F.data == "create_duel")
async def cb_create_duel(callback: CallbackQuery, db: BotDatabase, bot_username: str = "") -> None:
    await callback.answer()
    if callback.from_user:
        db.upsert_user(callback.from_user.id, callback.from_user.first_name or "")
    if not callback.message:
        return
    await _send_duel_created(
        callback.message,
        bot_username,
        "Перешли ссылку другу — у вас будут одинаковые матрицы и задачи:",
    )


@router.message(Command("stats"))
async def cmd_stats(message: Message, db: BotDatabase) -> None:
    if not message.from_user:
        return
    uid = message.from_user.id
    admin_ids = load_admin_ids()
    if not admin_ids or uid not in admin_ids:
        await message.answer(
            f"🔒 Команда только для администратора.\n"
            f"Твой Telegram ID: <code>{uid}</code> (укажи его в <code>ADMIN_IDS</code> в <code>.env</code>).",
            parse_mode="HTML",
        )
        return

    s = db.stats(load_tz_offset())
    total = s["total_users"]
    conv = round((s["lesson_users"] / total) * 100) if total else 0

    src_lines = [
        f"• <code>{html.escape(str(src))}</code>: <b>{cnt}</b>"
        for src, cnt in (s["sources"] or [])[:8]
    ] or ["• Пока нет данных"]

    goal_names = {
        "calc": "Счёт без ошибок",
        "fact": "Фильтр фейков",
        "speech": "Речь и споры",
        "focus": "Реакция и фокус",
    }
    goal_lines = [
        f"• {html.escape(goal_names.get(g, str(g)))}: <b>{cnt}</b>"
        for g, cnt in (s["goals"] or [])
    ] or ["• Анкеты ещё не отправлялись (нужен серверный API)"]

    await message.answer(
        "📊 <b>Статистика Cortex</b>\n\n"
        f"• Всего активировали бота: <b>{total}</b>\n"
        f"• Активны сегодня: <b>{s['active_today']}</b> · за 7 дней: <b>{s['active_7d']}</b>\n"
        f"• Прошли урок/программу: <b>{s['lesson_users']}</b> ({conv}%)\n"
        f"• Напоминания включены: <b>{s['notify_enabled']}</b>\n\n"
        "<b>Источники трафика (UTM):</b>\n" + "\n".join(src_lines) + "\n\n"
        "<b>Цели из анкеты:</b>\n" + "\n".join(goal_lines),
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
