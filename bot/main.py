import asyncio
import logging

from aiogram import Bot, Dispatcher
from aiogram.exceptions import TelegramRetryAfter

from bot.config import load_bot_token, load_webapp_url
from bot.handlers import miniapp, start
from bot.keyboards.inline import build_menu_button
from bot.middlewares.throttling import ThrottlingMiddleware


async def main() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    token = load_bot_token()
    webapp_url = load_webapp_url()

    bot = Bot(token=token)
    dp = Dispatcher()

    dp.message.middleware(ThrottlingMiddleware(0.7))
    dp.include_router(start.router)
    dp.include_router(miniapp.router)

    try:
        await bot.set_chat_menu_button(menu_button=build_menu_button(webapp_url))
        me = await bot.get_me()
        logging.info("Bot @%s started. Mini App URL: %s", me.username, webapp_url)
    except TelegramRetryAfter as e:
        await asyncio.sleep(e.retry_after)
    except Exception as exc:
        logging.warning("Menu button setup skipped: %s", exc)

    await dp.start_polling(bot, allowed_updates=dp.resolve_used_update_types())


if __name__ == "__main__":
    asyncio.run(main())
