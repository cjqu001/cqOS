"""The server's own small database: sign-ins, audit log, habit undo journal and confirmation codes.

Tasks, projects and habits are never stored here; they stay in CQ OS and the Habit Tracker.
Tokens are kept only as SHA-256 hashes, the password only as a scrypt hash.
"""

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, info TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS grants (
  hash TEXT PRIMARY KEY, kind TEXT NOT NULL, client_id TEXT NOT NULL, family TEXT NOT NULL,
  data TEXT NOT NULL, expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, client_id TEXT, module TEXT, tool TEXT NOT NULL,
  write INTEGER NOT NULL, outcome TEXT NOT NULL, args TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS habit_journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at REAL NOT NULL, habit_id INTEGER NOT NULL, day TEXT NOT NULL,
  mode TEXT NOT NULL, amount REAL, before TEXT NOT NULL, after TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS confirmations (hash TEXT PRIMARY KEY, action TEXT NOT NULL, expires REAL NOT NULL);
"""


def sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


class Store:
    def __init__(self, path: Path | str):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.con = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.con.row_factory = sqlite3.Row
        self.con.executescript(SCHEMA)
        if os.name == "posix":
            os.chmod(path, 0o600)

    def run(self, sql: str, *args: Any) -> list[sqlite3.Row]:
        with self.lock:
            return self.con.execute(sql, args).fetchall()

    def insert(self, sql: str, *args: Any) -> int:
        with self.lock:
            return self.con.execute(sql, args).lastrowid or 0

    def close(self) -> None:
        with self.lock:
            self.con.close()

    # --- owner password ---
    def set_password(self, password: str) -> None:
        if len(password) < 12:
            raise ValueError("use at least 12 characters")
        salt = secrets.token_bytes(16)
        self.run("INSERT OR REPLACE INTO meta VALUES ('password', ?)", f"{salt.hex()}${_scrypt(password, salt).hex()}")
        self.sign_out()  # a new password ends every existing connection

    def has_password(self) -> bool:
        return bool(self.run("SELECT 1 FROM meta WHERE key='password'"))

    def check_password(self, password: str) -> bool:
        row = self.run("SELECT value FROM meta WHERE key='password'")
        if not row:
            return False
        salt, digest = row[0]["value"].split("$")
        return hmac.compare_digest(_scrypt(password, bytes.fromhex(salt)), bytes.fromhex(digest))

    def sign_out(self) -> None:
        self.run("DELETE FROM grants")

    # --- audit ---
    def audit(self, at: str, client_id: str, module: str, tool: str, write: bool, outcome: str, args: dict, detail: str = "") -> None:
        self.insert("INSERT INTO audit(at, client_id, module, tool, write, outcome, args, detail) VALUES (?,?,?,?,?,?,?,?)",
                    at, client_id, module, tool, int(write), outcome, json.dumps(args, default=str)[:2000], detail[:500])

    # --- confirmations: one use, ten minutes, only for the exact action they were made for ---
    def ask(self, action: str) -> str:
        code = secrets.token_hex(4)
        self.run("DELETE FROM confirmations WHERE expires < ?", time.time())
        self.run("INSERT INTO confirmations VALUES (?,?,?)", sha(code), action, time.time() + 600)
        return code

    def confirmed(self, code: str, action: str) -> bool:
        return bool(self.run("DELETE FROM confirmations WHERE hash=? AND action=? AND expires>=? RETURNING 1", sha(code), action, time.time()))


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
