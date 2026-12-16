"""Per-task sync, so a phone and a desktop can edit the same list without overwriting each other.

A device sends only the tasks it changed; each one is merged by id:

* content – the newer ``updatedAt`` wins;
* position – the newer ``rankedAt`` wins, separately, so reordering on one device
  never undoes a tick made on another;
* deletions – remembered in a side document, so a device that was offline can't
  bring a deleted task back, while a later edit still can.

The frontend twin of ``fill_ranks`` is ``fillRanks`` in frontend/src/core/taskMerge.ts;
both must number an unranked list the same way.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any

from . import storage

SYNC_FIELDS = ("updatedAt", "rank", "rankedAt")
GONE_DAYS = 365
STAMP_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$")


def is_task_key(key: str) -> bool:
    return key == "tasks" or key.endswith("__tasks")


def gone_key(key: str) -> str:
    return f"{key}__gone"


def stamp(d: datetime | None = None) -> str:
    """Same format as JavaScript's toISOString(), so stamps compare as text."""
    d = d or datetime.now(timezone.utc)
    return d.strftime("%Y-%m-%dT%H:%M:%S.") + f"{d.microsecond // 1000:03d}Z"


def _has_rank(t: dict) -> bool:
    return isinstance(t.get("rank"), (int, float)) and not isinstance(t.get("rank"), bool)


def fill_ranks(tasks: list[dict]) -> list[dict]:
    """Number tasks that have no rank yet, keeping the list's order."""
    out = [dict(t) for t in tasks]
    i = 0
    while i < len(out):
        if _has_rank(out[i]):
            i += 1
            continue
        j = i
        while j < len(out) and not _has_rank(out[j]):
            j += 1
        before = out[i - 1]["rank"] if i > 0 else None
        after = out[j]["rank"] if j < len(out) else None
        n = j - i
        for k in range(n):
            if before is None and after is None:
                r = k
            elif before is None:
                r = after - (n - k)
            elif after is None:
                r = before + k + 1
            else:
                r = before + (after - before) * (k + 1) / (n + 1)
            out[i + k]["rank"] = r
        i = j
    return out


def _clamp(value: Any, now: str) -> str:
    """A device with a fast clock must not win every later conflict; bad stamps count as oldest."""
    return min(value, now) if isinstance(value, str) and STAMP_RE.match(value) else ""


def _content(t: dict) -> dict:
    return {k: v for k, v in t.items() if k not in SYNC_FIELDS}


def merge(stored: list[dict], gone: dict[str, str], changes: list[dict], deleted: list[dict], now: str) -> tuple[list[dict], dict[str, str]]:
    """Fold one device's changes into the stored list. Pure."""
    tasks = {t["id"]: t for t in fill_ranks(stored)}
    gone = dict(gone)
    for c in changes:
        tid = c["id"]
        at = _clamp(c.get("updatedAt"), now)
        if gone.get(tid, "") > at or (tid in gone and not at):
            continue
        gone.pop(tid, None)
        old = tasks.get(tid)
        content_from = c if old is None or at > old.get("updatedAt", "") else old
        merged = _content(content_from)
        stamp_at = at if content_from is c else old.get("updatedAt", "")
        if stamp_at:
            merged["updatedAt"] = stamp_at
        ranked = _clamp(c.get("rankedAt"), now)
        rank_from = c if _has_rank(c) and (old is None or ranked > old.get("rankedAt", "")) else old
        if rank_from is not None:
            merged["rank"] = rank_from["rank"]
            rank_at = ranked if rank_from is c else rank_from.get("rankedAt", "")
            if rank_at:
                merged["rankedAt"] = rank_at
        else:
            merged["rank"] = min((t["rank"] for t in tasks.values()), default=1) - 1
        tasks[tid] = merged
    for d in deleted:
        tid, at = d["id"], _clamp(d.get("at"), now) or now
        old = tasks.get(tid)
        if old is not None and old.get("updatedAt", "") > at:
            continue  # edited after it was deleted elsewhere: the edit wins
        tasks.pop(tid, None)
        gone[tid] = max(gone.get(tid, ""), at)
    oldest = stamp(datetime.now(timezone.utc) - timedelta(days=GONE_DAYS))
    gone = {k: v for k, v in gone.items() if v >= oldest}
    return sorted(tasks.values(), key=lambda t: (t["rank"], t["id"])), gone


def _valid(items: Any) -> list[dict]:
    if not isinstance(items, list) or not all(isinstance(x, dict) and isinstance(x.get("id"), str) and x["id"] for x in items):
        raise ValueError("expected a list of objects with an id")
    return items


def sync(key: str, changes: Any, deleted: Any, rev: str | None) -> dict:
    """One round trip: apply this device's changes, return the list when it differs from what the device has."""
    changes, deleted = _valid(changes), _valid(deleted)
    if not changes and not deleted:
        tasks, current = storage.get_with_rev(key)
        if tasks is None:
            return {"rev": None, "tasks": None}  # nothing stored yet: the device sends its list
        return {"rev": current, "unchanged": True} if rev and rev == current else {"rev": current, "tasks": fill_ranks(tasks)}

    def apply(docs: dict[str, Any]) -> dict[str, Any]:
        tasks, gone = merge(docs[key] or [], docs[gone_key(key)] or {}, changes, deleted, stamp())
        return {key: tasks, gone_key(key): gone}

    storage.mutate([key, gone_key(key)], apply)
    tasks, current = storage.get_with_rev(key)
    return {"rev": current, "tasks": tasks}


def put_whole(key: str, tasks: Any) -> None:
    """A whole-list save (an old tab, or a script): newer stored tasks and tasks missing from the list are kept.

    Such a writer doesn't stamp its edits, so a task that differs while carrying the stored stamp is a fresh edit.
    """
    incoming = _valid(tasks)

    def apply(docs: dict[str, Any]) -> dict[str, Any]:
        now = stamp()
        stored = {t["id"]: t for t in docs[key] or []}
        changes = []
        for t in incoming:
            old = stored.get(t["id"])
            if old is not None and t.get("updatedAt") == old.get("updatedAt") and _content(t) != _content(old):
                t = {**t, "updatedAt": now}
            changes.append(t)
        merged, gone = merge(docs[key] or [], docs[gone_key(key)] or {}, changes, [], now)
        return {key: merged, gone_key(key): gone}

    storage.mutate([key, gone_key(key)], apply)
