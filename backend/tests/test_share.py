import json
import re
from datetime import date, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from backend.app import residency, share, storage
from backend.app.main import app

ZONE = timezone(timedelta(hours=-5))


def ev(title, start, end, **x):
    return {"uid": title + start, "title": title, "start": start, "end": end, "allDay": len(start) == 10, **x}


def local(day, a, b, title="Rounds", days=0):
    d2 = (date.fromisoformat(day) + timedelta(days=days)).isoformat()
    return ev(title, f"{day}T{a}:00-05:00", f"{d2}T{b}:00-05:00", location="Some Hospital")


def kinds(events, today="2026-12-14", **x):
    return {d["day"][5:]: (d["kind"], d["text"]) for d in share.days(events, date.fromisoformat(today), ZONE, **x)}


def test_off_work_and_half_days():
    k = kinds([
        ev("Inpatient Medicine", "2026-12-14", "2027-01-11"),
        ev("Paid Time Off", "2026-12-14T05:00:00Z", "2026-12-15T05:00:00Z"),
        ev("Off", "2026-12-15T14:00:00Z", "2026-12-15T14:00:00Z"),
        local("2026-12-16", "07:00", "11:00"), local("2026-12-16", "14:00", "17:00", "FMC - PM"),
        local("2026-12-17", "07:00", "11:00"), local("2026-12-17", "12:00", "17:00", "Holiday PM"),
        ev("Off", "2026-12-18T14:00:00Z", "2026-12-18T14:00:00Z"), local("2026-12-18", "07:00", "11:00"),
        local("2026-12-21", "07:00", "11:00"),
    ])
    assert k["12-14"] == ("off", "") and k["12-15"] == ("off", "")
    assert k["12-16"] == ("work", "7 AM – 5 PM")
    assert k["12-17"] == ("work", "7 AM – 11 AM")
    assert k["12-18"][0] == "work"  # a shift beats a leftover "off"
    assert k["12-19"][0] == k["12-20"][0] == "off"  # weekend of a posted week


def test_empty_weekdays_and_empty_weeks_are_not_days_off():
    k = kinds([local("2026-12-14", "08:00", "17:00"), local("2026-12-28", "08:00", "17:00")])
    assert k["12-15"][0] == "unknown"
    assert k["12-19"][0] == "off"
    assert {k[f"12-{d}"][0] for d in range(21, 28)} == {"unknown"}
    assert list(k)[-1] == "12-28"  # nothing is claimed past the last posted day


def test_nights_and_the_morning_after():
    k = kinds([
        local("2026-12-14", "08:00", "10:00", "Clinic"), local("2026-12-14", "20:00", "08:00", "Night Call", 1),
        local("2026-12-15", "20:00", "08:00", "Night Call", 1),
        local("2026-12-16", "09:00", "17:00", "Post Call"), local("2026-12-16", "12:30", "13:30", "Meeting"),
        local("2026-12-18", "07:30", "07:30", "L&D 24hr", 1),
    ])
    assert k["12-14"] == ("night", "8 AM – 10 AM, then night shift 8 PM – 8 AM")
    assert k["12-15"] == ("night", "Night shift 8 PM – 8 AM")
    assert k["12-16"] == ("after", "Done at 8 AM after a night shift")
    assert k["12-18"] == ("night", "24-hour shift from 7:30 AM")


def test_morning_after_a_24_hour_shift():
    k = kinds([local("2026-12-18", "07:30", "07:30", "L&D 24hr", 1), local("2026-12-21", "08:00", "17:00")])
    assert k["12-19"] == ("after", "Done at 7:30 AM after a 24-hour shift")


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("CQOS_DB", str(tmp_path / "t.sqlite3"))
    monkeypatch.delenv("CQOS_RESIDENCY_ICAL", raising=False)
    storage.init()
    soon = date.today() + timedelta(days=1)
    storage.put(residency.DOC, {"feedUrl": "https://www.new-innov.com/ical/secret.ics", "lastSync": "2099-01-01T00:00:00+00:00", "events": [
        local(soon.isoformat(), "07:00", "16:00", "MED Admitter"), ev("Night Float", soon.isoformat(), (soon + timedelta(days=7)).isoformat())]})
    return TestClient(app)


class FakeGitHub:
    def __init__(self, repos=()):
        self.repos, self.files, self.site, self.calls = {r: "" for r in repos}, {}, False, []

    def __call__(self, method, path, body=None, missing_ok=False):
        self.calls.append((method, path))
        if path == "user":
            return {"login": "me"}
        if path == "user/repos":
            assert body["private"] is True
            self.repos[body["name"]] = body["description"]
            return {}
        if path.endswith("/pages"):
            if method == "GET":
                return {"html_url": "https://me.github.io/days-off/"} if self.site else None
            self.site = method == "POST"
            return {"html_url": "https://me.github.io/days-off/"}
        if path.endswith("/contents/index.html"):
            if method == "PUT":
                assert (body.get("sha") is not None) == ("i" in self.files)
                self.files["i"] = body["content"]
                return {}
            return {"sha": "1"} if "i" in self.files else None
        name = path.split("/")[-1]
        return {"description": self.repos[name]} if name in self.repos else None


def test_page_says_nothing_about_where_or_what(client, monkeypatch):
    real = share.days
    monkeypatch.setattr(share, "days", lambda *a, **k: real(*a, **{**k, "zone": ZONE}))  # CI runs in UTC
    storage.put(share.DOC, {"name": "<b>CQ</b>"})
    page = client.get("/api/share/schedule/page").text
    for secret in ("Some Hospital", "MED Admitter", "Night Float", "new-innov", "<b>CQ"):
        assert secret not in page
    data = json.loads(re.search(r'application/json">(.*?)</script>', page, re.S).group(1))
    assert data["days"][-1][1:] == ["work", "7 AM – 4 PM"]


def test_turn_on_update_and_off(client, monkeypatch):
    gh = FakeGitHub()
    monkeypatch.setattr(share, "_gh", gh)
    assert share.publish_if_changed() is False and gh.calls == []  # nothing leaves before it is turned on
    s = client.put("/api/share/schedule", json={"on": True}).json()
    assert s["on"] and s["url"] == "https://me.github.io/days-off/" and gh.site
    assert share.publish_if_changed() is False  # unchanged: no second upload
    first = gh.files["i"]
    client.put("/api/share/schedule", json={"hours": False})
    assert gh.files["i"] != first
    assert client.put("/api/share/schedule", json={"on": False}).json()["on"] is False
    assert not gh.site
    n = len(gh.calls)
    assert share.publish_if_changed() is False and len(gh.calls) == n


def test_never_overwrites_another_repository(client, monkeypatch):
    gh = FakeGitHub(repos=["days-off"])
    monkeypatch.setattr(share, "_gh", gh)
    r = client.put("/api/share/schedule", json={"on": True})
    assert r.status_code == 502 and "didn’t make" in r.json()["detail"]
    assert gh.files == {} and not gh.site


def test_only_this_computer_can_publish(client):
    r = client.put("/api/share/schedule", json={"on": True}, headers={"host": "desktop.example.ts.net:8443"})
    assert r.status_code == 403
    assert client.get("/api/state/scheduleShare").status_code in (403, 404)
