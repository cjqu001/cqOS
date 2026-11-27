"""Habit Tracker adapter (read-only).

The user's self-hosted Habit Tracker (Flask + SQLite) stays the source of truth.
CQ OS never touches its database or code: it only calls the tracker's own
``GET /api/year/<year>?profile=`` endpoint and reshapes the answer for the
dashboard. The browser can't call the tracker directly (no CORS headers), so
the request goes through this backend.

Where the tracker lives is taken, in order, from:
1. ``CQOS_HABITS_URL`` (environment / .env)
2. the ``habits`` entry in the launcher registry (the URL the user typed in the UI)
"""

from __future__ import annotations

import os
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
