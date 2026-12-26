import json
import random
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple


class BotDatabase:
    """Lightweight SQLite persistence for users, UTM sources, goals, and reminders."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=5.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout=5000")
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    user_id INTEGER PRIMARY KEY,
                    first_name TEXT DEFAULT '',
                    notify_enabled INTEGER DEFAULT 1,
                    notify_hour INTEGER DEFAULT 20,
                    last_active_date TEXT DEFAULT '',
                    last_reminded_date TEXT DEFAULT '',
                    source TEXT DEFAULT 'direct',
                    goal TEXT DEFAULT '',
                    last_seen_date TEXT DEFAULT '',
                    created_at TEXT NOT NULL
                )
                """
            )
            cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(users)").fetchall()
            }
            for col_name, col_def in (
                ("source", "TEXT DEFAULT 'direct'"),
                ("goal", "TEXT DEFAULT ''"),
                ("last_seen_date", "TEXT DEFAULT ''"),
            ):
                if col_name not in cols:
                    conn.execute(f"ALTER TABLE users ADD COLUMN {col_name} {col_def}")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    event_name TEXT NOT NULL,
                    payload_json TEXT DEFAULT '{}',
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS duel_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    first_name TEXT DEFAULT '',
                    level INTEGER NOT NULL DEFAULT 1,
                    banner_id TEXT DEFAULT '',
                    seed TEXT NOT NULL,
                    score INTEGER NOT NULL DEFAULT 0,
                    sec INTEGER NOT NULL DEFAULT 30,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_users_reminders ON users(notify_enabled, notify_hour, last_active_date, last_reminded_date)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_events_user_created ON events(user_id, created_at)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_duel_runs_level_id ON duel_runs(level, id DESC)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_duel_runs_user_seed ON duel_runs(user_id, seed)"
            )

    @staticmethod
    def _local_today(tz_offset_hours: int = 3) -> str:
        return (datetime.now(timezone.utc) + timedelta(hours=tz_offset_hours)).strftime("%Y-%m-%d")

    def upsert_user(
        self,
        user_id: int,
        first_name: str,
        source: Optional[str] = None,
        tz_offset_hours: int = 3,
    ) -> None:
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        today = self._local_today(tz_offset_hours)
        clean_source = (source or "direct").strip()[:32] or "direct"
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO users (user_id, first_name, source, last_seen_date, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    first_name = excluded.first_name,
                    last_seen_date = excluded.last_seen_date,
                    source = CASE
                        WHEN users.source = 'direct' AND excluded.source != 'direct'
                        THEN excluded.source
                        ELSE users.source
                    END
                """,
                (user_id, first_name[:64], clean_source, today, now),
            )

    def set_goal(self, user_id: int, goal: str, tz_offset_hours: int = 3) -> None:
        today = self._local_today(tz_offset_hours)
        with self._connect() as conn:
            conn.execute(
                "UPDATE users SET goal = ?, last_seen_date = ? WHERE user_id = ?",
                (goal[:32], today, user_id),
            )

    def log_event(
        self,
        user_id: int,
        event_name: str,
        payload: Optional[Dict[str, Any]] = None,
        tz_offset_hours: int = 3,
    ) -> None:
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        today = self._local_today(tz_offset_hours)
        raw_payload = json.dumps(payload or {}, ensure_ascii=False)[:1024]
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO events (user_id, event_name, payload_json, created_at) VALUES (?, ?, ?, ?)",
                (user_id, event_name[:48], raw_payload, now),
            )
            conn.execute(
                "UPDATE users SET last_seen_date = ? WHERE user_id = ?",
                (today, user_id),
            )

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

    def mark_active(self, user_id: int, tz_offset_hours: int = 3) -> None:
        today = self._local_today(tz_offset_hours)
        with self._connect() as conn:
            conn.execute(
                "UPDATE users SET last_active_date = ?, last_seen_date = ? WHERE user_id = ?",
                (today, today, user_id),
            )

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

    def stats(self, tz_offset_hours: int = 3) -> Dict[str, Any]:
        today_dt = datetime.now(timezone.utc) + timedelta(hours=tz_offset_hours)
        today_str = today_dt.strftime("%Y-%m-%d")
        week_ago_str = (today_dt - timedelta(days=6)).strftime("%Y-%m-%d")
        with self._connect() as conn:
            total = int(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0])
            subs = int(conn.execute("SELECT COUNT(*) FROM users WHERE notify_enabled = 1").fetchone()[0])
            active_today = int(
                conn.execute(
                    "SELECT COUNT(*) FROM users WHERE last_seen_date = ? OR last_active_date = ?",
                    (today_str, today_str),
                ).fetchone()[0]
            )
            active_7d = int(
                conn.execute(
                    "SELECT COUNT(*) FROM users WHERE last_seen_date >= ? OR last_active_date >= ?",
                    (week_ago_str, week_ago_str),
                ).fetchone()[0]
            )
            lesson_users = int(
                conn.execute("SELECT COUNT(*) FROM users WHERE last_active_date != ''").fetchone()[0]
            )
            sources = [
                (str(r["source"] or "direct"), int(r["cnt"]))
                for r in conn.execute(
                    "SELECT source, COUNT(*) AS cnt FROM users GROUP BY source ORDER BY cnt DESC"
                ).fetchall()
            ]
            goals = [
                (str(r["goal"]), int(r["cnt"]))
                for r in conn.execute(
                    "SELECT goal, COUNT(*) AS cnt FROM users WHERE goal != '' GROUP BY goal ORDER BY cnt DESC"
                ).fetchall()
            ]
            return {
                "total_users": total,
                "notify_enabled": subs,
                "active_today": active_today,
                "active_7d": active_7d,
                "lesson_users": lesson_users,
                "sources": sources,
                "goals": goals,
            }

    def save_duel_run(
        self,
        user_id: int,
        first_name: str,
        level: int,
        banner_id: str,
        seed: str,
        score: int,
        sec: int,
    ) -> bool:
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        clean_seed = "".join(ch for ch in seed if ch.isalnum() or ch in ("_", "-"))[:64]
        if len(clean_seed) < 4:
            return False
        clean_banner = banner_id[:16]
        clean_name = (first_name or "Игрок")[:40]
        clean_lvl = max(1, min(99, int(level)))
        clean_score = max(0, min(5, int(score)))
        clean_sec = max(1, min(999, int(sec)))
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT id FROM duel_runs WHERE user_id = ? AND seed = ? LIMIT 1",
                (user_id, clean_seed),
            ).fetchone()
            if existing:
                conn.execute(
                    """
                    UPDATE duel_runs
                    SET first_name = ?, level = ?, banner_id = ?, score = ?, sec = ?, created_at = ?
                    WHERE id = ?
                    """,
                    (clean_name, clean_lvl, clean_banner, clean_score, clean_sec, now, int(existing["id"])),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO duel_runs (user_id, first_name, level, banner_id, seed, score, sec, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (user_id, clean_name, clean_lvl, clean_banner, clean_seed, clean_score, clean_sec, now),
                )
        return True

    def find_duel_opponent(
        self,
        target_level: int,
        exclude_user_id: Optional[int] = None,
    ) -> Optional[Dict[str, Any]]:
        lvl = max(1, min(99, int(target_level)))
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT first_name, level, banner_id, seed, score, sec, created_at
                FROM duel_runs
                WHERE (? IS NULL OR user_id != ?)
                ORDER BY
                    CASE WHEN ABS(level - ?) <= 2 THEN 0 ELSE 1 END ASC,
                    ABS(level - ?) ASC,
                    id DESC
                LIMIT 12
                """,
                (exclude_user_id, exclude_user_id, lvl, lvl),
            ).fetchall()
            if not rows:
                return None
            near = [r for r in rows if abs(int(r["level"]) - lvl) <= 2]
            pool = near[:6] if near else rows[:3]
            row = random.choice(pool)
            return {
                "first_name": str(row["first_name"] or "Игрок"),
                "level": int(row["level"]),
                "banner_id": str(row["banner_id"] or ""),
                "seed": str(row["seed"]),
                "score": int(row["score"]),
                "sec": int(row["sec"]),
            }
