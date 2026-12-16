import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterator, List, Optional, Tuple


class BotDatabase:
    """Lightweight SQLite persistence for user reminders and active streaks."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    user_id INTEGER PRIMARY KEY,
                    first_name TEXT DEFAULT '',
                    notify_enabled INTEGER DEFAULT 1,
                    notify_hour INTEGER DEFAULT 20,
                    last_active_date TEXT DEFAULT '',
                    last_reminded_date TEXT DEFAULT '',
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def upsert_user(self, user_id: int, first_name: str) -> None:
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO users (user_id, first_name, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET first_name = excluded.first_name
                """,
                (user_id, first_name[:64], now),
            )
            conn.commit()

    def get_user(self, user_id: int) -> Optional[Tuple[int, int]]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT notify_enabled, notify_hour FROM users WHERE user_id = ?",
                (user_id,),
            ).fetchone()
            if not row:
                return None
            return int(row["notify_enabled"]), int(row["notify_hour"])

    def set_notify(self, user_id: int, enabled: bool, hour: Optional[int] = None) -> None:
        with self._connect() as conn:
            if hour is not None:
                conn.execute(
                    "UPDATE users SET notify_enabled = ?, notify_hour = ? WHERE user_id = ?",
                    (1 if enabled else 0, max(0, min(23, hour)), user_id),
                )
            else:
                conn.execute(
                    "UPDATE users SET notify_enabled = ? WHERE user_id = ?",
                    (1 if enabled else 0, user_id),
                )
            conn.commit()

    def mark_active(self, user_id: int, tz_offset_hours: int = 3) -> None:
        today = (datetime.now(timezone.utc) + timedelta(hours=tz_offset_hours)).strftime("%Y-%m-%d")
        with self._connect() as conn:
            conn.execute(
                "UPDATE users SET last_active_date = ? WHERE user_id = ?",
                (today, user_id),
            )
            conn.commit()

    def get_due_reminders(self, today_str: str, hour: int) -> List[int]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT user_id FROM users
                WHERE notify_enabled = 1
                  AND notify_hour = ?
                  AND last_active_date != ?
                  AND last_reminded_date != ?
                """,
                (hour, today_str, today_str),
            ).fetchall()
            return [int(r["user_id"]) for r in rows]

    def mark_reminded(self, user_id: int, today_str: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE users SET last_reminded_date = ? WHERE user_id = ?",
                (today_str, user_id),
            )
            conn.commit()

    def stats(self) -> Tuple[int, int]:
        with self._connect() as conn:
            total = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
            subs = conn.execute("SELECT COUNT(*) FROM users WHERE notify_enabled = 1").fetchone()[0]
            return int(total), int(subs)
