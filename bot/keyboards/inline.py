from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    WebAppInfo,
)


def get_main_keyboard(webapp_url: str, duel_seed: str | None = None) -> InlineKeyboardMarkup:
    url = f"{webapp_url}?duel={duel_seed}" if duel_seed else webapp_url
    btn_text = "Принять дуэль в Cortex" if duel_seed else "Открыть Cortex"
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text=btn_text, web_app=WebAppInfo(url=url))],
            [
                InlineKeyboardButton(text="Создать дуэль", callback_data="create_duel"),
                InlineKeyboardButton(text="О проекте", callback_data="about_science"),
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
                    web_app=WebAppInfo(url=f"{webapp_url}?duel={duel_seed}"),
                )
            ],
            [
                InlineKeyboardButton(
                    text="Отправить другу в чат",
                    switch_inline_query=f"Вызов в Cortex: одинаковые задачи на расчёт и логику. {duel_link}",
                )
            ],
        ]
    )


def build_menu_button(webapp_url: str) -> MenuButtonWebApp:
    return MenuButtonWebApp(text="Cortex", web_app=WebAppInfo(url=webapp_url))
