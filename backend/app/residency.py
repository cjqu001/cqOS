"""Residency schedule adapter (New Innovations iCalendar feed).

New Innovations stays the source of truth for the residency schedule. Its
iCalendar feed only carries "last week through the next five months", so weeks
fall off the feed as time passes. To keep the whole residency visible, CQ OS
keeps an archive: every event it has seen, each labelled with where it came from
(``source``) and when it was last confirmed (``seen``).

* Events still in the feed are updated from it.
* An event that disappears from the feed while it is still inside the feed's
  window (from a week ago onward) was cancelled or moved in New Innovations, so
  it is dropped. One that disappears because it is older than the window is kept.
* Weeks from before CQ OS started reading the feed can be imported from another
  copy (e.g. a one-time copy in Google Calendar). Imported events keep their own
  source label and are only accepted for dates before the feed's coverage.

The feed address works like a password (anyone with it can read the schedule),
so it is kept only in the backend's private store (``backend/data``, git-ignored)
or ``CQOS_RESIDENCY_ICAL``. It is never returned to the browser.
"""

from __future__ import annotations

import os
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlparse

import httpx

from . import storage

DOC = "residency"  # backend-only document; not in the frontend's synced collections
FEED_SOURCE = "New Innovations"
WINDOW_BACK = timedelta(days=7)  # NI publishes "from last week"
STALE = timedelta(hours=1)


# --- iCalendar parsing ----------------------------------------------------------

def _unfold(text: str) -> list[str]:
    lines: list[str] = []
    for raw in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if raw[:1] in (" ", "\t") and lines:
            lines[-1] += raw[1:]
        elif raw:
            lines.append(raw)
    return lines


def _unescape(v: str) -> str:
    return re.sub(r"\\([\\;,nN])", lambda m: "\n" if m.group(1) in "nN" else m.group(1), v)


def _when(params: str, value: str) -> tuple[str, bool]:
    """Return (ISO string, all_day). Dates stay dates; UTC times get a Z; TZID times get their offset."""
    value = value.strip()
    if "VALUE=DATE" in params.upper() or re.fullmatch(r"\d{8}", value):
        return date(int(value[:4]), int(value[4:6]), int(value[6:8])).isoformat(), True
    dt = datetime.strptime(value.rstrip("Z"), "%Y%m%dT%H%M%S")
    if value.endswith("Z"):
        return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z"), False
    tzid = re.search(r"TZID=([^;:]+)", params)
    if tzid:
        try:
            from zoneinfo import ZoneInfo
            return dt.replace(tzinfo=ZoneInfo(tzid.group(1).strip('"'))).isoformat(), False
        except Exception:  # noqa: BLE001 - unknown zone / no tz database: keep local time
            pass
    return dt.isoformat(), False


def parse_ics(text: str) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None
    for line in _unfold(text):
        if line == "BEGIN:VEVENT":
            cur = {}
            continue
        if line == "END:VEVENT":
            if cur and cur.get("uid") and cur.get("start"):
                cur.setdefault("end", cur["start"])
                cur.setdefault("title", "(untitled)")
                events.append(cur)
            cur = None
            continue
        if cur is None or ":" not in line:
            continue
        head, value = line.split(":", 1)
        name, _, params = head.partition(";")
        name = name.upper()
        if name == "UID":
            cur["uid"] = value.strip()
        elif name == "SUMMARY":
            cur["title"] = _unescape(value).strip()
        elif name == "LOCATION":
            loc = _unescape(value).strip()
            if loc:
                cur["location"] = loc
        elif name == "DTSTART":
            cur["start"], cur["allDay"] = _when(params, value)
        elif name == "DTEND":
            cur["end"], _ = _when(params, value)
        elif name == "STATUS" and value.strip().upper() == "CANCELLED":
            cur["cancelled"] = True
    return [e for e in events if not e.pop("cancelled", False)]


# --- Archive --------------------------------------------------------------------

def _parse_iso(s: str) -> datetime:
    if len(s) == 10:
        return datetime.fromisoformat(s).replace(tzinfo=timezone.utc)
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def merge_feed(archive: list[dict], fetched: list[dict], now: datetime) -> list[dict]:
    """Fold one fetch of the feed into the archive (pure; see module docstring)."""
    stamp = now.astimezone(timezone.utc).isoformat()
    window_start = now - WINDOW_BACK
    fresh = {e["uid"]: {**e, "source": FEED_SOURCE, "seen": stamp} for e in fetched}
    kept: list[dict] = []
    for e in archive:
        if e["uid"] in fresh:
            continue
        if e.get("source") == FEED_SOURCE and _parse_iso(e["end"]) >= window_start:
            continue  # inside the feed's window but gone from it: cancelled or moved
        kept.append(e)
    merged = kept + list(fresh.values())
    return sorted(merged, key=lambda e: (_parse_iso(e["start"]), e["title"]))


def feed_coverage_start(archive: list[dict]) -> str | None:
    """First day the feed itself has given us; imports are only accepted before it."""
    days = [e["start"][:10] for e in archive if e.get("source") == FEED_SOURCE and not e.get("allDay")]
    return min(days) if days else None


def merge_import(archive: list[dict], items: list[dict], source: str,
                 supersedes: tuple[str, ...] | list[str] = ()) -> tuple[list[dict], int]:
    """Add events from another copy of the schedule, labelled with ``source``. Returns (archive, added).

    ``supersedes`` names older, less reliable copies (never the feed itself). Their
    events on the days this import covers are replaced by it, so a day isn't shown
    twice from two copies that disagree.
    """
    cutoff = feed_coverage_start(archive)
    older = set(supersedes) - {FEED_SOURCE, source}
    if older:
        days = [str(it.get("start", ""))[:10] for it in items if it.get("start")]
        days = [d for d in days if not cutoff or d < cutoff]
        if days:
            lo, hi = min(days), max(days)
            archive = [e for e in archive if not (e.get("source") in older and lo <= e["start"][:10] <= hi)]
    have = {e["uid"] for e in archive}
    same = {(e["title"].lower(), e["start"][:16]) for e in archive}
    added: list[dict] = []
    for it in items:
        uid, title, start = str(it.get("uid", "")), str(it.get("title", "")).strip(), str(it.get("start", ""))
        if not uid or not title or not start or uid in have or (title.lower(), start[:16]) in same:
            continue
        all_day = len(start) == 10
        # Feed-covered dates already come from New Innovations. Rotation blocks that start before it are kept.
        if cutoff and start[:10] >= cutoff:
            continue
        ev = {"uid": uid, "title": title, "start": start, "end": str(it.get("end") or start), "allDay": all_day, "source": source}
        for k in ("location", "ref", "imported"):
            if it.get(k):
                ev[k] = str(it[k])
        if isinstance(it.get("hours"), (int, float)) and not isinstance(it["hours"], bool):
            ev["hours"] = float(it["hours"])  # logged duty hours, when the copy is an hours log
        added.append(ev)
        have.add(uid)
    merged = sorted(archive + added, key=lambda e: (_parse_iso(e["start"]), e["title"]))
    return merged, len(added)


# --- Feed address & state -------------------------------------------------------

def valid_feed(url: str) -> bool:
    p = urlparse(url.strip())
    host = (p.hostname or "").lower()
    return p.scheme == "https" and (host == "new-innov.com" or host.endswith(".new-innov.com")) and p.path.lower().endswith(".ics")


def _doc() -> dict:
    d = storage.get(DOC)
    return d if isinstance(d, dict) else {}


def feed_url() -> str | None:
    env = os.environ.get("CQOS_RESIDENCY_ICAL", "").strip()
    return env or _doc().get("feedUrl") or None


def set_feed(url: str | None) -> None:
    d = _doc()
    if url:
        d["feedUrl"] = url.strip()
    else:
        d.pop("feedUrl", None)
    storage.put(DOC, d)


def public_state(d: dict | None = None) -> dict:
    """What the browser may see: never the feed address."""
    d = _doc() if d is None else d
    events = d.get("events", [])
    sources: dict[str, int] = {}
    for e in events:
        sources[e.get("source", "?")] = sources.get(e.get("source", "?"), 0) + 1
    return {
        "configured": bool(feed_url()),
        "feed": {"name": FEED_SOURCE, "lastSync": d.get("lastSync"), "lastError": d.get("lastError"),
                 "coverageStart": feed_coverage_start(events)},
        "sources": sources,
        "events": events,
    }


async def sync(force: bool = False, transport: httpx.AsyncBaseTransport | None = None) -> dict:
    """Fetch the feed when stale (or forced) and fold it into the archive. Never raises for network errors."""
    url = feed_url()
    d = _doc()
    if not url:
        return public_state(d)
    last = d.get("lastSync")
    now = datetime.now(timezone.utc)
    if not force and last and now - _parse_iso(last) < STALE:
        return public_state(d)
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, transport=transport) as client:
            r = await client.get(url, headers={"Accept": "text/calendar"})
        r.raise_for_status()
        if "BEGIN:VCALENDAR" not in r.text:
            raise ValueError("not an iCalendar feed")
        fetched = parse_ics(r.text)
        d["events"] = merge_feed(d.get("events", []), fetched, now)
        d["lastSync"] = now.isoformat()
        d.pop("lastError", None)
    except (httpx.HTTPError, ValueError) as exc:
        d["lastError"] = f"{type(exc).__name__} at {now.isoformat(timespec='minutes')}"
    storage.put(DOC, d)
    return public_state(d)


def import_events(items: list[dict], source: str, supersedes: list[str] | None = None) -> dict:
    d = _doc()
    d["events"], added = merge_import(d.get("events", []), items, source, supersedes or ())
    storage.put(DOC, d)
    return {"added": added, **public_state(d)}
