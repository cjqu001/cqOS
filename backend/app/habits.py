"""Habit Tracker adapter.

The user's self-hosted Habit Tracker (Flask + SQLite) stays the source of truth.
CQ OS never touches its database or code: it only calls the tracker's own API —
``GET /api/year/<year>?profile=`` to read, and ``POST /api/day`` (the same call the
tracker's grid makes) to set, mark missed or clear one habit on one day.
The browser can't call the tracker directly (no CORS headers), so requests
go through this backend.

Where the tracker lives is taken, in order, from:
1. ``CQOS_HABITS_URL`` (environment / .env)
2. the ``habits`` entry in the launcher registry (the URL the user typed in the UI)
"""

from __future__ import annotations

import math
import os
import re
from datetime import date, timedelta
from typing import Any
from urllib.parse import urlparse

import httpx

from . import storage


def tracker_url() -> str | None:
    env = os.environ.get("CQOS_HABITS_URL", "").strip()
    if env:
        return env.rstrip("/")
    apps = storage.get("apps") or []
    for a in apps if isinstance(apps, list) else []:
        if isinstance(a, dict) and a.get("id") == "habits" and str(a.get("url", "")).strip():
            return str(a["url"]).strip().rstrip("/")
    return None


def valid_base(url: str) -> bool:
    p = urlparse(url)
    return p.scheme in ("http", "https") and bool(p.netloc)


def window(days: int, today: date | None = None) -> list[str]:
    """ISO dates for the last ``days`` days, oldest first, ending today."""
    end = today or date.today()
    return [(end - timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1)]


def normalize(year_payloads: list[dict[str, Any]], dates: list[str]) -> list[dict[str, Any]]:
    """Merge one or more ``/api/year`` answers into one record per habit, limited to ``dates``.

    ``values`` holds the logged daily total (a logged 0 is kept), ``missed`` the days
    the user explicitly marked as missed. Days with no entry are simply absent.
    """
    wanted = set(dates)
    merged: dict[int, dict[str, Any]] = {}
    order: list[int] = []
    for payload in year_payloads:
        for h in payload.get("habits", []):
            hid = int(h["id"])
            if hid not in merged:
                order.append(hid)
                merged[hid] = {
                    "id": f"ht-{hid}",
                    "trackerId": hid,
                    "name": h.get("name", f"Habit {hid}"),
                    "unit": h.get("unit") or "",
                    "target": h.get("daily_target") or 1,
                    "inputType": h.get("input_type") or "number",
                    "color": h.get("color") or "",
                    "values": {},
                    "missed": {},
                }
            rec = merged[hid]
            for d, v in (h.get("daily") or {}).items():
                if d in wanted and v is not None:
                    rec["values"][d] = v
            for d, m in (h.get("missed") or {}).items():
                if d in wanted and m:
                    rec["missed"][d] = True
    return [merged[i] for i in order]


async def fetch(base: str, days: int, profile: str, client: httpx.AsyncClient | None = None) -> dict[str, Any]:
    dates = window(days)
    years = sorted({int(d[:4]) for d in dates})
    own = client is None
    client = client or httpx.AsyncClient(timeout=5.0, follow_redirects=True)
    try:
        payloads = []
        for y in years:
            r = await client.get(f"{base}/api/year/{y}", params={"profile": profile})
            r.raise_for_status()
            payloads.append(r.json())
    finally:
        if own:
            await client.aclose()
    return {"source": "live", "profile": profile, "dates": dates, "habits": normalize(payloads, dates)}


DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def day_payload(body: dict[str, Any]) -> dict[str, Any]:
    """Validate a dashboard edit and turn it into the tracker's ``/api/day`` body.

    Exactly one of: a numeric ``value``, ``missed: true`` or ``clear: true``.
    Raises ``ValueError`` with a user-readable message otherwise.
    """
    try:
        habit_id = int(body.get("habitId"))
    except (TypeError, ValueError):
        raise ValueError("habitId must be an integer") from None
    if habit_id <= 0:
        raise ValueError("habitId must be positive")
    day = str(body.get("date") or date.today().isoformat())
    if not DATE_RE.match(day):
        raise ValueError("date must be YYYY-MM-DD")
    d = date.fromisoformat(day)
    if abs((d - date.today()).days) > 400:
        raise ValueError("date is too far from today")
    missed, clear = body.get("missed") is True, body.get("clear") is True
    value = body.get("value")
    if missed + clear + (value is not None) != 1:
        raise ValueError("send exactly one of value, missed or clear")
    out: dict[str, Any] = {"habit_id": habit_id, "date": day}
    if missed:
        out["missed"] = True
    elif clear:
        out["clear"] = True
    else:
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise ValueError("value must be a number")
        if not 0 <= value <= 100000:
            raise ValueError("value must be between 0 and 100000")
        out["value"] = value
    return out


async def set_day(base: str, payload: dict[str, Any], client: httpx.AsyncClient | None = None) -> dict[str, Any]:
    own = client is None
    client = client or httpx.AsyncClient(timeout=5.0, follow_redirects=False)
    try:
        r = await client.post(f"{base}/api/day", json=payload)
        r.raise_for_status()
        return r.json()
    finally:
        if own:
            await client.aclose()
