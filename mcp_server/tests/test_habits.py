from datetime import timedelta

import httpx

from .conftest import TODAY, day


def test_number_habit_adds_and_ignores_a_retry(world):
    world.habit(1, "Exercise", unit="minutes", target=45)
    out = world.call("log_habit", habit="exercise", amount=30, unit="min")
    assert out["status"] == "logged" and out["habit"]["status"] == "partial" and out["date"] == TODAY
    assert world.call("log_habit", habit="exercise", amount=30)["status"] == "duplicate_not_logged"
    assert world.rows(1) == [(30, 0)]
    out = world.call("log_habit", habit="exercise", amount=30, allow_repeat=True)
    assert out["habit"]["logged"] == 60 and out["habit"]["status"] == "done"
    world.now += timedelta(minutes=11)
    assert world.call("log_habit", habit="exercise", amount=30)["habit"]["logged"] == 90


def test_wrong_unit_is_refused(world):
    world.habit(1, "Pushups", unit="reps")
    assert "reps" in world.fails("log_habit", habit="pushups", amount=30, unit="minutes")
    assert world.rows(1) == []


def test_checkbox_is_done_once(world):
    world.habit(1, "Reading", "check", "days")
    assert world.call("log_habit", habit="my reading habit")["status"] == "logged"
    assert world.call("log_habit", habit="Reading")["status"] == "already_done"
    assert world.rows(1) == [(1, 0)]


def test_complete_without_amount_fills_up_to_the_target(world):
    world.habit(1, "Water", unit="cups", target=8)
    world.entry(1, 0, 3)
    assert world.call("log_habit", habit="water")["habit"]["logged"] == 8
    assert world.rows(1) == [(3, 0), (5, 0)]  # the earlier entry is untouched


def test_measurement_and_decimals(world):
    world.habit(1, "Weight", "measure", "lbs")
    world.habit(2, "Miles", unit="miles", target=3)
    assert "reading" in world.fails("log_habit", habit="weight")
    assert world.call("log_habit", habit="weight", amount=165.5)["habit"]["logged"] == 165.5
    assert "replace" in world.fails("log_habit", habit="weight", amount=170)
    assert world.call("log_habit", habit="weight", amount=166, mode="replace")["previous_total"] == 165.5
    world.call("log_habit", habit="miles", amount=1.5)
    assert world.call("log_habit", habit="miles", amount=2)["habit"]["logged"] == 3.5


def test_undo_restores_what_was_there(world):
    world.habit(1, "Pushups", unit="reps", target=50)
    world.entry(1, 0, 20)
    world.entry(1, 0, 15)
    world.call("log_habit", habit="pushups", amount=500)
    assert world.call("undo_habit_log", habit="pushups")["habit"]["logged"] == 35
    assert world.rows(1)[:2] == [(20, 0), (15, 0)]
    world.call("log_habit", habit="pushups", amount=40, mode="replace")
    assert world.call("undo_habit_log", habit="pushups")["habit"]["logged"] == 35


def test_undo_first_entry_leaves_the_day_blank(world):
    world.habit(1, "Reading", "check", "days")
    world.call("log_habit", habit="reading")
    assert world.call("undo_habit_log", habit="reading")["status"] == "undone"
    assert world.rows(1) == []
    assert world.call("undo_habit_log", habit="reading")["status"] == "nothing_logged"
    assert world.call("log_habit", habit="reading")["status"] == "logged"


def test_undo_of_an_outside_entry_asks_and_can_be_put_back(world):
    world.habit(1, "Reading", "check", "days")
    world.entry(1, -1, 1)
    ask = world.call("undo_habit_log", habit="reading", day="yesterday")
    assert ask["status"] == "confirmation_required" and world.rows(1, -1) == [(1, 0)]
    out = world.call("undo_habit_log", habit="reading", day="yesterday", confirmation_code=ask["confirmation_code"])
    assert out["status"] == "cleared" and world.rows(1, -1) == []
    world.call("undo_habit_log", habit="reading", day="yesterday")
    assert world.rows(1, -1) == [(1, 0)]


def test_missed_then_done(world):
    world.habit(1, "Pushups", unit="reps", target=10)
    assert world.call("log_habit", habit="pushups", mode="missed")["habit"]["status"] == "missed"
    out = world.call("log_habit", habit="pushups", amount=10)
    assert out["habit"]["status"] == "done" and world.rows(1) == [(10, 0)]


def test_future_and_ancient_days_are_refused(world):
    world.habit(1, "Reading", "check", "days")
    assert "future" in world.fails("log_habit", habit="reading", day=day(1))
    assert "too long ago" in world.fails("log_habit", habit="reading", day="2020-01-01")


def test_streaks_across_new_year(world):
    world.habit(1, "Reading", "check", "days", created="2025-12-20")
    for d in ("2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02", "2026-01-03"):
        world.hdb.execute("INSERT INTO logs(habit_id, log_date, value, missed) VALUES (1,?,1,0)", (d,))
    for n in (-3, -2, -1):
        world.entry(1, n, 1)
    s = world.call("get_habit_streak", habit="reading")
    assert (s["current"], s["longest"], s["today_logged"]) == (3, 5, False)  # today is still open
    world.call("log_habit", habit="reading")
    assert world.call("get_habit_streak")["streaks"][0]["current"] == 4
    world.call("undo_habit_log", habit="reading")
    world.call("log_habit", habit="reading", mode="missed")
    assert world.call("get_habit_streak", habit="reading")["current"] == 0


def test_statistics_history_week_and_month(world):
    world.habit(1, "Reading", "check", "days")  # began 9 days ago
    for n in (-9, -8, -3, -1):
        world.entry(1, n, 1)
    s = world.call("get_habit_statistics", habit="reading", days=30)["habits"][0]
    assert (s["days_counted"], s["days_done"], s["completion_rate_percent"]) == (9, 4, 44)  # open today not counted
    h = world.call("get_habit_history", habit="reading")
    assert [e["date"] for e in h["entries"]] == [day(-1), day(-3), day(-8), day(-9)]
    week = world.call("get_weekly_habits")
    assert week["from"] == "2026-12-21" and week["overall_completion_percent"] == 100 and not week["finished"]
    assert week["previous_week_percent"] == 29  # Dec 14 and 19, of seven days
    assert world.call("get_monthly_habits")["habits"][0]["days_done"] == 4
    world.fails("get_monthly_habits", month="2026-13")


def test_create_update_archive_restore(world):
    out = world.call("create_habit", name="Stretch", type="duration", daily_target=10, category="Body")
    assert out["habit"]["unit"] == "minutes" and out["habit"]["daily_target"] == 10
    assert world.call("create_habit", name="stretch")["status"] == "already_exists"
    world.call("log_habit", habit="stretch", amount=10)
    assert world.call("update_habit", habit="stretch", name="Stretching", category="Morning")["habit"]["name"] == "Stretching"
    code = world.call("archive_habit", habit="stretching")["confirmation_code"]
    assert world.call("list_habits")["habits"]
    world.call("archive_habit", habit="stretching", confirmation_code=code)
    assert world.call("list_habits", include_archived=True)["archived"][0]["name"] == "Stretching"
    assert "archived" in world.fails("create_habit", name="stretching")
    back = world.call("update_habit", habit="stretching", restore=True)["habit"]
    assert world.rows(back["id"]) == [(10, 0)]


def test_other_profiles_and_hidden_habits_stay_private(make):
    w = make(hidden_habits=["Medication A"])
    w.sign_in()
    w.habit(1, "Reading", "check", "days")
    w.habit(2, "Someone else", "check", "days", profile="PX")
    w.habit(3, "Medication A", "check", "days")
    assert [h["name"] for h in w.call("list_habits")["habits"]] == ["Reading"]
    for ref in ("2", "Someone else", "3", "medication a"):
        for tool in ("get_habit", "log_habit", "archive_habit"):
            w.fails(tool, habit=ref)
    assert w.rows(2) == w.rows(3) == []
    assert "Medication" not in str(w.call("get_daily_briefing"))


def test_audit_records_every_call(world):
    world.habit(1, "Reading", "check", "days")
    world.call("log_habit", habit="reading")
    world.fails("log_habit", habit="nothing like it")
    rows = world.ctx.store.run("SELECT tool, write, outcome, args FROM audit WHERE module='habits' ORDER BY id")
    assert [(r["tool"], r["write"], r["outcome"]) for r in rows] == [("log_habit", 1, "logged"), ("log_habit", 1, "refused")]
    assert '"reading"' in rows[0]["args"]


def test_tracker_down_is_reported_not_hidden(world):
    world.task("a", "Still here", due=TODAY)
    world.ctx.clients["tracker"].http = httpx.Client(
        base_url="http://x", transport=httpx.MockTransport(lambda r: httpx.Response(503)))
    assert "didn't answer" in world.fails("get_today_habits")
    b = world.call("get_daily_briefing")
    assert b["habits"]["unavailable"] and b["tasks"]["due"]["count"] == 1 and b["progress"]["incomplete"] == ["habits"]
