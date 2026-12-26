import hashlib
import hmac
import json
import time
from typing import Any, Dict, Optional, Set
from urllib.parse import parse_qsl

from aiohttp import web

from bot.services.database import BotDatabase


def verify_telegram_init_data(
    init_data: str,
    bot_token: str,
    max_age_sec: int = 86400,
) -> Optional[Dict[str, Any]]:
    """Verifies Telegram WebApp initData HMAC-SHA256 signature, duplicate keys, and auth_date freshness."""
    if not init_data or not bot_token:
        return None
    pairs_list = parse_qsl(init_data, keep_blank_values=True)
    pairs = dict(pairs_list)
    if len(pairs_list) != len(pairs):
        return None
    received_hash = pairs.pop("hash", "")
    if not received_hash:
        return None

    data_check = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
    expected_hash = hmac.new(secret, data_check.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hash, received_hash):
        return None

    raw_auth_date = pairs.get("auth_date", "")
    if not raw_auth_date:
        return None
    try:
        auth_date = int(raw_auth_date)
    except ValueError:
        return None
    now = int(time.time())
    if auth_date > now + 300 or (max_age_sec > 0 and now - auth_date > max_age_sec):
        return None

    raw_user = pairs.get("user")
    if not raw_user:
        return {}
    try:
        parsed = json.loads(raw_user)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return None


def _make_cors_middleware(allowed_origins: Set[str]):
    @web.middleware
    async def cors_middleware(request: web.Request, handler):
        origin = request.headers.get("Origin", "").rstrip("/")
        allow_origin = ""
        if origin and ("*" in allowed_origins or origin in allowed_origins):
            allow_origin = origin
        if request.method == "OPTIONS":
            resp = web.Response(status=204)
        else:
            resp = await handler(request)
        if allow_origin:
            resp.headers["Access-Control-Allow-Origin"] = allow_origin
            resp.headers["Vary"] = "Origin"
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
        return resp

    return cors_middleware


def _make_rate_limiter(max_per_window: int = 30, window_sec: float = 60.0, max_keys: int = 2000):
    buckets: Dict[str, list[float]] = {}

    def allow(key: str) -> bool:
        now = time.monotonic()
        cutoff = now - window_sec
        if len(buckets) > max_keys:
            stale = [k for k, ts_list in buckets.items() if not ts_list or ts_list[-1] < cutoff]
            for k in stale:
                del buckets[k]
        arr = [t for t in buckets.get(key, []) if t >= cutoff]
        if len(arr) >= max_per_window:
            buckets[key] = arr
            return False
        arr.append(now)
        buckets[key] = arr
        return True

    return allow


def create_api_app(
    db: BotDatabase,
    bot_token: str,
    tz_offset: int,
    allowed_origins: Optional[Set[str]] = None,
) -> web.Application:
    origins = allowed_origins if allowed_origins is not None else {"https://kipirajter-coder.github.io"}
    rate_allow = _make_rate_limiter()
    app = web.Application(
        client_max_size=16 * 1024,
        middlewares=[_make_cors_middleware(origins)],
    )

    async def handle_health(_request: web.Request) -> web.Response:
        return web.json_response({"ok": True})

    async def handle_event(request: web.Request) -> web.Response:
        if not rate_allow(request.remote or "unknown"):
            return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
        try:
            body = await request.json()
        except web.HTTPException:
            raise
        except Exception:
            return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
        if not isinstance(body, dict):
            return web.json_response({"ok": False, "error": "invalid_body"}, status=400)

        init_data = str(body.get("initData", ""))
        user = verify_telegram_init_data(init_data, bot_token)
        if user is None or "id" not in user:
            return web.json_response({"ok": False, "error": "unauthorized"}, status=401)

        uid = int(user["id"])
        first_name = str(user.get("first_name", ""))
        raw_event = str(body.get("event", "")).strip()
        event_name = "".join(ch for ch in raw_event if ch.isalnum() or ch in "_-")[:48]
        payload = body.get("payload") if isinstance(body.get("payload"), dict) else {}

        db.upsert_user(uid, first_name, tz_offset_hours=tz_offset)
        if event_name == "onboarding_goal":
            goal = str(payload.get("goal", "")).strip()[:32]
            if goal:
                db.set_goal(uid, goal, tz_offset_hours=tz_offset)
        elif event_name in ("lesson_done", "program_run", "duel_done"):
            db.mark_active(uid, tz_offset_hours=tz_offset)

        if event_name:
            db.log_event(uid, event_name, payload, tz_offset_hours=tz_offset)

        return web.json_response({"ok": True})

    async def handle_duel_submit(request: web.Request) -> web.Response:
        if not rate_allow(request.remote or "unknown"):
            return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
        try:
            body = await request.json()
        except web.HTTPException:
            raise
        except Exception:
            return web.json_response({"ok": False, "error": "invalid_json"}, status=400)
        if not isinstance(body, dict):
            return web.json_response({"ok": False, "error": "invalid_body"}, status=400)

        init_data = str(body.get("initData", ""))
        user = verify_telegram_init_data(init_data, bot_token)
        if user is None or "id" not in user:
            return web.json_response({"ok": False, "error": "unauthorized"}, status=401)

        uid = int(user["id"])
        first_name = str(user.get("first_name", "") or "Игрок")
        try:
            level = int(body.get("level", 1))
            score = int(body.get("score", 0))
            sec = int(body.get("sec", 30))
        except (TypeError, ValueError):
            return web.json_response({"ok": False, "error": "bad_numbers"}, status=400)

        banner_id = str(body.get("bannerId", "")).strip()[:16]
        raw_seed = str(body.get("seed", "")).strip()
        clean_seed = "".join(ch for ch in raw_seed if ch.isalnum() or ch in ("_", "-"))[:64]
        if len(clean_seed) < 4:
            return web.json_response({"ok": False, "error": "invalid_seed"}, status=400)

        db.upsert_user(uid, first_name, tz_offset_hours=tz_offset)
        db.mark_active(uid, tz_offset_hours=tz_offset)
        saved = db.save_duel_run(uid, first_name, level, banner_id, clean_seed, score, sec)
        if not saved:
            return web.json_response({"ok": False, "error": "invalid_seed"}, status=400)
        return web.json_response({"ok": True})

    async def handle_duel_match(request: web.Request) -> web.Response:
        if not rate_allow(request.remote or "unknown"):
            return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
        try:
            target_level = int(request.query.get("level", "1"))
        except ValueError:
            target_level = 1
        exclude_raw = request.query.get("exclude_uid", "").strip()
        exclude_uid: Optional[int] = None
        if exclude_raw:
            try:
                exclude_uid = int(exclude_raw)
            except ValueError:
                exclude_uid = None

        opponent = db.find_duel_opponent(target_level, exclude_user_id=exclude_uid)
        return web.json_response({"ok": True, "opponent": opponent})

    app.router.add_get("/health", handle_health)
    app.router.add_post("/api/event", handle_event)
    app.router.add_post("/api/duel/submit", handle_duel_submit)
    app.router.add_get("/api/duel/match", handle_duel_match)
    return app
