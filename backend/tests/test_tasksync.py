"""Two devices editing one task list."""

import os
import tempfile

import pytest
from fastapi.testclient import TestClient

from backend.app import tasksync

T1, T2, T3 = "2026-12-01T10:00:00.000Z", "2026-12-01T11:00:00.000Z", "2026-12-01T12:00:00.000Z"
NOW = "2026-12-02T00:00:00.000Z"


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("CQOS_DB", os.path.join(tempfile.mkdtemp(), "test.sqlite3"))
    from backend.app import main

    with TestClient(main.app) as c:
        yield c


def task(tid, **kw):
    return {"id": tid, "title": tid, "status": "next", **kw}


def sync(client, changes=(), deleted=(), rev=None, key="tasks"):
    r = client.post("/api/tasks/sync", json={"key": key, "changes": list(changes), "deleted": list(deleted), "rev": rev})
    assert r.status_code == 200, r.text
    return r.json()


def test_edits_to_different_tasks_both_survive(client):
    sync(client, [task("a", updatedAt=T1, rank=0), task("b", updatedAt=T1, rank=1)])
    sync(client, [task("a", status="done", updatedAt=T2, rank=0)])  # phone
    out = sync(client, [task("b", notes="call first", updatedAt=T2, rank=1)])  # desktop, never saw the tick
    assert [(t["id"], t["status"], t.get("notes")) for t in out["tasks"]] == [("a", "done", None), ("b", "next", "call first")]


def test_newer_edit_wins_whatever_order_it_arrives(client):
    sync(client, [task("a", updatedAt=T3, rank=0, notes="newer")])
    out = sync(client, [task("a", updatedAt=T2, rank=0, notes="older, sent late")])
    assert out["tasks"][0]["notes"] == "newer"


def test_reordering_does_not_undo_a_tick():
    stored = [task("a", status="done", updatedAt=T2, rank=0), task("b", rank=1)]
    moved = task("a", updatedAt=T1, rank=5, rankedAt=T3)  # this device hadn't seen the tick
    out, _ = tasksync.merge(stored, {}, [moved], [], NOW)
    assert [t["id"] for t in out] == ["b", "a"] and out[1]["status"] == "done"


def test_deleted_stays_deleted_unless_edited_later():
    out, gone = tasksync.merge([task("a", updatedAt=T1, rank=0)], {}, [], [{"id": "a", "at": T2}], NOW)
    assert out == [] and gone == {"a": T2}
    assert tasksync.merge([], gone, [task("a", updatedAt=T1)], [], NOW)[0] == []
    assert [t["id"] for t in tasksync.merge([], gone, [task("a", updatedAt=T3)], [], NOW)[0]] == ["a"]
    kept, _ = tasksync.merge([task("a", updatedAt=T3, rank=0)], {}, [], [{"id": "a", "at": T2}], NOW)
    assert [t["id"] for t in kept] == ["a"]


def test_fast_clock_is_clamped():
    out, _ = tasksync.merge([], {}, [task("a", updatedAt="2031-01-01T00:00:00.000Z")], [], NOW)
    assert out[0]["updatedAt"] == NOW


def test_unranked_list_keeps_its_order():
    ranks = lambda ts: [t["rank"] for t in tasksync.fill_ranks(ts)]  # noqa: E731
    assert ranks([task("a"), task("b")]) == [0, 1]
    assert ranks([task("n"), task("a", rank=0), task("m"), task("b", rank=1), task("z")]) == [-1, 0, 0.5, 1, 2]


def test_old_tab_saving_the_whole_list_loses_nothing(client):
    sync(client, [task("a", updatedAt=T1, rank=0), task("b", updatedAt=T1, rank=1)])
    stale = client.get("/api/state/tasks").json()
    sync(client, [task("a", status="done", updatedAt=T2, rank=0), task("new", updatedAt=T2, rank=-1)])
    stale[1]["title"] = "b edited in the old tab"
    assert client.put("/api/state/tasks", json=stale).status_code == 200
    out = {t["id"]: t for t in client.get("/api/state/tasks").json()}
    assert out["a"]["status"] == "done" and "new" in out and out["b"]["title"] == "b edited in the old tab"


def test_first_sync_unchanged_and_profiles(client):
    assert sync(client) == {"rev": None, "tasks": None}
    rev = sync(client, [task("a", updatedAt=T1)])["rev"]
    assert sync(client, rev=rev) == {"rev": rev, "unchanged": True}
    assert client.get("/api/revs").json()["tasks"] == rev
    assert sync(client, key="TQ__tasks") == {"rev": None, "tasks": None}


def test_rejects_bad_requests(client):
    for body in ({"key": "settings"}, {"key": "mail"}, {"changes": [{"title": "no id"}]}, {"changes": "x"}):
        assert client.post("/api/tasks/sync", json=body).status_code in (400, 404)
    assert client.put("/api/state/tasks", json={"not": "a list"}).status_code == 400


def test_other_documents_report_their_revision(client):
    rev = client.put("/api/state/notes", json=[]).json()["rev"]
    assert client.get("/api/revs").json()["notes"] == rev
