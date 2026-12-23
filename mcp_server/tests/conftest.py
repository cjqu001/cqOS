"""Everything runs on temporary databases. The real CQ OS backend app is used in-process; no network."""

import base64
import hashlib
import importlib.util
import os
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from mcp_server.config import Config
from mcp_server.server import build_app, build_context

from .fake_tracker import FakeTracker

PASSWORD = "correct horse battery"
REDIRECT = "https://chatgpt.com/connector/oauth/test123"
# 9 PM in New York is already tomorrow in UTC: catches any use of the wrong clock.
NOW = datetime(2026, 12, 23, 2, 0, tzinfo=timezone.utc)
TODAY = "2026-12-22"


def day(n: int) -> str:
    return (datetime.fromisoformat(TODAY) + timedelta(days=n)).date().isoformat()


def real_tracker(src, tmp, monkeypatch):
    monkeypatch.setenv("HABITS_DB", str(tmp / "habits.db"))
    monkeypatch.syspath_prepend(src)
    spec = importlib.util.spec_from_file_location("tracker_app", os.path.join(src, "app.py"))
    mod = importlib.util.module_from_spec(spec)
    sys.modules["tracker_app"] = mod
    spec.loader.exec_module(mod)
    mod.init_db()
    return httpx.WSGITransport(app=mod.app), sqlite3.connect(tmp / "habits.db", isolation_level=None)


class World:
    """A running server plus the two apps behind it, and a signed-in ChatGPT."""

    def __init__(self, tmp, monkeypatch, **config):
        monkeypatch.setenv("CQOS_DB", str(tmp / "cqos.sqlite3"))
        monkeypatch.delenv("CQOS_HABITS_URL", raising=False)
        from backend.app import main
        self.cqos = TestClient(main.app)
        self.cqos.__enter__()
        src = os.environ.get("CQOS_TRACKER_SRC")
        if src:
            transport, self.hdb = real_tracker(src, tmp, monkeypatch)
            self.hdb.execute("DELETE FROM habits")
        else:
            transport = FakeTracker(tmp / "habits.db", TODAY)
            self.hdb = transport.db
        self.now = NOW
        self.ctx = build_context(
            Config(public_url="https://cqos.example", data_dir=tmp / "mcp", **config),
            cqos=self.cqos, tracker=httpx.Client(transport=transport, base_url="http://tracker.test"), clock=lambda: self.now)
        self.ctx.store.set_password(PASSWORD)
        self.http = TestClient(build_app(self.ctx), base_url="https://cqos.example", follow_redirects=False)
        self.http.__enter__()
        self.token = None

    def close(self):
        self.http.__exit__(None, None, None)
        self.cqos.__exit__(None, None, None)
        self.ctx.store.close()
        self.hdb.close()

    # --- sign-in, step by step like ChatGPT ---
    def register(self, redirect=REDIRECT):
        return self.http.post("/register", json={"client_name": "ChatGPT", "redirect_uris": [redirect],
                              "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"]})

    def ticket(self, client, verifier="v" * 50, **extra):
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        r = self.http.get("/authorize", params={"response_type": "code", "client_id": client["client_id"], "redirect_uri": REDIRECT,
                          "code_challenge": challenge, "code_challenge_method": "S256", "state": "s1",
                          "resource": "https://cqos.example/mcp", **extra})
        return parse_qs(urlparse(r.headers["location"]).query).get("ticket", [r.headers["location"]])[0]

    def approve(self, ticket, scopes, password=PASSWORD):
        return self.http.post("/login", data={"ticket": ticket, "password": password, "action": "allow", **{f"scope:{s}": "1" for s in scopes}})

    def exchange(self, client, code, verifier="v" * 50):
        return self.http.post("/token", data={"grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT,
                              "client_id": client["client_id"], "client_secret": client["client_secret"], "code_verifier": verifier})

    def sign_in(self, scopes=("tasks.read", "tasks.write", "habits.read", "habits.write", "dashboard.read")):
        client = self.register().json()
        r = self.approve(self.ticket(client), scopes)
        code = parse_qs(urlparse(r.headers["location"]).query)["code"][0]
        tokens = self.exchange(client, code).json()
        self.token = tokens["access_token"]
        return client, tokens

    # --- tools ---
    def rpc(self, method, params=None, token=None):
        headers = {"Accept": "application/json, text/event-stream"}
        if token or self.token:
            headers["Authorization"] = f"Bearer {token or self.token}"
        return self.http.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}})

    def call(self, tool, **args):
        r = self.rpc("tools/call", {"name": tool, "arguments": args})
        assert r.status_code == 200, r.text
        result = r.json()["result"]
        assert not result.get("isError"), result["content"][0]["text"]
        return result["structuredContent"]

    def fails(self, tool, **args):
        result = self.rpc("tools/call", {"name": tool, "arguments": args}).json()["result"]
        assert result.get("isError"), result
        return result["content"][0]["text"]

    # --- data ---
    def habit(self, id, name, type="number", unit="count", target=1, profile="CQ", created=None):
        self.hdb.execute("INSERT INTO habits(id, name, unit, daily_target, input_type, profile, created_at%s) VALUES (?,?,?,?,?,?,?%s)"
                         % ((", color, sort_order", ",'#000',1") if os.environ.get("CQOS_TRACKER_SRC") else ("", "")),
                         (id, name, unit, target, type, profile, created or day(-9)))

    def entry(self, id, n, value, missed=0):
        self.hdb.execute("INSERT INTO logs(habit_id, log_date, value, missed) VALUES (?,?,?,?)", (id, day(n), value, missed))

    def rows(self, id, n=0):
        return [tuple(r) for r in self.hdb.execute("SELECT value, missed FROM logs WHERE habit_id=? AND log_date=? ORDER BY id", (id, day(n)))]

    def task(self, id, title, **f):
        t = {"id": id, "title": title, "status": "next", "createdAt": "2026-12-01T10:00:00.000Z", "source": "user", **f}
        assert self.cqos.post("/api/tasks/sync", json={"changes": [{**t, "updatedAt": "2026-12-01T10:00:00.000Z"}]}).status_code == 200


@pytest.fixture()
def make(tmp_path, monkeypatch):
    made = []

    def factory(**config):
        made.append(World(tmp_path, monkeypatch, **config))
        return made[-1]
    yield factory
    for w in made:
        w.close()


@pytest.fixture()
def world(make):
    w = make()
    w.sign_in()
    return w
