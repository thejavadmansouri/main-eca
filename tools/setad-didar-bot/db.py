"""SQLite persistence for deduplicating Setad opportunities and logging sync runs."""

from datetime import datetime, timezone
import os
import sqlite3
import threading
from typing import Any, Dict, List, Optional


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class BotDatabase:
    """Thread-safe SQLite storage for synced Setad deals and run history."""

    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=15)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS synced_opportunities (
                    setad_number TEXT PRIMARY KEY,
                    board_code INTEGER,
                    board_name TEXT,
                    title TEXT,
                    org_name TEXT,
                    province TEXT,
                    city TEXT,
                    category_name TEXT,
                    base_price REAL,
                    send_deadline TEXT,
                    doc_deadline TEXT,
                    direct_url TEXT,
                    didar_deal_id TEXT,
                    didar_company_id TEXT,
                    created_at TEXT,
                    updated_at TEXT
                );

                CREATE TABLE IF NOT EXISTS sync_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    started_at TEXT,
                    finished_at TEXT,
                    trigger_type TEXT,
                    fetched_count INTEGER DEFAULT 0,
                    matched_count INTEGER DEFAULT 0,
                    created_count INTEGER DEFAULT 0,
                    skipped_count INTEGER DEFAULT 0,
                    error_count INTEGER DEFAULT 0,
                    status TEXT,
                    message TEXT
                );
                """
            )

    def is_synced(self, setad_number: str) -> bool:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT 1 FROM synced_opportunities WHERE setad_number = ?",
                (str(setad_number),),
            ).fetchone()
            return row is not None

    def get_synced_numbers(self) -> set:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT setad_number FROM synced_opportunities").fetchall()
            return {str(r["setad_number"]) for r in rows}

    def save_synced_opportunity(
        self,
        opp: Dict[str, Any],
        didar_deal_id: str,
        didar_company_id: Optional[str] = None,
    ) -> None:
        now = _now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO synced_opportunities (
                    setad_number, board_code, board_name, title, org_name,
                    province, city, category_name, base_price, send_deadline,
                    doc_deadline, direct_url, didar_deal_id, didar_company_id,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(setad_number) DO UPDATE SET
                    didar_deal_id = excluded.didar_deal_id,
                    didar_company_id = excluded.didar_company_id,
                    send_deadline = excluded.send_deadline,
                    doc_deadline = excluded.doc_deadline,
                    updated_at = excluded.updated_at
                """,
                (
                    str(opp.get("number", "")),
                    opp.get("boardCode"),
                    opp.get("boardName"),
                    opp.get("title"),
                    opp.get("orgName"),
                    opp.get("provinceName"),
                    opp.get("cityName"),
                    opp.get("categoryName"),
                    opp.get("basePrice"),
                    opp.get("jalaliSendDeadlineDate"),
                    opp.get("jalaliDocumentDeadlineDate"),
                    opp.get("directUrl"),
                    didar_deal_id,
                    didar_company_id,
                    now,
                    now,
                ),
            )

    def record_sync_run(
        self,
        started_at: str,
        trigger_type: str,
        fetched_count: int,
        matched_count: int,
        created_count: int,
        skipped_count: int,
        error_count: int,
        status: str,
        message: str,
    ) -> int:
        finished_at = _now_iso()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO sync_runs (
                    started_at, finished_at, trigger_type,
                    fetched_count, matched_count, created_count,
                    skipped_count, error_count, status, message
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    started_at,
                    finished_at,
                    trigger_type,
                    fetched_count,
                    matched_count,
                    created_count,
                    skipped_count,
                    error_count,
                    status,
                    message,
                ),
            )
            return int(cur.lastrowid)

    def get_history(self, limit_opps: int = 100, limit_runs: int = 30) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            opps = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM synced_opportunities ORDER BY created_at DESC LIMIT ?",
                    (limit_opps,),
                ).fetchall()
            ]
            runs = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?",
                    (limit_runs,),
                ).fetchall()
            ]
            total_synced = conn.execute(
                "SELECT COUNT(*) AS cnt FROM synced_opportunities"
            ).fetchone()["cnt"]
            return {
                "totalSynced": total_synced,
                "opportunities": opps,
                "runs": runs,
            }
