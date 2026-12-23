"""SQLite JSON-document store.

Each CQ OS collection (apps, tasks, projects, …) is one JSON document keyed by
name. This keeps Phase 1 simple; the interface (get/put/all_docs) is what the
rest of the backend uses, so moving to PostgreSQL (+pgvector) later only
changes this module.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

_lock = threading.Lock()
_DEFAULT = Path(__file__).resolve().parents[1] / "data" / "cqos.sqlite3"


def db_path() -> Path:
    return Path(os.environ.get("CQOS_DB", _DEFAULT))


def _connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path)
    con.execute("PRAGMA journal_mode=WAL")
    return con


def init() -> None:
    with _lock, _connect() as con:
        con.execute(
            "CREATE TABLE IF NOT EXISTS documents ("
            " key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)"
        )


def get(key: str) -> Any | None:
    with _lock, _connect() as con:
        row = con.execute("SELECT value FROM documents WHERE key = ?", (key,)).fetchone()
    return json.loads(row[0]) if row else None


def get_with_rev(key: str) -> tuple[Any | None, str | None]:
    """The document and its revision (when it was last written)."""
    with _lock, _connect() as con:
        row = con.execute("SELECT value, updated_at FROM documents WHERE key = ?", (key,)).fetchone()
    return (json.loads(row[0]), row[1]) if row else (None, None)


def revs() -> dict[str, str]:
    """Every document's revision, so a device can tell what changed without downloading it all."""
    with _lock, _connect() as con:
        return dict(con.execute("SELECT key, updated_at FROM documents").fetchall())


def _write(con: sqlite3.Connection, key: str, value: Any) -> str:
    now = datetime.now(timezone.utc).isoformat()
    con.execute(
        "INSERT INTO documents(key, value, updated_at) VALUES (?, ?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps(value), now),
    )
    return now


def put(key: str, value: Any) -> str:
    """Save a document; returns its new revision."""
    with _lock, _connect() as con:
        return _write(con, key, value)


def put_if(key: str, value: Any, rev: str) -> str | None:
    """Save only if the document is still at ``rev`` ("" = not stored yet); None when someone else saved first."""
    with _lock, _connect() as con:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute("SELECT updated_at FROM documents WHERE key = ?", (key,)).fetchone()
        return _write(con, key, value) if (row[0] if row else "") == rev else None


def mutate(keys: list[str], fn: Callable[[dict[str, Any]], dict[str, Any]]) -> None:
    """Read, change and write several documents as one step, so two devices saving at once can't lose an edit."""
    with _lock, _connect() as con:
        con.execute("BEGIN IMMEDIATE")
        docs: dict[str, Any] = {}
        for k in keys:
            row = con.execute("SELECT value FROM documents WHERE key = ?", (k,)).fetchone()
            docs[k] = json.loads(row[0]) if row else None
        for k, v in fn(docs).items():
            if v != docs.get(k):
                _write(con, k, v)


def delete(key: str) -> None:
    with _lock, _connect() as con:
        con.execute("DELETE FROM documents WHERE key = ?", (key,))


def all_docs() -> dict[str, Any]:
    with _lock, _connect() as con:
        rows = con.execute("SELECT key, value FROM documents").fetchall()
    return {k: json.loads(v) for k, v in rows}
