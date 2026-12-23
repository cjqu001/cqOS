"""Habits, kept in the Habit Tracker.

What counts, in the tracker's own terms:
* number  – amounts add up over the day; done when the day's total reaches the daily target
* check   – done or not done
* measure – one reading a day (weight, waist); any reading counts as done, and there is no streak
A streak is consecutive days with anything logged above zero, exactly as the tracker counts it.
"""

import calendar
import json
import math
from datetime import date, timedelta
from typing import Annotated, Any, Literal

from pydantic import Field

from ..clients.tracker import TrackerClient
from ..core import Context, Module, UserError, match, parse_day

module = Module("habits", "Habit tracker", "habits and their daily entries")

REPEAT_S = 600  # the same amount again within this time is treated as a retry
MINUTES = {"m", "min", "mins", "minute", "minutes"}
HabitRef = Annotated[str, Field(description="Habit id, or its name")]
Day = Annotated[str, Field(description="YYYY-MM-DD, today or yesterday")]
Name = Annotated[str, Field(min_length=1, max_length=80)]


def _api(ctx: Context) -> TrackerClient:
    return ctx.clients["tracker"]


# --- reading ---

def _load(ctx: Context, first: date | None = None) -> list[dict]:
    """Active habits with every day's total since ``first`` (or since each habit began)."""
    today = ctx.today()
    habits = _api(ctx).year(today.year)
    for h in habits:
        h["daily"], h["missed"] = dict(h.get("daily") or {}), dict(h.get("missed") or {})
    began = min((date.fromisoformat(h["start"][:10]) for h in habits if h.get("start")), default=today)
    by_id = {h["id"]: h for h in habits}
    for year in range(max(began, first or began).year, today.year):
        for old in _api(ctx).year(year):
            if old["id"] in by_id:
                by_id[old["id"]]["daily"].update(old.get("daily") or {})
                by_id[old["id"]]["missed"].update(old.get("missed") or {})
    return habits


def _one(ctx: Context, habit: str, first: date | None = None) -> dict:
    return match(_load(ctx, first), habit, "habit")


def _state(h: dict, day: date) -> str:
    key = str(day)
    if key not in h["daily"]:
        return "not_logged"
    value = h["daily"][key] or 0
    if h["missed"].get(key) and not value:
        return "missed"
    if h["input_type"] == "measure":
        return "done"
    if h["input_type"] == "check":
        return "done" if value > 0 else "not_logged"
    return "done" if value >= (h["daily_target"] or 1) else "partial" if value > 0 else "not_logged"


def _info(h: dict) -> dict:
    out = {"id": h["id"], "name": h["name"], "type": {"check": "yes/no", "measure": "measurement"}.get(h["input_type"], "number"),
           "unit": h["unit"], "daily_target": h["daily_target"], "category": h.get("category") or None, "since": h.get("start")}
    if h["input_type"] != "number":
        out["daily_target"] = None
    if h["input_type"] == "check":
        out["unit"] = None
    return {k: v for k, v in out.items() if v is not None}


def _today_view(h: dict, day: date) -> dict:
    out = {"id": h["id"], "name": h["name"], "status": _state(h, day)}
    if h["input_type"] != "check":
        out["logged"] = h["daily"].get(str(day))
        out["unit"] = h["unit"]
    if h["input_type"] == "number":
        out["daily_target"] = h["daily_target"]
    return out


def _streak(h: dict, today: date) -> dict:
    if h["input_type"] == "measure":
        return {"current": None, "longest": None, "note": "Measurements have no streak."}
    days = sorted(date.fromisoformat(d) for d, v in h["daily"].items() if (v or 0) > 0)
    longest = run = 0
    prev = None
    for d in days:
        run = run + 1 if prev and (d - prev).days == 1 else 1
        longest, prev = max(longest, run), d
    logged = set(days)
    # Today still open doesn't break a streak; a day marked missed does.
    day = today if today in logged or _state(h, today) == "missed" else today - timedelta(days=1)
    current = 0
    while day in logged:
        current, day = current + 1, day - timedelta(days=1)
    return {"current": current, "longest": longest, "today_logged": today in logged}


def _stats(h: dict, first: date, last: date, today: date) -> dict:
    """Completion over the days the habit existed. Today counts only once it is done, so an open day isn't a failure."""
    start = max(first, date.fromisoformat(h["start"][:10])) if h.get("start") else first
    last = min(last, today)
    if last == today and _state(h, today) not in ("done", "missed"):
        last = today - timedelta(days=1)
    span = [start + timedelta(days=i) for i in range((last - start).days + 1)]
    states = [_state(h, d) for d in span]
    done = states.count("done")
    # Totals include today's amount even while today is still open.
    values = [h["daily"][str(d)] for d in {*span, today} if first <= d and str(d) in h["daily"] and _state(h, d) != "missed"]
    out: dict[str, Any] = {"id": h["id"], "name": h["name"], "days_counted": len(span), "days_done": done, "days_partial": states.count("partial"),
                           "completion_rate_percent": round(100 * done / len(span)) if span else None}
    if h["input_type"] == "number":
        out |= {"total": round(sum(values), 2), "unit": h["unit"]}
    if h["input_type"] == "measure" and values:
        out |= {"average": round(sum(values) / len(values), 1), "lowest": min(values), "highest": max(values), "unit": h["unit"]}
    return out


def _overall(rows: list[dict]) -> int | None:
    days = sum(r["days_counted"] for r in rows)
    return round(100 * sum(r["days_done"] for r in rows) / days) if days else None


@module.tool()
def list_habits(ctx: Context, include_archived: bool = False) -> dict:
    """List active habits with their type, unit and daily target."""
    out: dict[str, Any] = {"habits": [_info(h) for h in _api(ctx).year(ctx.today().year)]}
    if include_archived:
        out["archived"] = _api(ctx).archived()
    return out


@module.tool()
def get_habit(ctx: Context, habit: HabitRef) -> dict:
    """One habit: its settings, today's state, streaks and last 30 days."""
    today = ctx.today()
    h = _one(ctx, habit)
    return {"habit": _info(h), "today": _today_view(h, today), "streak": _streak(h, today),
            "last_30_days": _stats(h, today - timedelta(days=29), today, today)}


def _day_report(ctx: Context, day: date) -> tuple[list[dict], dict]:
    habits = _load(ctx, day)
    rows = [_today_view(h, day) for h in habits]
    done = sum(r["status"] == "done" for r in rows)
    return rows, {"date": str(day), "done": done, "total": len(rows), "percent": round(100 * done / len(rows)) if rows else None}


@module.tool()
def get_today_habits(ctx: Context, day: Day | None = None) -> dict:
    """Every habit's state for today (or another day): done, partial, not_logged or missed."""
    rows, summary = _day_report(ctx, parse_day(day, ctx.today(), future=False))
    return summary | {"habits": rows}


@module.tool()
def get_remaining_habits(ctx: Context) -> dict:
    """Habits not finished today, with how much is left."""
    rows, summary = _day_report(ctx, ctx.today())
    left = [r for r in rows if r["status"] in ("not_logged", "partial")]
    for r in left:
        if r.get("daily_target"):
            r["still_to_do"] = round(r["daily_target"] - (r["logged"] or 0), 2)
    return summary | {"remaining": left, "marked_missed": [r["name"] for r in rows if r["status"] == "missed"]}


@module.tool()
def get_habit_history(ctx: Context, habit: HabitRef, start: Day | None = None, end: Day | None = None) -> dict:
    """Logged days of one habit, newest first. Defaults to the last 30 days; at most 366 days at once."""
    today = ctx.today()
    last = parse_day(end, today, future=False)
    first = parse_day(start, today, future=False) if start else last - timedelta(days=29)
    if not 0 <= (last - first).days <= 366:
        raise UserError("The start must be before the end, at most 366 days apart.")
    h = _one(ctx, habit, first)
    days = [last - timedelta(days=i) for i in range((last - first).days + 1)]
    entries = [{"date": str(d), "value": h["daily"][str(d)], "status": _state(h, d)} for d in days if str(d) in h["daily"]]
    return {"habit": _info(h), "from": str(first), "to": str(last), "entries": entries, "days_without_entry": len(days) - len(entries)}


@module.tool()
def get_habit_streak(ctx: Context, habit: HabitRef | None = None) -> dict:
    """Current and longest streak, for one habit or for all of them (longest first)."""
    today = ctx.today()
    habits = _load(ctx)
    if habit:
        h = match(habits, habit, "habit")
        return {"name": h["name"], **_streak(h, today)}
    rows = [{"name": h["name"], **_streak(h, today)} for h in habits if h["input_type"] != "measure"]
    return {"streaks": sorted(rows, key=lambda r: (-r["longest"], -r["current"]))}


@module.tool()
def get_habit_statistics(ctx: Context, habit: HabitRef | None = None, days: Annotated[int, Field(ge=1, le=3660)] = 30) -> dict:
    """Completion rates over the last N days, for one habit or all. Days before a habit began are not counted."""
    today = ctx.today()
    first = today - timedelta(days=days - 1)
    habits = _load(ctx, first)
    if habit:
        habits = [match(habits, habit, "habit")]
    rows = [_stats(h, first, today, today) for h in habits]
    return {"from": str(first), "to": str(today), "overall_completion_percent": _overall(rows), "habits": rows}


def _period(ctx: Context, first: date, last: date) -> dict:
    today = ctx.today()
    if first > today:
        raise UserError("That period hasn't started yet.")
    rows = [_stats(h, first, last, today) for h in _load(ctx, first)]
    return {"from": str(first), "to": str(last), "finished": last < today, "overall_completion_percent": _overall(rows), "habits": rows}


@module.tool()
def get_weekly_habits(ctx: Context, week_of: Day | None = None) -> dict:
    """Progress for a Monday-to-Sunday week, this week unless another date is given. Compares with the week before."""
    day = parse_day(week_of, ctx.today(), future=False)
    first = day - timedelta(days=day.weekday())
    before = _period(ctx, first - timedelta(days=7), first - timedelta(days=1))
    return _period(ctx, first, first + timedelta(days=6)) | {"previous_week_percent": before["overall_completion_percent"]}


@module.tool()
def get_monthly_habits(ctx: Context, month: Annotated[str, Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$", description="YYYY-MM")] | None = None) -> dict:
    """Progress for a calendar month, this month unless another is given."""
    year, m = map(int, (month or ctx.today().strftime("%Y-%m")).split("-"))
    if not 2000 <= year <= 2100:
        raise UserError("That year is out of range.")
    return _period(ctx, date(year, m, 1), date(year, m, calendar.monthrange(year, m)[1]))


# --- writing ---

def _snapshot(h: dict, day: date) -> dict:
    key = str(day)
    return {"value": h["daily"].get(key), "missed": bool(h["missed"].get(key))} if key in h["daily"] else {"value": None, "missed": False}


def _write(ctx: Context, h: dict, day: date, mode: str, amount: float | None, before: dict, change) -> tuple[dict, int]:
    """Make one change, then read the day back and note both states so it can be undone."""
    change()
    fresh = match(_load(ctx, day), str(h["id"]), "habit")
    after = _snapshot(fresh, day)
    n = ctx.store.insert("INSERT INTO habit_journal(at, habit_id, day, mode, amount, before, after) VALUES (?,?,?,?,?,?,?)",
                         ctx.now().timestamp(), h["id"], str(day), mode, amount, json.dumps(before), json.dumps(after))
    return fresh, n


def _restore(ctx: Context, habit_id: int, day: date, state: dict) -> None:
    if state["value"] is None:
        _api(ctx).set_day(habit_id, day, clear=True)
    elif state["missed"] and not state["value"]:
        _api(ctx).set_day(habit_id, day, missed=True)
    else:
        _api(ctx).set_day(habit_id, day, value=state["value"])


def _unit(text: str) -> str:
    t = text.strip().casefold()
    return "minutes" if t in MINUTES else t.removesuffix("s")


@module.tool(write=True)
def log_habit(
    ctx: Context, habit: HabitRef, amount: Annotated[float, Field(ge=0, le=100000)] | None = None,
    unit: Annotated[str, Field(max_length=30, description="The unit the user said, e.g. minutes")] | None = None,
    day: Day | None = None, mode: Literal["add", "replace", "missed"] = "add", allow_repeat: bool = False,
) -> dict:
    """Log a habit. Without an amount it is marked complete for the day. "add" adds to the day's total,
    "replace" sets the total (use it to correct a wrong number), "missed" marks the day missed.
    Pass the unit the user said so minutes are never logged as reps. The same amount sent twice within
    ten minutes is not added again; set allow_repeat only if the user really did it twice."""
    today = ctx.today()
    on = parse_day(day, today, future=False)
    if (today - on).days > 400:
        raise UserError("That day is too long ago to change here. Use the Habit Tracker itself.")
    h = _one(ctx, habit, on)
    kind, before, api = h["input_type"], _snapshot(h, on), _api(ctx)
    total = before["value"] or 0

    def done(status: str, extra: dict | None = None, fresh: dict | None = None) -> dict:
        return {"status": status, "date": str(on), "habit": _today_view(fresh or h, on), **(extra or {})}

    if amount is not None and not math.isfinite(amount):
        raise UserError("The amount must be a number.")
    if amount is not None and unit and kind != "check" and _unit(unit) != _unit(h["unit"]) and h["unit"] not in ("", "count"):
        raise UserError(f"“{h['name']}” is counted in {h['unit']}, not {unit}. Ask the user how to log it.")
    if amount is not None and kind != "check":
        amount = round(amount, 2)

    if mode == "missed":
        if before["missed"] and not total:
            return done("already_missed")
        if total:
            raise UserError(f"{h['name']} already has {total} logged on {on}. Use undo_habit_log first if that is wrong.")
        change = lambda: api.set_day(h["id"], on, missed=True)  # noqa: E731
    elif kind == "check":
        if amount == 0:
            raise UserError("To take back a completed habit use undo_habit_log; to mark it missed use mode “missed”.")
        if total > 0:
            return done("already_done")
        amount = 1
        change = lambda: api.set_day(h["id"], on, value=1)  # noqa: E731
    elif kind == "measure":
        if amount is None:
            raise UserError(f"{h['name']} is a measurement. Ask for the reading in {h['unit']}.")
        if before["value"] == amount and not before["missed"]:
            return done("already_logged")
        if before["value"] is not None and not before["missed"] and mode != "replace":
            raise UserError(f"{h['name']} is already {before['value']} {h['unit']} on {on}. Use mode “replace” to change it.")
        change = lambda: api.set_day(h["id"], on, value=amount)  # noqa: E731
    elif mode == "replace":
        if amount is None:
            raise UserError("Say the correct total for the day.")
        if before["value"] == amount and not before["missed"]:
            return done("already_logged")
        change = lambda: api.set_day(h["id"], on, value=amount)  # noqa: E731
    else:
        if amount is None:  # "mark it complete": add what is missing to reach the target
            amount = round((h["daily_target"] or 1) - total, 2)
            if amount <= 0:
                return done("already_done")
        elif amount == 0:
            raise UserError("The amount must be more than zero.")
        elif not allow_repeat:
            recent = ctx.store.run(
                "SELECT 1 FROM habit_journal WHERE habit_id=? AND day=? AND mode='add' AND amount=? AND undone=0 AND at>?",
                h["id"], str(on), amount, ctx.now().timestamp() - REPEAT_S)
            if recent:
                return done("duplicate_not_logged", {"note": "This amount was logged moments ago. Ask whether it was done twice; if so, use allow_repeat."})
        if float(amount).is_integer() and not before["missed"]:
            change = lambda: api.add(h["id"], on, int(amount))  # noqa: E731
        else:  # the tracker's add call drops decimals and keeps a "missed" mark, so set the new total instead
            change = lambda: api.set_day(h["id"], on, value=round(total + amount, 2))  # noqa: E731

    fresh, n = _write(ctx, h, on, mode, amount, before, change)
    return done("logged", {"entry_id": n, "previous_total": before["value"], "streak": _streak(_one(ctx, str(h["id"])), today)}, fresh)


@module.tool(write=True, destructive=True)
def undo_habit_log(ctx: Context, habit: HabitRef, day: Day | None = None, confirmation_code: str | None = None) -> dict:
    """Take back the last thing logged here for a habit on a day, putting back what was there before.
    If the entry was made in the Habit Tracker itself, clearing the day asks for confirmation first.
    To fix a wrong number, log_habit with mode "replace" is simpler."""
    on = parse_day(day, ctx.today(), future=False)
    h = _one(ctx, habit, on)
    now = _snapshot(h, on)
    rows = ctx.store.run("SELECT * FROM habit_journal WHERE habit_id=? AND day=? AND undone=0 ORDER BY id DESC LIMIT 1", h["id"], str(on))
    if rows and json.loads(rows[0]["after"]) == now:
        r = rows[0]
        before = json.loads(r["before"])
        if r["mode"] == "add" and before["value"] and not before["missed"] and float(r["amount"]).is_integer():
            _api(ctx).add(h["id"], on, -int(r["amount"]))  # a correcting entry keeps the day's earlier entries as they were
        else:
            _restore(ctx, h["id"], on, before)
        ctx.store.run("UPDATE habit_journal SET undone=1 WHERE id=?", r["id"])
        return {"status": "undone", "date": str(on), "removed": now, "habit": _today_view(_one(ctx, str(h["id"]), on), on)}
    if now["value"] is None:
        return {"status": "nothing_logged", "date": str(on), "habit": h["name"]}
    what = "missed" if now["missed"] and not now["value"] else f"{now['value']} {h['unit']}"
    ask = ctx.confirm(confirmation_code, f"clear_habit:{h['id']}:{on}:{json.dumps(now)}",
                      f"Clear everything logged for “{h['name']}” on {on} ({what}). It was not logged through ChatGPT.")
    if ask:
        return ask
    fresh, n = _write(ctx, h, on, "clear", None, now, lambda: _api(ctx).set_day(h["id"], on, clear=True))
    return {"status": "cleared", "date": str(on), "removed": now, "entry_id": n, "habit": _today_view(fresh, on),
            "undo": "undo_habit_log again puts it back"}


TYPES = {"yes_no": "check", "number": "number", "duration": "number", "measurement": "measure"}


@module.tool(write=True)
def create_habit(
    ctx: Context, name: Name, type: Literal["yes_no", "number", "duration", "measurement"] = "yes_no",
    unit: Annotated[str, Field(max_length=30)] | None = None, daily_target: Annotated[int, Field(ge=1, le=100000)] = 1,
    category: Annotated[str, Field(max_length=40)] = "",
) -> dict:
    """Add a habit. "duration" is counted in minutes. The tracker has daily targets only, so for a goal such as
    three times a week tell the user that and offer a daily habit. The target can't be changed here later, so check it."""
    name = name.strip()
    same = [h for h in _api(ctx).year(ctx.today().year) if h["name"].casefold() == name.casefold()]
    if same:
        return {"status": "already_exists", "habit": _info(same[0])}
    hidden = [h for h in _api(ctx).archived() if h["name"].casefold() == name.casefold()]
    if hidden:
        raise UserError(f"“{hidden[0]['name']}” exists but is archived. Use update_habit with restore to bring it back with its history.")
    default = {"yes_no": "days", "number": "count", "duration": "minutes", "measurement": "score"}[type]
    new = _api(ctx).create(name=name, unit=unit or default, input_type=TYPES[type], category=category.strip(),
                           daily_target=1 if type in ("yes_no", "measurement") else daily_target)
    return {"status": "created", "habit": _info(match(_api(ctx).year(ctx.today().year), str(new), "habit"))}


@module.tool(write=True, idempotent=True)
def update_habit(ctx: Context, habit: HabitRef, name: Name | None = None, category: Annotated[str, Field(max_length=40)] | None = None,
                 type: Literal["yes_no", "number", "measurement"] | None = None, restore: bool = False) -> dict:
    """Rename a habit, move it to another section, change its type, or bring back an archived one (restore).
    Logged history stays. The tracker offers no way to change a unit or daily target after creation."""
    api = _api(ctx)
    if restore:
        old = match(api.archived(), habit, "archived habit")
        api.unarchive(old["id"])
        habit = str(old["id"])
    h = match(api.year(ctx.today().year), habit, "habit")
    if name and name.strip() and name.strip() != h["name"]:
        api.rename(h["id"], name.strip())
    if category is not None and category.strip() != (h.get("category") or ""):
        api.set_category(h["id"], category.strip())
    if type and TYPES[type] != h["input_type"]:
        api.set_type(h["id"], TYPES[type])
    return {"status": "updated", "before": _info(h), "habit": _info(match(api.year(ctx.today().year), str(h["id"]), "habit"))}


@module.tool(write=True, destructive=True)
def archive_habit(ctx: Context, habit: HabitRef, confirmation_code: str | None = None) -> dict:
    """Hide a habit from the tracker. Its history is kept and update_habit with restore brings it back. Asks first."""
    h = match(_api(ctx).year(ctx.today().year), habit, "habit")
    ask = ctx.confirm(confirmation_code, f"archive_habit:{h['id']}", f"Archive the habit “{h['name']}”. Its history is kept.")
    if ask:
        return ask
    _api(ctx).archive(h["id"])
    return {"status": "archived", "habit": {"id": h["id"], "name": h["name"]}, "undo": "update_habit with restore"}


# --- combined daily tools ---

def _daily(ctx: Context, first: date, last: date) -> dict:
    today = ctx.today()
    habits = _load(ctx)
    if first == last:
        rows = [_today_view(h, last) for h in habits]
        done = [r for r in rows if r["status"] == "done"]
        streaks = [{"name": h["name"], **_streak(h, today)} for h in habits if h["input_type"] != "measure"]
        return {
            "done": len(done), "total": len(rows), "completed": done,
            "remaining": [r for r in rows if r["status"] in ("not_logged", "partial")],
            "marked_missed": [r["name"] for r in rows if r["status"] == "missed"],
            "streaks": sorted((s for s in streaks if s["current"]), key=lambda s: -s["current"]),
        }
    stats = [_stats(h, first, last, today) for h in habits]
    return {"done": sum(s["days_done"] for s in stats), "total": sum(s["days_counted"] for s in stats),
            "completion_percent": _overall(stats), "habits": stats}


module.daily = _daily
