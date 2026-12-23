"""Habit Tracker adapter. Uses only the tracker's own API, for one profile, and always sends an explicit date
(the tracker's machine may be in another time zone)."""

from datetime import date
from typing import Any

import httpx

from ..core import UserError


class TrackerClient:
    def __init__(self, http: httpx.Client, profile: str = "CQ", hidden: list[str] | None = None):
        self.http, self.profile = http, profile
        self.hidden = {h.casefold() for h in hidden or []}

    def _json(self, r: httpx.Response) -> Any:
        if r.status_code in (400, 404, 409):
            try:
                raise UserError(f"The Habit Tracker said: {r.json()['error']}")
            except (ValueError, KeyError, TypeError):
                pass
        r.raise_for_status()
        return r.json()

    def _shown(self, habits: list[dict]) -> list[dict]:
        return [h for h in habits if h["name"].casefold() not in self.hidden]

    def year(self, year: int) -> list[dict]:
        return self._shown(self._json(self.http.get(f"/api/year/{year}", params={"profile": self.profile}))["habits"])

    def archived(self) -> list[dict]:
        return self._shown(self._json(self.http.get("/api/habits/archived", params={"profile": self.profile})))

    def set_day(self, habit_id: int, day: date, **state: Any) -> None:
        """state: value=…, missed=True or clear=True. Replaces the day's entries."""
        self._json(self.http.post("/api/day", json={"habit_id": habit_id, "date": day.isoformat(), **state}))

    def add(self, habit_id: int, day: date, amount: int) -> None:
        """Append an entry; the day's total is the sum. The tracker accepts whole numbers only here."""
        self._json(self.http.post("/api/log", json={"habit_id": habit_id, "date": day.isoformat(), "value": amount}))

    def create(self, **fields: Any) -> int:
        return self._json(self.http.post("/api/habits", json={"profile": self.profile, **fields}))["id"]

    def rename(self, habit_id: int, name: str) -> None:
        self._json(self.http.post(f"/api/habits/{habit_id}/rename", json={"name": name}))

    def set_category(self, habit_id: int, category: str) -> None:
        self._json(self.http.post(f"/api/habits/{habit_id}/category", json={"category": category}))

    def set_type(self, habit_id: int, input_type: str) -> None:
        self._json(self.http.post(f"/api/habits/{habit_id}/type", json={"input_type": input_type}))

    def archive(self, habit_id: int) -> None:
        self._json(self.http.delete(f"/api/habits/{habit_id}"))  # the tracker's DELETE only hides; history stays

    def unarchive(self, habit_id: int) -> None:
        self._json(self.http.post(f"/api/habits/{habit_id}/unarchive"))
