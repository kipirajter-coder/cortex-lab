import hashlib
import hmac
import json
from typing import Any, Dict, Optional
from urllib.parse import parse_qsl

from aiohttp import web

from bot.services.database import BotDatabase


def verify_telegram_init_data(init_data: str, bot_token: str) -> Optional[Dict[str, Any]]:
    """Verifies Telegram WebApp initData HMAC-SHA256 signature and extracts user dict."""
    if not init_data:
        return None
    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    received_hash = pairs.pop("hash", "")
    if not received_hash:
        return None

    data_check = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
    expected_hash = hmac.new(secret, data_check.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hash, received_hash):
        return None

    raw_user = pairs.get("user")
    if not raw_user:
        return {}
    try:
        parsed = json.loads(raw_user)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return None


@web.middleware
async def cors_middleware(request: web.Request, handler):
    if request.method == "OPTIONS":
        resp = web.Response(status=204)
    else:
        resp = await handler(request)
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return resp


def create_api_app(db: BotDatabase, bot_token: str, tz_offset: int) -> web.Application:
    app = web.Application(middlewares=[cors_middleware])

    async def handle_health(_request: web.Request) -> web.Response:
        return web.json_response({"ok": True})

    async def handle_event(request: web.Request) -> web.Response:
        try:
            body = await request.json()
        except Exception:
            return web.json_response({"ok": False, "error": "invalid_json"}, status=400)

        init_data = str(body.get("initData", ""))
        user = verify_telegram_init_data(init_data, bot_token)
        if user is None or "id" not in user:
            return web.json_response({"ok": False, "error": "unauthorized"}, status=401)

        uid = int(user["id"])
        first_name = str(user.get("first_name", ""))
        event_name = str(body.get("event", "")).strip()[:48]
        payload = body.get("payload") if isinstance(body.get("payload"), dict) else {}

        db.upsert_user(uid, first_name, tz_offset_hours=tz_offset)
        if event_name == "onboarding_goal":
            goal = str(payload.get("goal", "")).strip()
            if goal:
                db.set_goal(uid, goal, tz_offset_hours=tz_offset)
        elif event_name in ("lesson_done", "program_run", "duel_done"):
            db.mark_active(uid, tz_offset_hours=tz_offset)

        if event_name:
            db.log_event(uid, event_name, payload, tz_offset_hours=tz_offset)

        return web.json_response({"ok": True})

    app.router.add_get("/health", handle_health)
    app.router.add_post("/api/event", handle_event)
    return app
