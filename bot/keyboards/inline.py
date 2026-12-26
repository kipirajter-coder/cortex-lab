from urllib.parse import quote, urlencode

from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    WebAppInfo,
)

from bot.config import load_api_base_url


def _webapp_url(base_url: str, duel_seed: str | None = None, bot_username: str | None = None) -> str:
    params: dict[str, str] = {}
    if duel_seed:
        params["duel"] = duel_seed
    if bot_username:
        params["bot"] = bot_username
    api_url = load_api_base_url()
    if api_url:
        params["api"] = api_url
    if not params:
        return base_url
    sep = "&" if "?" in base_url else "?"
    return f"{base_url}{sep}{urlencode(params)}"


def get_main_keyboard(
    webapp_url: str,
    duel_seed: str | None = None,
    bot_username: str | None = None,
) -> InlineKeyboardMarkup:
    url = _webapp_url(webapp_url, duel_seed=duel_seed, bot_username=bot_username)
    btn_text = "Принять дуэль в Cortex" if duel_seed else "Открыть Cortex"
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text=btn_text, web_app=WebAppInfo(url=url))],
            [
                InlineKeyboardButton(text="Дуэль с другом", callback_data="create_duel"),
                InlineKeyboardButton(text="Напоминания", callback_data="notify_menu"),
            ],
            [InlineKeyboardButton(text="На чём основано", callback_data="about_science")],
        ]
    )


def get_notify_keyboard(enabled: bool, hour: int) -> InlineKeyboardMarkup:
    def tag(h: int) -> str:
        return f"✓ {h:02d}:00" if enabled and hour == h else f"{h:02d}:00"

    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text=tag(10), callback_data="set_notify:10"),
                InlineKeyboardButton(text=tag(19), callback_data="set_notify:19"),
                InlineKeyboardButton(text=tag(21), callback_data="set_notify:21"),
            ],
            [
                InlineKeyboardButton(
                    text="✓ Отключены" if not enabled else "Отключить напоминания",
                    callback_data="set_notify:off",
                )
            ],
        ]
    )


def get_duel_share_keyboard(bot_username: str, duel_seed: str, webapp_url: str) -> InlineKeyboardMarkup:
    duel_link = f"https://t.me/{bot_username}?start=duel_{duel_seed}"
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="Пройти эту дуэль сам",
                    web_app=WebAppInfo(
                        url=_webapp_url(webapp_url, duel_seed=duel_seed, bot_username=bot_username)
                    ),
                )
            ],
            [
                InlineKeyboardButton(
                    text="Отправить другу в чат",
                    url=f"https://t.me/share/url?url={quote(duel_link)}&text={quote('Вызов в Cortex: 5 случайных раундов на реакцию, память и логику!')}",
                )
            ],
        ]
    )


def get_reminder_keyboard(webapp_url: str, bot_username: str | None = None) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="Открыть трассу в Cortex",
                    web_app=WebAppInfo(url=_webapp_url(webapp_url, bot_username=bot_username)),
                )
            ],
            [InlineKeyboardButton(text="Выключить напоминания", callback_data="set_notify:off")],
        ]
    )


def build_menu_button(webapp_url: str, bot_username: str | None = None) -> MenuButtonWebApp:
    return MenuButtonWebApp(
        text="Cortex",
        web_app=WebAppInfo(url=_webapp_url(webapp_url, bot_username=bot_username)),
    )
