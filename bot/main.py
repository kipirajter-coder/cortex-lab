import asyncio
import logging
from contextlib import suppress
from datetime import datetime, timedelta, timezone

from aiogram import Bot, Dispatcher
from aiogram.exceptions import TelegramForbiddenError, TelegramRetryAfter
from aiohttp import web

from bot.config import (
    load_api_port,
    load_bot_token,
    load_cors_origins,
    load_db_path,
    load_tz_offset,
    load_webapp_url,
)
from bot.handlers import miniapp, start
from bot.keyboards.inline import build_menu_button, get_reminder_keyboard
from bot.middlewares.throttling import ThrottlingMiddleware
from bot.services.api import create_api_app
from bot.services.database import BotDatabase


async def reminder_loop(
    bot: Bot,
    webapp_url: str,
    db: BotDatabase,
    tz_offset: int,
    bot_username: str = "",
) -> None:
    """Checks once a minute for users scheduled for a daily nudge."""
    while True:
        try:
            now_local = datetime.now(timezone.utc) + timedelta(hours=tz_offset)
            today_str = now_local.strftime("%Y-%m-%d")
            hour = now_local.hour
            due_users = db.get_due_reminders(today_str, hour)
            for uid in due_users:
                sent = False
                for attempt in range(2):
                    try:
                        await bot.send_message(
                            chat_id=uid,
                            text="🔥 <b>Cortex ждёт 1 урок сегодня</b>\n\nПройди короткий раунд на трассе, чтобы продлить серию и забрать награду.",
                            reply_markup=get_reminder_keyboard(webapp_url, bot_username=bot_username),
                            parse_mode="HTML",
                        )
                        sent = True
                        break
                    except TelegramForbiddenError:
                        db.set_notify(uid, False)
                        break
                    except TelegramRetryAfter as e:
                        await asyncio.sleep(min(float(e.retry_after), 30.0))
                    except Exception as exc:
                        logging.warning("Reminder failed for %s: %s", uid, exc)
                        break
                if sent:
                    try:
                        db.mark_reminded(uid, today_str)
                    except Exception as exc:
                        logging.error("Failed to mark_reminded for %s: %s", uid, exc)
                await asyncio.sleep(0.05)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logging.warning("Reminder loop tick error: %s", exc)
        await asyncio.sleep(60)


async def main() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    token = load_bot_token()
    webapp_url = load_webapp_url()
    tz_offset = load_tz_offset()
    api_port = load_api_port()
    db = BotDatabase(load_db_path())

    bot = Bot(token=token)
    dp = Dispatcher()
    dp["db"] = db

    throttle = ThrottlingMiddleware(0.7)
    dp.message.middleware(throttle)
    dp.callback_query.middleware(throttle)
    dp.include_router(start.router)
    dp.include_router(miniapp.router)

    bot_username = ""
    try:
        me = await bot.get_me()
        bot_username = me.username or ""
        dp["bot_username"] = bot_username
        await bot.set_chat_menu_button(
            menu_button=build_menu_button(webapp_url, bot_username=bot_username)
        )
        logging.info("Bot @%s started. Mini App URL: %s", bot_username, webapp_url)
    except TelegramRetryAfter as e:
        await asyncio.sleep(e.retry_after)
    except Exception as exc:
        logging.warning("Menu button setup skipped: %s", exc)

    api_runner = web.AppRunner(
        create_api_app(db, token, tz_offset, allowed_origins=load_cors_origins(webapp_url))
    )
    await api_runner.setup()
    api_site = web.TCPSite(api_runner, "0.0.0.0", api_port)
    await api_site.start()
    logging.info("Mini App analytics API listening on :%s", api_port)

    reminder_task = asyncio.create_task(
        reminder_loop(bot, webapp_url, db, tz_offset, bot_username=bot_username)
    )
    try:
        await dp.start_polling(bot, allowed_updates=dp.resolve_used_update_types())
    finally:
        reminder_task.cancel()
        with suppress(asyncio.CancelledError):
            await reminder_task
        await api_runner.cleanup()
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(main())
