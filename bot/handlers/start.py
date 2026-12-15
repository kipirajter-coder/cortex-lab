import secrets
from aiogram import F, Router
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import CallbackQuery, Message

from bot.config import load_webapp_url
from bot.keyboards.inline import get_duel_share_keyboard, get_main_keyboard

router = Router(name="start")


@router.message(CommandStart())
async def cmd_start(message: Message, command: CommandObject) -> None:
    webapp_url = load_webapp_url()
    args = (command.args or "").strip()

    if args.startswith("duel_"):
        seed = args.removeprefix("duel_")[:24]
        await message.answer(
            "⚔️ <b>Тебе бросили когнитивную дуэль!</b>\n\n"
            "Одинаковый набор прогрессивных матриц и ловушек CRT. "
            "Жми кнопку ниже и проверь свой результат:",
            reply_markup=get_main_keyboard(webapp_url, duel_seed=seed),
            parse_mode="HTML",
        )
        return

    await message.answer(
        "<b>Cortex — тренировки для ясной головы</b>\n\n"
        "• 3 минуты в день: бытовой расчёт, фильтр манипуляций, точная речь и скорость реакции\n"
        "• Первые 45 секунд — быстрая проверка темпа без анкет\n"
        "• Команда /duel — одинаковый набор задач для двоих\n\n"
        "Открывай приложение кнопкой ниже.",
        reply_markup=get_main_keyboard(webapp_url),
        parse_mode="HTML",
    )


@router.message(Command("duel"))
async def cmd_duel(message: Message) -> None:
    webapp_url = load_webapp_url()
    me = await message.bot.get_me()
    seed = secrets.token_hex(4)
    duel_link = f"https://t.me/{me.username}?start=duel_{seed}"
    await message.answer(
        f"⚔️ <b>Дуэль создана</b> (код <code>{seed}</code>)\n\n"
        f"Отправь эту ссылку другу — вы оба получите <b>одинаковые</b> задачи:\n"
        f"{duel_link}",
        reply_markup=get_duel_share_keyboard(me.username or "", seed, webapp_url),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "create_duel")
async def cb_create_duel(callback: CallbackQuery) -> None:
    await callback.answer()
    webapp_url = load_webapp_url()
    me = await callback.bot.get_me()
    seed = secrets.token_hex(4)
    duel_link = f"https://t.me/{me.username}?start=duel_{seed}"
    await callback.message.answer(
        f"⚔️ <b>Дуэль создана</b> (код <code>{seed}</code>)\n\n"
        f"Перешли ссылку другу — у вас будут одинаковые матрицы и вопросы:\n{duel_link}",
        reply_markup=get_duel_share_keyboard(me.username or "", seed, webapp_url),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "about_science")
async def cb_about_science(callback: CallbackQuery) -> None:
    await callback.answer()
    await callback.message.answer(
        "📚 <b>На чём основан Cortex Lab</b>\n\n"
        "• <b>Недосып:</b> 6 ч сна 14 дней = 24 ч без сна (Van Dongen, 2003)\n"
        "• <b>Короткие видео:</b> падение контроля импульсов r = −0.41 (Psych. Bull., 2025)\n"
        "• <b>ИИ-аутсорсинг:</b> падение связности на ЭЭГ «когнитивный долг» (MIT, 2025)\n"
        "• <b>Эффект практики:</b> +4.9 балла со 2-й попытки теста (Scharfen, 2018)\n"
        "• <b>Что реально бустит:</b> образование (+1–5 б/год), сон, кардио/BDNF, креатин.\n\n"
        "Все карточки с первоисточниками — во вкладке «Наука» внутри Mini App.",
        parse_mode="HTML",
    )
