import pytest

from mcp_server.core import Module, install

from .conftest import TODAY, day


@pytest.fixture()
def busy(world):
    world.task("due", "Send report", due=TODAY)
    world.task("late", "Pay invoice", due=day(-3))
    world.task("high", "Plan talk", priority=1)
    world.task("plan", "Read paper", doOn=TODAY)
    world.task("some", "Learn piano", status="someday", priority=1)
    world.task("done", "Email Ben", status="done", completedAt="2026-12-23T01:00:00.000Z")  # 8 PM today in New York
    world.task("old", "Old one", status="done", completedAt="2026-12-19T15:00:00.000Z")
    world.habit(1, "Reading", "check", "days")
    world.habit(2, "Exercise", unit="minutes", target=30)
    for n in (-2, -1, 0):
        world.entry(1, n, 1)
    world.entry(2, 0, 10)
    return world


def test_daily_briefing_has_every_part(busy):
    b = busy.call("get_daily_briefing")
    titles = lambda k: [t["title"] for t in b["tasks"][k]["items"]]  # noqa: E731
    assert b["date"] == TODAY and b["weekday"] == "Tuesday" and b["time"] == "21:00"
    assert titles("due") == ["Send report"] and titles("overdue") == ["Pay invoice"]
    assert titles("high_priority") == ["Plan talk"] and titles("planned") == ["Read paper"] and titles("completed") == ["Email Ben"]
    assert b["tasks"]["overdue"]["items"][0]["overdue_days"] == 3
    assert [h["name"] for h in b["habits"]["completed"]] == ["Reading"]
    assert [h["name"] for h in b["habits"]["remaining"]] == ["Exercise"]
    assert b["habits"]["streaks"][0]["current"] == 3
    # tasks: 1 done of 4 (done + due + overdue + planned); habits: 1 of 2
    assert (b["progress"]["done"], b["progress"]["total"], b["progress"]["percent"]) == (2, 6, 33)


def test_other_dashboard_tools(busy):
    assert busy.call("get_daily_progress")["by_module"] == {"tasks": {"done": 1, "total": 4}, "habits": {"done": 1, "total": 2}}
    left = busy.call("get_outstanding_items")
    assert left["tasks"]["due"]["count"] == 1 and "completed" not in left["habits"]
    review = busy.call("get_weekly_review")
    assert review["tasks"]["completed"]["count"] == 2 and review["from"] == day(-6)
    assert next(h for h in review["habits"]["habits"] if h["name"] == "Exercise")["total"] == 10
    s = busy.call("get_dashboard_summary")
    assert s["counts"]["tasks"]["overdue"] == 1 and s["counts"]["habits"]["remaining"] == 1


def test_empty_day(world):
    p = world.call("get_daily_progress")
    assert p["total"] == 0 and p["percent"] is None


def test_a_new_module_appears_in_the_briefing_by_itself(world):
    from mcp.server.fastmcp import FastMCP
    notes = Module("notes", "Notes", "notes", daily=lambda ctx, a, b: {"done": 1, "total": 1, "written": ["Idea"]})

    @notes.tool()
    def list_notes(ctx) -> dict:
        """List notes."""
        return {}
    install(FastMCP("x"), world.ctx, [notes])
    world.ctx.store.run("UPDATE grants SET data=json_set(data, '$.scopes', json('[\"notes.read\",\"dashboard.read\"]')) WHERE kind='access'")
    b = world.call("get_daily_briefing")
    assert b["notes"]["written"] == ["Idea"] and "tasks" not in b
