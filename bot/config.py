from pathlib import Path
import os

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_WEBAPP_URL = "https://kipirajter-coder.github.io/cortex-lab/"


def load_bot_token() -> str:
    env_token = os.getenv("BOT_TOKEN", "").strip()
    if env_token:
        return env_token

    for filename in (".env", "token.txt"):
        candidate = ROOT_DIR / filename
        if not candidate.exists():
            continue
        raw = candidate.read_text(encoding="utf-8-sig").strip()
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


def load_webapp_url() -> str:
    env_url = os.getenv("WEBAPP_URL", "").strip()
    if env_url:
        return env_url
    env_file = ROOT_DIR / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if line.startswith("WEBAPP_URL="):
                val = line.split("=", 1)[1].strip().strip('"').strip("'")
                if val:
                    return val
    return DEFAULT_WEBAPP_URL


def load_tz_offset() -> int:
    raw = os.getenv("BOT_TZ_OFFSET", "3").strip()
    try:
        return int(raw)
    except ValueError:
        return 3
