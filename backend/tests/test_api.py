import os
import tempfile

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(monkeypatch):
    tmp = tempfile.mkdtemp()
    monkeypatch.setenv("CQOS_DB", os.path.join(tmp, "test.sqlite3"))
    from backend.app import main

    with TestClient(main.app) as c:
        yield c


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert "whisper" in body and "available" in body["whisper"]


def test_state_roundtrip(client):
    apps = [{"id": "jellyfin", "name": "Jellyfin", "url": "http://nas.local:8096"}]
    assert client.put("/api/state/apps", json=apps).status_code == 200
    assert client.get("/api/state/apps").json() == apps
    assert client.get("/api/state").json()["apps"] == apps
    # overwrite
    client.put("/api/state/apps", json=[])
    assert client.get("/api/state/apps").json() == []


def test_state_rejects_bad_keys(client):
    # path traversal never reaches the store (normalized away → 404/405)
    assert client.put("/api/state/../etc", json={}).status_code in (400, 404, 405)
    assert client.put("/api/state/bad key", json={}).status_code == 400
    assert client.get("/api/state/missing").status_code == 404


def test_state_rejects_invalid_json(client):
    r = client.put("/api/state/apps", content=b"{not json", headers={"Content-Type": "application/json"})
    assert r.status_code == 400


def test_app_health_only_http(client):
    assert client.get("/api/health/app", params={"url": "file:///etc/passwd"}).status_code == 400
    assert client.get("/api/health/app", params={"url": "obsidian://open"}).status_code == 400
    # an unroutable port should be reported down, not crash
    r = client.get("/api/health/app", params={"url": "http://127.0.0.1:9"})
    assert r.status_code == 200 and r.json()["status"] == "down"


def test_transcribe_requires_audio(client):
    r = client.post("/api/voice/transcribe", files={"audio": ("a.webm", b"", "audio/webm")})
    assert r.status_code == 400


# --- Habit Tracker adapter (read-only) -------------------------------------------

def test_habits_normalize_merges_years_and_limits_window():
    from datetime import date

    from backend.app import habits

    dates = habits.window(4, today=date(2026, 1, 2))
    assert dates == ["2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02"]
    y25 = {"habits": [{"id": 5, "name": "pushup", "unit": "count", "daily_target": 1, "input_type": "number",
                        "color": "#123", "daily": {"2025-06-01": 9, "2025-12-31": 4, "2025-12-30": 0}, "missed": {"2025-12-30": True}}]}
    y26 = {"habits": [{"id": 5, "name": "pushup", "daily": {"2026-01-02": 6}, "missed": {}},
                      {"id": 7, "name": "vitamins", "input_type": "check", "daily": {"2026-01-01": 1}, "missed": {}}]}
    out = habits.normalize([y25, y26], dates)
    assert [h["id"] for h in out] == ["ht-5", "ht-7"]
    assert out[0]["values"] == {"2025-12-31": 4, "2025-12-30": 0, "2026-01-02": 6}  # old day dropped, logged 0 kept
    assert out[0]["missed"] == {"2025-12-30": True}
    assert out[1]["inputType"] == "check"


def test_habits_unconfigured_returns_404(client, monkeypatch):
    monkeypatch.delenv("CQOS_HABITS_URL", raising=False)
    r = client.get("/api/integrations/habits")
    assert r.status_code == 404
    assert r.json()["source"] == "unconfigured"


def test_habits_reads_url_from_launcher_and_only_gets(client, monkeypatch):
    import httpx

    from backend.app import habits

    monkeypatch.delenv("CQOS_HABITS_URL", raising=False)
    client.put("/api/state/apps", json=[{"id": "habits", "url": "http://tracker.test:5055/"}])
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.method, str(request.url)))
        return httpx.Response(200, json={"habits": [{"id": 1, "name": "walk", "daily": {}, "missed": {}}]})

    real = httpx.AsyncClient
    monkeypatch.setattr(habits.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler)))
    r = client.get("/api/integrations/habits?days=3&profile=CQ")
    assert r.status_code == 200
    body = r.json()
    assert body["source"] == "live" and body["habits"][0]["name"] == "walk"
    assert all(m == "GET" for m, _ in seen)
    assert seen[0][1].startswith("http://tracker.test:5055/api/year/") and "profile=CQ" in seen[0][1]
    assert client.get("/api/integrations/habits?profile=../x").status_code == 400


def test_habits_day_payload_validation():
    from datetime import date

    import pytest as _pt

    from backend.app import habits

    today = date.today().isoformat()
    assert habits.day_payload({"habitId": 8, "value": 5}) == {"habit_id": 8, "date": today, "value": 5}
    assert habits.day_payload({"habitId": "8", "date": today, "missed": True}) == {"habit_id": 8, "date": today, "missed": True}
    assert habits.day_payload({"habitId": 8, "clear": True})["clear"] is True
    for bad in [{"habitId": 8}, {"habitId": 8, "value": 1, "missed": True}, {"habitId": "x", "value": 1},
                {"habitId": 8, "value": True}, {"habitId": 8, "value": -1}, {"habitId": 8, "value": 1, "date": "2026/1/1"},
                {"habitId": 8, "value": 1, "date": "1990-01-01"}, {"habitId": 0, "value": 1}]:
        with _pt.raises(ValueError):
            habits.day_payload(bad)


def test_habits_day_forwards_to_tracker(client, monkeypatch):
    import json as _json

    import httpx

    from backend.app import habits

    monkeypatch.delenv("CQOS_HABITS_URL", raising=False)
    client.put("/api/state/apps", json=[{"id": "habits", "url": "http://tracker.test:5055"}])
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.method, str(request.url), _json.loads(request.content)))
        return httpx.Response(200, json={"date": "x", "day_total": 5, "state": "logged"})

    real = httpx.AsyncClient
    monkeypatch.setattr(habits.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler)))
    r = client.post("/api/integrations/habits/day", json={"habitId": 8, "value": 5})
    assert r.status_code == 200 and r.json()["state"] == "logged"
    assert seen[0][0] == "POST" and seen[0][1] == "http://tracker.test:5055/api/day"
    assert seen[0][2]["habit_id"] == 8 and seen[0][2]["value"] == 5
    assert client.post("/api/integrations/habits/day", json={"habitId": 8}).status_code == 400
    assert len(seen) == 1  # invalid requests never reach the tracker


def test_reading_lists_and_serves_only_files_in_its_folder(client, monkeypatch, tmp_path):
    (tmp_path / "Monthly_Motivation.pdf").write_bytes(b"%PDF-1.4 test")
    (tmp_path / "notes.exe").write_bytes(b"x")
    (tmp_path.parent / "secret.pdf").write_bytes(b"%PDF secret")
    monkeypatch.setenv("CQOS_READING", str(tmp_path))
    assert client.get("/api/reading").json() == {"files": ["Monthly_Motivation.pdf"]}
    r = client.get("/api/reading/Monthly_Motivation.pdf")
    assert r.status_code == 200 and r.content.startswith(b"%PDF") and "inline" in r.headers["content-disposition"]
    assert client.get("/api/reading/notes.exe").status_code == 400
    for bad in ("..%2Fsecret.pdf", "%2E%2E%2Fsecret.pdf", "..\secret.pdf"):
        assert b"secret" not in client.get(f"/api/reading/{bad}").content
    assert client.get("/api/reading/missing.pdf").status_code == 404


def test_reading_without_folder_is_empty(client, monkeypatch, tmp_path):
    monkeypatch.setenv("CQOS_READING", str(tmp_path / "nope"))
    assert client.get("/api/reading").json() == {"files": []}
