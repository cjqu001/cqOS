from datetime import date

import pytest

from mcp_server.modules.repeat import next_occurrence

from .conftest import TODAY, day


def stored(world, key="tasks"):
    return {t["id"]: t for t in world.cqos.get(f"/api/state/{key}").json()}


def test_tool_list_matches_the_handoff(world):
    tools = {t["name"]: t for t in world.rpc("tools/list").json()["result"]["tools"]}
    assert set(tools) == {
        "list_tasks", "get_task", "search_tasks", "create_task", "update_task", "complete_task", "reopen_task", "delete_task",
        "list_projects", "get_project", "create_project", "update_project", "archive_project",
        "list_habits", "get_habit", "log_habit", "undo_habit_log", "get_today_habits", "get_remaining_habits", "get_habit_history",
        "get_habit_streak", "get_habit_statistics", "get_weekly_habits", "get_monthly_habits", "create_habit", "update_habit", "archive_habit",
        "get_daily_briefing", "get_daily_progress", "get_weekly_review", "get_outstanding_items", "get_dashboard_summary"}
    for t in tools.values():
        assert "ctx" not in t["inputSchema"]["properties"] and t["description"]
        assert t["_meta"]["securitySchemes"][0]["scopes"]
    assert tools["list_tasks"]["annotations"]["readOnlyHint"] and not tools["log_habit"]["annotations"]["readOnlyHint"]
    assert tools["archive_habit"]["annotations"]["destructiveHint"]


def test_create_update_complete_reopen(world):
    world.cqos.put("/api/state/projects", json=[{"id": "p1", "name": "IQMD", "status": "active", "activity": []}])
    out = world.call("create_task", title="Redesign the IQMD protocols", project="iqmd", due="tomorrow", priority=1)
    t = out["task"]
    assert out["status"] == "created" and t["due"] == day(1) and t["project"] == "IQMD"
    assert stored(world)[t["id"]]["source"] == "user"
    assert world.call("create_task", title="redesign the iqmd protocols", project="p1")["status"] == "already_exists"
    up = world.call("update_task", task="redesign", notes="Start with intake", clear=["due"])
    assert "due" not in up["task"] and up["before"]["due"] == day(1) and up["task"]["priority"] == 1
    assert world.call("complete_task", task=t["id"])["status"] == "completed"
    assert world.call("complete_task", task=t["id"])["status"] == "already_done"
    assert world.call("list_tasks", show="completed")["total"] == 1
    assert world.call("reopen_task", task=t["id"])["status"] == "reopened"
    assert "completedAt" not in stored(world)[t["id"]]


def test_other_tasks_and_unknown_fields_survive(world):
    world.task("a", "Keep me", energy="low", futureField={"x": 1})
    world.call("create_task", title="New one")
    world.call("update_task", task="a", priority=2)
    a = stored(world)["a"]
    assert a["futureField"] == {"x": 1} and a["energy"] == "low" and a["priority"] == 2
    assert len(stored(world)) == 2


def test_edit_wins_even_when_this_clock_is_behind(world):
    world.task("a", "Task")
    late = "2026-12-23T01:59:59.999Z"
    world.cqos.post("/api/tasks/sync", json={"changes": [{**stored(world)["a"], "updatedAt": late}]})
    world.now = world.now.replace(hour=1, minute=0)
    world.call("update_task", task="a", title="Renamed")
    assert stored(world)["a"]["title"] == "Renamed"


def test_ambiguous_names_are_never_guessed(world):
    world.task("a", "Call the lab")
    world.task("b", "Call the bank")
    msg = world.fails("complete_task", task="call the")
    assert "Call the lab" in msg and "Call the bank" in msg
    assert all(t["status"] == "next" for t in stored(world).values())


def test_delete_needs_a_matching_code_and_is_recoverable(world):
    world.task("a", "Old idea")
    world.task("b", "Other")
    ask = world.call("delete_task", task="a")
    assert ask["status"] == "confirmation_required" and stored(world)["a"]["status"] == "next"
    assert world.call("delete_task", task="b", confirmation_code=ask["confirmation_code"])["status"] == "confirmation_required"
    assert world.call("delete_task", task="a", confirmation_code="deadbeef")["status"] == "confirmation_required"
    assert world.call("delete_task", task="a", confirmation_code=ask["confirmation_code"])["status"] == "deleted"
    assert stored(world)["a"]["status"] == "trash"
    assert world.call("reopen_task", task="a")["status"] == "reopened"


def test_repeating_task_rolls_over_once(world):
    world.task("r", "Water plants", repeat="FREQ=WEEKLY;BYDAY=TU", doOn=TODAY, due=day(1))
    assert world.call("complete_task", task="r")["next_occurrence"] == day(7)
    nxt = stored(world)[f"r~{day(7)}"]
    assert nxt["due"] == day(8) and nxt["status"] == "next" and "completedAt" not in nxt


@pytest.mark.parametrize("rule,start,after,want", [
    ("FREQ=DAILY;INTERVAL=3", "2026-12-01", "2026-12-22", "2026-12-25"),
    ("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH", "2026-12-07", "2026-12-10", "2026-12-21"),
    ("FREQ=WEEKLY;BYDAY=SU", "2026-12-20", "2026-12-20", "2026-12-27"),
    ("FREQ=MONTHLY", "2026-10-31", "2026-10-31", "2026-12-31"),
    ("FREQ=YEARLY", "2024-02-29", "2024-02-29", "2028-02-29"),
])
def test_next_occurrence(rule, start, after, want):
    assert next_occurrence(rule, date.fromisoformat(start), date.fromisoformat(after)) == date.fromisoformat(want)


def test_projects(world):
    p = world.call("create_project", name="Garden", outcome="Beds planted")["project"]
    assert world.call("create_project", name="garden")["status"] == "already_exists"
    up = world.call("update_project", project="garden", priority=1, deadline="2027-03-01")
    assert up["before"]["priority"] == 2 and up["after"]["deadline"] == "2027-03-01"
    code = world.call("archive_project", project="garden")["confirmation_code"]
    assert world.call("archive_project", project="garden", confirmation_code=code)["status"] == "archived"
    assert world.call("list_projects")["projects"] == []
    world.call("update_project", project="garden", status="active")
    saved = stored(world, "projects")[p["id"]]
    assert saved["status"] == "active" and "statusBeforeArchive" not in saved and saved["outcome"] == "Beds planted"


def test_project_edit_does_not_overwrite_another_device(world):
    api, raced = world.ctx.clients["cqos"], []

    def change(projects):
        if not raced:  # another device saves between our read and our write
            raced.append(1)
            world.cqos.put("/api/state/projects", json=[{"id": "x", "name": "Theirs", "status": "active"}])
        return [*projects, {"id": "y", "name": "Ours", "status": "active"}], {}
    api.edit_projects(change)
    assert set(stored(world, "projects")) == {"x", "y"}


def test_projects_are_not_saved_to_a_backend_without_the_revision_check(world, monkeypatch):
    world.call("create_project", name="Garden")
    monkeypatch.setattr(world.ctx.clients["cqos"], "saves_safely", lambda: False)
    assert "Restart" in world.fails("update_project", project="Garden", priority=1)
    assert "priority" not in str(world.ctx.clients["cqos"].projects()[-1].get("activity"))


def test_bad_input_is_refused(world):
    assert "YYYY-MM-DD" in world.fails("create_task", title="x", due="next friday")
    world.fails("create_task", title="x", priority=9)
    world.fails("create_task", title="   ")
    assert world.cqos.post("/api/tasks/sync", json={}).json()["tasks"] is None
