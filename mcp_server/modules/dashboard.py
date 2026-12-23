"""One view over every module. It stores nothing and knows no module by name in its totals:
each module's ``daily`` function supplies its part, so a new module shows up here by itself.
Seeing a module's part also needs that module's own read permission."""

from datetime import date, timedelta
from typing import Any

import httpx

from ..core import Context, Module, UserError, log

module = Module("dashboard", "Daily dashboard", "the combined daily and weekly summary", writable=False)

HOW = "Finished items out of everything planned: habits for the day, plus tasks finished, due, overdue or planned."


def _collect(ctx: Context, first: date, last: date) -> dict[str, dict]:
    """Each permitted module's part. A module that is down is reported, and the rest still answers."""
    parts: dict[str, dict] = {}
    for m in ctx.modules.values():
        if m.daily is None or not ctx.allowed(f"{m.name}.read"):
            continue
        try:
            parts[m.name] = m.daily(ctx, first, last)
        except (httpx.HTTPError, UserError) as exc:
            log.warning("%s unavailable for the dashboard: %s", m.name, type(exc).__name__)
            parts[m.name] = {"unavailable": True, "note": f"{m.title} didn't answer. Tell the user this part is missing."}
    if not parts:
        raise UserError("This connection may not read any module. Reconnect CQ OS and allow tasks or habits.")
    return parts


def _progress(parts: dict[str, dict]) -> dict:
    known = {k: p for k, p in parts.items() if not p.get("unavailable")}
    done, total = sum(p["done"] for p in known.values()), sum(p["total"] for p in known.values())
    return {
        "done": done, "total": total, "percent": round(100 * done / total) if total else None,
        "by_module": {k: {"done": p["done"], "total": p["total"]} for k, p in known.items()},
        "incomplete": [k for k in parts if k not in known], "how": HOW,
    }


def _strip(part: dict) -> dict:
    return {k: v for k, v in part.items() if k not in ("done", "total")}


@module.tool()
def get_daily_briefing(ctx: Context) -> dict:
    """The full briefing for today: tasks due, overdue, planned and high priority; habits done and remaining;
    streaks; and overall progress. For "what do I need to do today" and "give me my morning briefing"."""
    today = ctx.today()
    parts = _collect(ctx, today, today)
    return {"date": str(today), "weekday": today.strftime("%A"), "time": ctx.now().strftime("%H:%M"),
            "progress": _progress(parts), **{k: _strip(p) for k, p in parts.items()}}


@module.tool()
def get_daily_progress(ctx: Context) -> dict:
    """Only the numbers for today: how much is done out of how much, overall and per module."""
    today = ctx.today()
    return {"date": str(today), **_progress(_collect(ctx, today, today))}


@module.tool()
def get_weekly_review(ctx: Context) -> dict:
    """The last seven days including today: tasks finished, what is overdue, and habit completion rates."""
    today = ctx.today()
    first = today - timedelta(days=6)
    parts = _collect(ctx, first, today)
    return {"from": str(first), "to": str(today), **{k: _strip(p) for k, p in parts.items()}}


@module.tool()
def get_outstanding_items(ctx: Context) -> dict:
    """Only what is left today: overdue, due and planned tasks, and habits not finished."""
    today = ctx.today()
    parts = _collect(ctx, today, today)
    keep = ("due", "overdue", "planned", "remaining", "unavailable", "note")
    return {"date": str(today), **{k: {x: p[x] for x in keep if x in p} for k, p in parts.items()}}


@module.tool()
def get_dashboard_summary(ctx: Context) -> dict:
    """A short overview: today's progress, counts of what is waiting, and the last seven days in one line per module."""
    today = ctx.today()
    now, week = _collect(ctx, today, today), _collect(ctx, today - timedelta(days=6), today)
    counts: dict[str, Any] = {}
    for k, p in now.items():
        counts[k] = {x: v["count"] if isinstance(v, dict) and "count" in v else len(v) if isinstance(v, list) else v
                     for x, v in _strip(p).items()}
    return {"date": str(today), "progress": _progress(now), "counts": counts, "last_7_days": _progress(week)["by_module"]}
