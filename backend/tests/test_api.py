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


# --- Residency schedule (New Innovations iCal) ---------------------------------

NI_ICS = (
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:NI Schedule\r\n"
    "BEGIN:VEVENT\r\nUID:block@new-innov.com\r\nSUMMARY:Inpatient Medicine\r\n"
    "DTSTART;VALUE=DATE:20261116\r\nDTEND;VALUE=DATE:20261214\r\nEND:VEVENT\r\n"
    "BEGIN:VEVENT\r\nUID:r1@new-innov.com\r\nSUMMARY:Rounds\r\nDTSTART:20261130T130000Z\r\n"
    "DTEND:20261130T220000Z\r\nLOCATION:Tallahassee Memorial\r\n  Hospital\r\nEND:VEVENT\r\n"
    "END:VCALENDAR\r\n"
)


def test_residency_parse_ics_handles_dates_utc_and_folding():
    from backend.app import residency

    ev = residency.parse_ics(NI_ICS)
    assert [e["uid"] for e in ev] == ["block@new-innov.com", "r1@new-innov.com"]
    assert ev[0]["allDay"] is True and ev[0]["start"] == "2026-11-16" and ev[0]["end"] == "2026-12-14"
    assert ev[1]["start"] == "2026-11-30T13:00:00Z" and ev[1]["location"] == "Tallahassee Memorial Hospital"


def test_residency_merge_keeps_history_and_drops_cancellations():
    from datetime import datetime, timezone

    from backend.app import residency

    now = datetime(2026, 12, 7, tzinfo=timezone.utc)
    old = {"uid": "old", "title": "Peds Rounds", "start": "2026-11-20T12:00:00Z", "end": "2026-11-20T17:00:00Z", "source": "New Innovations"}
    gone = {"uid": "gone", "title": "Clinic", "start": "2026-12-20T12:00:00Z", "end": "2026-12-20T17:00:00Z", "source": "New Innovations"}
    other = {"uid": "g1", "title": "OB Inpatient", "start": "2026-09-21T11:00:00Z", "end": "2026-09-21T23:30:00Z", "source": "Google"}
    fetched = residency.parse_ics(NI_ICS)
    out = residency.merge_feed([old, gone, other], fetched, now)
    uids = [e["uid"] for e in out]
    assert "old" in uids  # fell out of the feed's window: kept as history
    assert "gone" not in uids  # still inside the window but no longer published: cancelled
    assert "g1" in uids and uids[0] == "g1"  # other sources untouched, sorted by start
    assert all(e["source"] == "New Innovations" for e in out if e["uid"].endswith("@new-innov.com"))


def test_residency_import_only_fills_before_feed_and_skips_duplicates():
    from backend.app import residency

    archive = [{"uid": "r1", "title": "Rounds", "start": "2026-11-30T13:00:00Z", "end": "2026-11-30T22:00:00Z", "allDay": False, "source": "New Innovations"},
               {"uid": "b", "title": "Inpatient Medicine", "start": "2026-11-16", "end": "2026-12-14", "allDay": True, "source": "New Innovations"}]
    items = [
        {"uid": "g-ob", "title": "OB Inpatient", "start": "2026-09-21T07:00:00-04:00", "end": "2026-09-21T19:30:00-04:00", "ref": "https://www.google.com/calendar/event?eid=x"},
        {"uid": "g-late", "title": "Rounds", "start": "2026-12-01T07:00:00-05:00", "end": "2026-12-01T11:00:00-05:00"},
        {"uid": "g-dup", "title": "Inpatient Medicine", "start": "2026-11-16", "end": "2026-12-14"},
    ]
    out, added = residency.merge_import(archive, items, "Google Calendar")
    assert added == 1
    ob = next(e for e in out if e["uid"] == "g-ob")
    assert ob["source"] == "Google Calendar" and ob["ref"].startswith("https://www.google.com/")


def test_residency_hours_log_supersedes_an_older_copy_only_on_its_days():
    from backend.app import residency

    feed = {"uid": "r1", "title": "Rounds", "start": "2026-11-30T13:00:00Z", "end": "2026-11-30T22:00:00Z", "allDay": False, "source": "New Innovations"}
    planned = {"uid": "g1", "title": "FMC - PM", "start": "2026-10-12T13:30:00-04:00", "end": "2026-10-12T17:30:00-04:00", "allDay": False, "source": "Google copy"}
    outside = {"uid": "g2", "title": "Clinic", "start": "2026-11-20T08:00:00-05:00", "end": "2026-11-20T12:00:00-05:00", "allDay": False, "source": "Google copy"}
    items = [
        {"uid": "h1", "title": "Paid Time Off", "start": "2026-10-12", "end": "2026-10-13", "hours": 24},
        {"uid": "h2", "title": "Rounds", "start": "2026-10-14T07:00:00-04:00", "end": "2026-10-14T11:00:00-04:00", "hours": 4.0},
        {"uid": "h3", "title": "Rounds", "start": "2026-11-30T08:00:00-05:00", "end": "2026-11-30T17:00:00-05:00", "hours": 9},
    ]
    out, added = residency.merge_import([feed, planned, outside], items, "NI hours", supersedes=["Google copy", "New Innovations"])
    uids = {e["uid"] for e in out}
    assert added == 2 and "h3" not in uids  # feed-covered dates stay with the feed
    assert "g1" not in uids and "g2" in uids and "r1" in uids  # only the log's own days are replaced; the feed never is
    assert next(e for e in out if e["uid"] == "h1")["hours"] == 24.0


def test_residency_endpoints_never_return_the_feed_address(client, monkeypatch):
    import httpx

    from backend.app import residency

    monkeypatch.delenv("CQOS_RESIDENCY_ICAL", raising=False)
    assert client.get("/api/calendar/residency").json()["configured"] is False
    assert client.put("/api/calendar/residency/feed", json={"url": "https://evil.example/x.ics"}).status_code == 400

    real = httpx.AsyncClient
    monkeypatch.setattr(residency.httpx, "AsyncClient",
                        lambda **kw: real(transport=httpx.MockTransport(lambda req: httpx.Response(200, text=NI_ICS))))
    secret = "https://www.new-innov.com/ical/school/secret-token-123.ics"
    r = client.put("/api/calendar/residency/feed", json={"url": secret})
    assert r.status_code == 200
    body = r.json()
    assert body["configured"] is True and body["sources"] == {"New Innovations": 2}
    assert "secret-token-123" not in r.text and "secret-token-123" not in client.get("/api/calendar/residency").text
    assert client.post("/api/calendar/residency/import", json={"source": "New Innovations", "events": []}).status_code == 400
    imp = client.post("/api/calendar/residency/import", json={"source": "Google Calendar", "events": [
        {"uid": "g1", "title": "OB Inpatient", "start": "2026-09-21T07:00:00-04:00", "end": "2026-09-21T19:30:00-04:00"}]})
    assert imp.json()["added"] == 1 and imp.json()["sources"]["Google Calendar"] == 1


def test_state_put_with_if_rev_refuses_a_stale_save(client):
    first = client.put("/api/state/projects?if_rev=", json=[{"id": "a"}])
    assert first.status_code == 200
    rev = first.json()["rev"]
    assert client.put("/api/state/projects", json=[{"id": "b"}]).status_code == 200  # another device
    assert client.put("/api/state/projects", params={"if_rev": rev}, json=[]).status_code == 409
    assert client.get("/api/state/projects").json() == [{"id": "b"}]
