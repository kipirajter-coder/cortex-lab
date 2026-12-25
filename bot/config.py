from pathlib import Path
import os

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_WEBAPP_URL = "https://kipirajter-coder.github.io/cortex-lab/"


def load_bot_token() -> str:
    env_token = _load_env_setting("BOT_TOKEN", "")
    if env_token:
        return env_token

    token_file = ROOT_DIR / "token.txt"
    if token_file.exists():
        raw = token_file.read_text(encoding="utf-8-sig").strip()
        for line in raw.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("BOT_TOKEN="):
                val = line.split("=", 1)[1].strip().strip('"').strip("'")
                if val:
                    return val
            if ":" in line and " " not in line:
                return line

    raise RuntimeError(
        "Не найден токен бота. Положи токен от @BotFather в token.txt или переменную BOT_TOKEN."
    )


def _load_env_setting(key: str, default: str = "") -> str:
    env_val = os.getenv(key, "").strip()
    if env_val:
        return env_val
    env_file = ROOT_DIR / ".env"
    if env_file.exists():
        prefix = f"{key}="
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if line.startswith(prefix):
                val = line.split("=", 1)[1].strip().strip('"').strip("'")
                if val:
                    return val
    return default


def load_webapp_url() -> str:
    return _load_env_setting("WEBAPP_URL", DEFAULT_WEBAPP_URL)


def load_api_base_url() -> str:
    return _load_env_setting("API_BASE_URL", "").rstrip("/")


def load_api_port() -> int:
    raw = _load_env_setting("BOT_API_PORT", "8080")
    try:
        return max(1, min(65535, int(raw)))
    except ValueError:
        return 8080


def load_admin_ids() -> set[int]:
    raw = _load_env_setting("ADMIN_IDS", "") or _load_env_setting("BOT_ADMIN_IDS", "")
    ids: set[int] = set()
    for part in raw.replace(";", ",").split(","):
        part = part.strip()
        if part.isascii() and part.isdigit():
            ids.add(int(part))
    return ids


def load_db_path() -> Path:
    raw = _load_env_setting("BOT_DB_PATH", "")
    if raw:
        p = Path(raw)
        p.parent.mkdir(parents=True, exist_ok=True)
        return p
    return ROOT_DIR / "bot" / "cortex_bot.db"


def load_cors_origins(webapp_url: str = DEFAULT_WEBAPP_URL) -> set[str]:
    from urllib.parse import urlparse

    raw = _load_env_setting("CORS_ORIGINS", "")
    if raw:
        return {part.strip().rstrip("/") for part in raw.split(",") if part.strip()}
    parsed = urlparse(webapp_url)
    if parsed.scheme and parsed.netloc:
        return {f"{parsed.scheme}://{parsed.netloc}"}
    return set()


def load_tz_offset() -> int:
    raw = _load_env_setting("BOT_TZ_OFFSET", "3")
    try:
        return int(raw)
    except ValueError:
        return 3
