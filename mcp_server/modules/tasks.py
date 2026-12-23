"""Tasks and projects, kept in CQ OS."""

import secrets
from datetime import date, datetime, timedelta
from typing import Annotated, Any, Literal
from zoneinfo import ZoneInfo

from pydantic import Field

from ..clients.cqos import CqosClient, stamp
from ..core import Context, Module, UserError, match, parse_day
from .repeat import next_occurrence

module = Module("tasks", "Tasks and projects", "tasks and projects")

OPEN = ("inbox", "next", "waiting", "scheduled", "someday")
ACTIONABLE = ("inbox", "next", "waiting", "scheduled")
Status = Literal["inbox", "next", "waiting", "scheduled", "someday"]
Priority = Annotated[int, Field(ge=1, le=3, description="1 is highest, 3 lowest")]
Title = Annotated[str, Field(min_length=1, max_length=500)]
Notes = Annotated[str, Field(max_length=20000)]
TaskRef = Annotated[str, Field(description="Task id, or words from its title")]
ProjectRef = Annotated[str, Field(description="Project id or name")]
Day = Annotated[str, Field(description="YYYY-MM-DD, today, yesterday or tomorrow")]


def _api(ctx: Context) -> CqosClient:
    return ctx.clients["cqos"]


def _id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(6)}"


def _day(value: str | None) -> date | None:
    try:
        return date.fromisoformat((value or "")[:10])
    except ValueError:
        return None


def _done_on(t: dict, ctx: Context) -> date | None:
    try:
        return datetime.fromisoformat(t["completedAt"].replace("Z", "+00:00")).astimezone(ZoneInfo(ctx.config.timezone)).date()
    except (KeyError, ValueError, AttributeError):
        return None


def _high(t: dict) -> bool:
    return t.get("priority") == 1 or bool(t.get("important"))


def _view(t: dict, projects: dict[str, str], today: date, *, full: bool = False) -> dict:
    due = _day(t.get("due"))
    out: dict[str, Any] = {
        "id": t["id"], "title": t["title"], "status": t["status"], "project": projects.get(t.get("projectId") or ""),
        "due": t.get("due"), "overdue_days": (today - due).days if due and due < today and t["status"] in OPEN else None,
        "planned_for": t.get("doOn"), "planned_time": t.get("doAt"), "priority": t.get("priority"),
        "important": t.get("important") or None, "minutes": t.get("minutes"), "waiting_on": t.get("waitingOn"),
        "repeats": t.get("repeat"), "completed_at": t.get("completedAt"),
        "sample_data": True if t.get("source") == "mock" else None,
    }
    if full:
        out |= {"notes": t.get("notes"), "context": t.get("context"), "energy": t.get("energy"),
                "deferred_until": t.get("deferUntil"), "created_at": t.get("createdAt")}
    return {k: v for k, v in out.items() if v is not None}


def _names(projects: list[dict]) -> dict[str, str]:
    return {p["id"]: p["name"] for p in projects}


def _order(t: dict) -> tuple:
    return (t.get("due") or "9999", not _high(t), t.get("priority") or 9, t.get("rank") or 0)


def _find(ctx: Context, wanted: str, statuses: tuple = OPEN) -> dict:
    tasks = _api(ctx).tasks()
    exact = [t for t in tasks if t["id"] == wanted]
    return exact[0] if exact else match([t for t in tasks if t["status"] in statuses], wanted, "task", "title")


def _project_id(ctx: Context, wanted: str) -> str:
    return match([p for p in _api(ctx).projects() if p["status"] != "archived"], wanted, "project")["id"]


@module.tool()
def list_tasks(
    ctx: Context,
    show: Literal["open", "today", "overdue", "upcoming", "high_priority", "completed", "someday"] = "open",
    project: ProjectRef | None = None,
    limit: Annotated[int, Field(ge=1, le=100)] = 30,
) -> dict:
    """List tasks. "today" is due or planned for today; "upcoming" is due or planned in the next 14 days;
    "completed" is the last 30 days. Deadlines ("due") and planned days ("planned_for") are different things."""
    today = ctx.today()
    projects = _api(ctx).projects()
    pid = match(projects, project, "project")["id"] if project else None

    def keep(t: dict) -> bool:
        if pid and t.get("projectId") != pid:
            return False
        if show == "completed":
            d = _done_on(t, ctx)
            return t["status"] == "done" and d is not None and d >= today - timedelta(days=30)
        if show == "someday":
            return t["status"] == "someday"
        if t["status"] not in ACTIONABLE:
            return False
        days = [d for d in (_day(t.get("due")), _day(t.get("doOn"))) if d]
        return {
            "open": True, "today": today in days, "overdue": bool(_day(t.get("due")) and _day(t.get("due")) < today),
            "upcoming": any(today <= d <= today + timedelta(days=14) for d in days), "high_priority": _high(t),
        }[show]

    hits = [t for t in _api(ctx).tasks() if keep(t)]
    hits.sort(key=(lambda t: t.get("completedAt") or "") if show == "completed" else _order, reverse=show == "completed")
    names = _names(projects)
    return {"today": str(today), "total": len(hits), "tasks": [_view(t, names, today) for t in hits[:limit]]}


@module.tool()
def get_task(ctx: Context, task: TaskRef) -> dict:
    """Everything about one task, including its notes."""
    t = _find(ctx, task, (*OPEN, "done"))
    return {"task": _view(t, _names(_api(ctx).projects()), ctx.today(), full=True)}


@module.tool()
def search_tasks(ctx: Context, query: Annotated[str, Field(min_length=1, max_length=200)], include_completed: bool = False,
                 limit: Annotated[int, Field(ge=1, le=50)] = 20) -> dict:
    """Find tasks whose title, notes, project or waiting-on person contain every word of the query."""
    names = _names(_api(ctx).projects())
    words = query.casefold().split()
    statuses = (*OPEN, "done") if include_completed else OPEN
    hits = []
    for t in _api(ctx).tasks():
        text = " ".join(str(x or "") for x in (t["title"], t.get("notes"), names.get(t.get("projectId") or ""), t.get("waitingOn"))).casefold()
        if t["status"] in statuses and all(w in text for w in words):
            hits.append(t)
    hits.sort(key=_order)
    return {"total": len(hits), "tasks": [_view(t, names, ctx.today()) for t in hits[:limit]]}


@module.tool(write=True)
def create_task(
    ctx: Context, title: Title, notes: Notes | None = None, project: ProjectRef | None = None, due: Day | None = None,
    planned_for: Day | None = None, priority: Priority | None = None, important: bool = False, status: Status = "inbox",
    minutes: Annotated[int, Field(ge=1, le=1440)] | None = None, waiting_on: Annotated[str, Field(max_length=200)] | None = None,
    allow_duplicate: bool = False,
) -> dict:
    """Add a task. Use "due" only for a real deadline the user stated, and "planned_for" for the day they intend to do it.
    An open task with the same title is returned instead of adding a second one, unless allow_duplicate is true."""
    api, now, today = _api(ctx), ctx.now(), ctx.today()
    title = title.strip()
    if not title:
        raise UserError("A task needs a title.")
    pid = _project_id(ctx, project) if project else None
    names = _names(api.projects())
    if not allow_duplicate:
        same = [t for t in api.tasks() if t["status"] in OPEN and t["title"].strip().casefold() == title.casefold() and t.get("projectId") == pid]
        if same:
            return {"status": "already_exists", "task": _view(same[0], names, today)}
    task = {
        "id": _id("t"), "title": title, "notes": notes, "status": "waiting" if waiting_on and status == "inbox" else status,
        "projectId": pid, "due": str(parse_day(due, today)) if due else None,
        "doOn": str(parse_day(planned_for, today)) if planned_for else None, "priority": priority, "important": important or None,
        "minutes": minutes, "waitingOn": waiting_on, "createdAt": stamp(now), "source": "user",
    }
    return {"status": "created", "task": _view(api.save_tasks([task], now)[0], names, today, full=True)}


@module.tool(write=True, idempotent=True)
def update_task(
    ctx: Context, task: TaskRef, title: Title | None = None, notes: Notes | None = None, project: ProjectRef | None = None,
    due: Day | None = None, planned_for: Day | None = None, priority: Priority | None = None, important: bool | None = None,
    status: Status | None = None, minutes: Annotated[int, Field(ge=1, le=1440)] | None = None,
    waiting_on: Annotated[str, Field(max_length=200)] | None = None,
    clear: list[Literal["notes", "project", "due", "planned_for", "priority", "minutes", "waiting_on"]] | None = None,
) -> dict:
    """Change an open task. Only the fields given change; "clear" empties fields. New notes replace the old ones,
    so read the task first when adding to them. Use complete_task to finish a task."""
    api, today = _api(ctx), ctx.today()
    old = _find(ctx, task)
    if old["status"] not in OPEN:
        raise UserError("That task is finished or in the trash. Use reopen_task first.")
    fields = {
        "title": title.strip() if title else None, "notes": notes, "projectId": _project_id(ctx, project) if project else None,
        "due": str(parse_day(due, today)) if due else None, "doOn": str(parse_day(planned_for, today)) if planned_for else None,
        "priority": priority, "important": important, "status": status, "minutes": minutes, "waitingOn": waiting_on,
    }
    new = {**old, **{k: v for k, v in fields.items() if v is not None}}
    keys = {"project": "projectId", "planned_for": "doOn", "waiting_on": "waitingOn"}
    for c in clear or []:
        new.pop(keys.get(c, c), None)
        if c == "planned_for":
            new.pop("doAt", None)
    names = _names(api.projects())
    if new == old:
        return {"status": "unchanged", "task": _view(old, names, today, full=True)}
    return {"status": "updated", "before": _view(old, names, today, full=True),
            "task": _view(api.save_tasks([new], ctx.now())[0], names, today, full=True)}


@module.tool(write=True, idempotent=True)
def complete_task(ctx: Context, task: TaskRef) -> dict:
    """Mark a task done. A repeating task gets its next occurrence, as in CQ OS. reopen_task takes it back."""
    api, now, today = _api(ctx), ctx.now(), ctx.today()
    tasks = api.tasks()
    old = next((t for t in tasks if t["id"] == task), None) or match([t for t in tasks if t["status"] in OPEN], task, "task", "title")
    names = _names(api.projects())
    if old["status"] == "done":
        return {"status": "already_done", "task": _view(old, names, today)}
    if old["status"] not in OPEN:
        raise UserError("That task is in the trash. Use reopen_task first.")
    changes = [{**old, "status": "done", "completedAt": stamp(now)}]
    following = _following(old, now, today)
    if following and all(t["id"] != following["id"] for t in tasks):
        changes.append(following)
    saved = api.save_tasks(changes, now)
    out = {"status": "completed", "task": _view(saved[0], names, today)}
    return out | ({"next_occurrence": saved[1]["doOn"]} if len(saved) > 1 else {})


def _following(t: dict, now: datetime, today: date) -> dict | None:
    """The next task of a repeating series; same id rule as rollRepeats in taskMerge.ts, so devices agree on it."""
    start = _day(t.get("doOn"))
    if not t.get("repeat") or not start:
        return None
    on = next_occurrence(t["repeat"], start, max(start, today))
    if not on:
        return None
    series = t.get("seriesId") or t["id"]
    out = {k: v for k, v in t.items() if k not in ("completedAt", "rank", "rankedAt", "updatedAt")}
    out |= {"id": f"{series}~{on}", "seriesId": series, "status": "next", "doOn": str(on), "createdAt": stamp(now)}
    if due := _day(t.get("due")):
        out["due"] = str(due + (on - start))
    return out


@module.tool(write=True, idempotent=True)
def reopen_task(ctx: Context, task: TaskRef) -> dict:
    """Bring back a finished or deleted task as a next action."""
    api = _api(ctx)
    old = _find(ctx, task, ("done", "trash"))
    names = _names(api.projects())
    if old["status"] in OPEN:
        return {"status": "already_open", "task": _view(old, names, ctx.today())}
    new = {**old, "status": "next", "completedAt": None}
    out = {"status": "reopened", "task": _view(api.save_tasks([new], ctx.now())[0], names, ctx.today())}
    if old.get("repeat") and old["status"] == "done":
        out["note"] = "This task repeats; its next occurrence was left in place."
    return out


@module.tool(write=True, destructive=True)
def delete_task(ctx: Context, task: TaskRef, confirmation_code: str | None = None) -> dict:
    """Move a task to the CQ OS trash (reopen_task brings it back). Asks for confirmation first."""
    old = _find(ctx, task)
    if old["status"] == "trash":
        return {"status": "already_deleted"}
    ask = ctx.confirm(confirmation_code, f"delete_task:{old['id']}", f"Move the task “{old['title']}” to the trash.")
    if ask:
        return ask
    _api(ctx).save_tasks([{**old, "status": "trash"}], ctx.now())
    return {"status": "deleted", "task": {"id": old["id"], "title": old["title"]}, "undo": "reopen_task with this id"}


# --- projects ---

def _project_view(p: dict, tasks: list[dict], ctx: Context, *, full: bool = False) -> dict:
    mine = [t for t in tasks if t.get("projectId") == p["id"]]
    open_ = [t for t in mine if t["status"] in OPEN]
    out = {
        "id": p["id"], "name": p["name"], "status": p["status"], "priority": p.get("priority"), "category": p.get("category"),
        "deadline": p.get("deadline"), "open_tasks": len(open_), "completed_tasks": sum(t["status"] == "done" for t in mine),
    }
    if full:
        out |= {
            "description": p.get("description"), "outcome": p.get("outcome"), "notes": p.get("notes"), "start": p.get("start"),
            "milestones": [{k: m.get(k) for k in ("title", "date", "done")} for m in p.get("milestones") or []],
            "tasks": [_view(t, {}, ctx.today()) for t in sorted(open_, key=_order)[:50]],
        }
    return {k: v for k, v in out.items() if v not in (None, "")}


ProjectStatus = Literal["active", "on-hold", "someday", "completed"]


@module.tool()
def list_projects(ctx: Context, status: Literal["active", "on-hold", "someday", "completed", "archived", "all"] = "active") -> dict:
    """List projects with their open and completed task counts. "all" leaves out archived ones."""
    tasks = _api(ctx).tasks()
    hits = [p for p in _api(ctx).projects() if (p["status"] != "archived" if status == "all" else p["status"] == status)]
    hits.sort(key=lambda p: (p.get("order") is None, p.get("order") or 0))
    return {"projects": [_project_view(p, tasks, ctx) for p in hits]}


@module.tool()
def get_project(ctx: Context, project: ProjectRef) -> dict:
    """One project with its notes, milestones and open tasks."""
    return {"project": _project_view(match(_api(ctx).projects(), project, "project"), _api(ctx).tasks(), ctx, full=True)}


def _log(ctx: Context, p: dict, text: str) -> dict:
    return {**p, "activity": [{"at": stamp(ctx.now()), "who": "You (ChatGPT)", "text": text}, *(p.get("activity") or [])]}


@module.tool(write=True)
def create_project(
    ctx: Context, name: Annotated[str, Field(min_length=1, max_length=200)], description: Notes = "",
    outcome: Annotated[str, Field(max_length=2000, description="What finished looks like")] = "",
    category: Annotated[str, Field(max_length=60)] = "Personal", priority: Priority = 2, deadline: Day | None = None,
) -> dict:
    """Add a project. If one with the same name exists, that one is returned instead."""
    today = ctx.today()
    name = name.strip()
    if not name:
        raise UserError("A project needs a name.")
    new = _log(ctx, {
        "id": _id("p"), "name": name, "description": description, "outcome": outcome, "category": category, "status": "active",
        "priority": priority, "start": str(today), "color": "#0f766e", "milestones": [], "collaborators": [], "emailIds": [],
        "fileIds": [], "notes": "", "activity": [], "summary": "", "shared": False,
        **({"deadline": str(parse_day(deadline, today))} if deadline else {}),
    }, "Created project")

    def change(projects: list[dict]) -> tuple[list[dict], dict]:
        same = next((p for p in projects if p["name"].strip().casefold() == name.casefold()), None)
        if same:
            return projects, {"status": "already_exists", "project": _project_view(same, [], ctx)}
        return [*projects, new], {"status": "created", "project": _project_view(new, [], ctx)}
    return _api(ctx).edit_projects(change)


def _edit(ctx: Context, project: str, edit) -> dict:
    def change(projects: list[dict]) -> tuple[list[dict], dict]:
        old = match(projects, project, "project")
        new, result = edit(old)
        return [new if p["id"] == old["id"] else p for p in projects], result
    return _api(ctx).edit_projects(change)


@module.tool(write=True, idempotent=True)
def update_project(
    ctx: Context, project: ProjectRef, name: Annotated[str, Field(min_length=1, max_length=200)] | None = None,
    description: Notes | None = None, outcome: Annotated[str, Field(max_length=2000)] | None = None, notes: Notes | None = None,
    category: Annotated[str, Field(max_length=60)] | None = None, priority: Priority | None = None, deadline: Day | None = None,
    clear_deadline: bool = False, status: ProjectStatus | None = None,
) -> dict:
    """Change a project. Only the fields given change. Setting a status on an archived project restores it."""
    fields = {"name": name.strip() if name else None, "description": description, "outcome": outcome, "notes": notes, "category": category,
              "priority": priority, "deadline": str(parse_day(deadline, ctx.today())) if deadline else None, "status": status}
    fields = {k: v for k, v in fields.items() if v is not None}

    def edit(old: dict) -> tuple[dict, dict]:
        new = {**old, **fields}
        if clear_deadline:
            new.pop("deadline", None)
        if status:
            new.pop("statusBeforeArchive", None)
        if new == old:
            return old, {"status": "unchanged", "project": _project_view(old, [], ctx)}
        keys = [k for k in {**old, **new} if old.get(k) != new.get(k) and k != "statusBeforeArchive"]
        return _log(ctx, new, f"Changed {', '.join(keys)}"), {
            "status": "updated", "before": {k: old.get(k) for k in keys}, "after": {k: new.get(k) for k in keys}, "project": new["name"]}
    return _edit(ctx, project, edit)


@module.tool(write=True, destructive=True)
def archive_project(ctx: Context, project: ProjectRef, confirmation_code: str | None = None) -> dict:
    """Hide a project everywhere in CQ OS. Its tasks and history stay, and update_project with a status restores it. Asks first."""
    p = match(_api(ctx).projects(), project, "project")
    if p["status"] == "archived":
        return {"status": "already_archived", "project": p["name"]}
    ask = ctx.confirm(confirmation_code, f"archive_project:{p['id']}", f"Archive the project “{p['name']}”.")
    if ask:
        return ask
    return _edit(ctx, p["id"], lambda old: (
        _log(ctx, {**old, "status": "archived", "statusBeforeArchive": old["status"]}, "Archived project"),
        {"status": "archived", "project": old["name"]}))


# --- combined daily tools ---

def _daily(ctx: Context, first: date, last: date) -> dict:
    """Finished in the period, plus what is still open and due by its last day."""
    names, today = _names(_api(ctx).projects()), ctx.today()
    tasks = _api(ctx).tasks()
    completed = [t for t in tasks if t["status"] == "done" and (d := _done_on(t, ctx)) and first <= d <= last]
    open_ = sorted((t for t in tasks if t["status"] in ACTIONABLE), key=_order)
    deferred = lambda t: (d := _day(t.get("deferUntil"))) is not None and d > today  # noqa: E731
    due = [t for t in open_ if (d := _day(t.get("due"))) and max(first, today) <= d <= last]
    overdue = [t for t in open_ if (d := _day(t.get("due"))) and d < today]
    planned = [t for t in open_ if (d := _day(t.get("doOn"))) and d <= last and t not in due and t not in overdue]
    high = [t for t in open_ if _high(t) and not deferred(t) and t not in due and t not in overdue and t not in planned]
    view = lambda ts, n=15: {"count": len(ts), "items": [_view(t, names, today) for t in ts[:n]]}  # noqa: E731
    counted = len(due) + len(overdue) + len(planned)
    return {
        "done": len(completed), "total": len(completed) + counted,
        "due": view(due), "overdue": view(overdue), "planned": view(planned), "high_priority": view(high),
        "completed": view(completed), "inbox_count": sum(t["status"] == "inbox" for t in open_), "open_count": len(open_),
    }


module.daily = _daily
