"""The part of the Habit Tracker's API that CQ OS uses, for tests. Same rules as the real app.py
(sum of entries per day, whole numbers in /api/log, DELETE only hides). Set CQOS_TRACKER_SRC to a folder
holding a copy of the real app to run the same tests against it."""

import json
import re
import sqlite3

import httpx

SCHEMA = """
CREATE TABLE habits (id INTEGER PRIMARY KEY, name TEXT UNIQUE, unit TEXT, daily_target INTEGER, input_type TEXT,
  category TEXT DEFAULT '', profile TEXT, created_at TEXT, archived INTEGER DEFAULT 0);
CREATE TABLE logs (id INTEGER PRIMARY KEY, habit_id INTEGER, log_date TEXT, value NUMERIC, missed INTEGER DEFAULT 0);
"""


class FakeTracker(httpx.BaseTransport):
    def __init__(self, path, today):
        self.db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)
        self.today = today

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        path, body = request.url.path, json.loads(request.read() or b"{}")
        status, out = self.route(request.method, path, dict(request.url.params), body)
        return httpx.Response(status, json=out)

    def route(self, method, path, q, b):
        db, profile = self.db, q.get("profile", "CQ")
        if m := re.fullmatch(r"/api/year/(\d+)", path):
            out = []
            for h in db.execute("SELECT * FROM habits WHERE archived=0 AND profile=? ORDER BY id", (profile,)).fetchall():
                first = db.execute("SELECT MIN(log_date) d FROM logs WHERE habit_id=?", (h["id"],)).fetchone()["d"]
                rows = db.execute("SELECT log_date d, SUM(value) v, MAX(missed) m FROM logs WHERE habit_id=? AND substr(log_date,1,4)=? GROUP BY 1",
                                  (h["id"], m[1])).fetchall()
                out.append({**{k: h[k] for k in ("id", "name", "unit", "daily_target", "input_type", "category")},
                            "start": min(x for x in (first, h["created_at"]) if x),
                            "daily": {r["d"]: r["v"] for r in rows}, "missed": {r["d"]: True for r in rows if r["m"]}})
            return 200, {"habits": out}
        if path == "/api/habits/archived":
            return 200, [dict(r) for r in db.execute("SELECT id, name FROM habits WHERE archived=1 AND profile=?", (profile,))]
        if path == "/api/habits" and method == "POST":
            try:
                cur = db.execute("INSERT INTO habits(name, unit, daily_target, input_type, category, profile, created_at) VALUES (?,?,?,?,?,?,?)",
                                 (b["name"], b["unit"], b["daily_target"], b["input_type"], b["category"], b["profile"], self.today))
            except sqlite3.IntegrityError:
                return 409, {"error": "A habit with that name already exists."}
            return 201, {"id": cur.lastrowid}
        if m := re.fullmatch(r"/api/habits/(\d+)(?:/(\w+))?", path):
            field = {"rename": ("name", "name"), "category": ("category", "category"), "type": ("input_type", "input_type")}.get(m[2] or "")
            if field:
                db.execute(f"UPDATE habits SET {field[0]}=? WHERE id=?", (b[field[1]], m[1]))
            else:
                db.execute("UPDATE habits SET archived=? WHERE id=?", (int(m[2] != "unarchive"), m[1]))
            return 200, {"ok": True}
        if path == "/api/log":
            if not int(b["value"]):
                return 400, {"error": "Value must be nonzero."}
            db.execute("INSERT INTO logs(habit_id, log_date, value) VALUES (?,?,?)", (b["habit_id"], b["date"], int(b["value"])))
            return 200, {}
        if path == "/api/day":
            db.execute("DELETE FROM logs WHERE habit_id=? AND log_date=?", (b["habit_id"], b["date"]))
            if not b.get("clear"):
                db.execute("INSERT INTO logs(habit_id, log_date, value, missed) VALUES (?,?,?,?)",
                           (b["habit_id"], b["date"], 0 if b.get("missed") else b["value"], int(bool(b.get("missed")))))
            return 200, {}
        return 404, {"error": "not found"}
