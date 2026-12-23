"""CQ OS backend adapter: tasks through its per-task sync, projects through its document API."""

from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import httpx

from ..core import UserError


def stamp(d: datetime) -> str:
    """JavaScript's toISOString format, which CQ OS compares as text."""
    d = d.astimezone(timezone.utc)
    return d.strftime("%Y-%m-%dT%H:%M:%S.") + f"{d.microsecond // 1000:03d}Z"


class CqosClient:
    def __init__(self, http: httpx.Client, profile: str = "CQ"):
        self.http = http
        prefix = "" if profile == "CQ" else f"{profile}__"  # same rule as scopedKey in the frontend
        self.tasks_key, self.projects_key = f"{prefix}tasks", f"{prefix}projects"

    def _json(self, r: httpx.Response) -> Any:
        r.raise_for_status()
        return r.json()

    def tasks(self) -> list[dict]:
        return self._json(self.http.post("/api/tasks/sync", json={"key": self.tasks_key})).get("tasks") or []

    def save_tasks(self, changes: list[dict], now: datetime) -> list[dict]:
        """Send changed tasks and check that CQ OS kept them (it drops edits older than its own copy)."""
        out = []
        for t in changes:
            at = stamp(now)
            old = t.get("updatedAt") or ""
            if old >= at:  # this machine's clock is behind the device that last edited the task
                at = stamp(datetime.fromisoformat(old.replace("Z", "+00:00")) + timedelta(milliseconds=1))
            out.append({**{k: v for k, v in t.items() if v is not None}, "updatedAt": at})
        r = self._json(self.http.post("/api/tasks/sync", json={"key": self.tasks_key, "changes": out}))
        saved = {t["id"]: t for t in r["tasks"]}
        plain = lambda t: {k: v for k, v in t.items() if k not in ("updatedAt", "rank", "rankedAt")}  # noqa: E731
        if any(t["id"] not in saved or plain(saved[t["id"]]) != plain(t) for t in out):
            raise UserError("CQ OS kept a newer version of that task. Look at it again before changing it.")
        return [saved[t["id"]] for t in out]

    def saves_safely(self) -> bool:
        """False for a backend started before ``if_rev`` existed: it would ignore the check and overwrite other devices."""
        return bool(self._json(self.http.get("/api/health")).get("if_rev"))

    def projects(self) -> list[dict]:
        r = self.http.get(f"/api/state/{self.projects_key}")
        return [] if r.status_code == 404 else self._json(r)

    def edit_projects(self, change: Callable[[list[dict]], tuple[list[dict], dict]]) -> dict:
        """Read, change, write; start over when a device saved the list in between (needs ``if_rev`` in the backend)."""
        if not self.saves_safely():
            raise UserError("The CQ OS backend is running an old version. Restart it, then projects can be changed from here.")
        for _ in range(4):
            rev = self._json(self.http.get("/api/revs")).get(self.projects_key, "")
            projects, result = change(self.projects())
            r = self.http.put(f"/api/state/{self.projects_key}", params={"if_rev": rev}, json=projects)
            if r.status_code != 409:
                r.raise_for_status()
                return result
        raise UserError("The project list keeps changing on another device. Try again in a moment.")
