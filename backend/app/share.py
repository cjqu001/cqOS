"""A public "days off" page made from the residency schedule.

Friends get one link. The page says, per day, only: off, working (optionally with
hours), night shift, both, the morning after one, or not posted yet. Shift names,
workplaces, rotations and the kind of time off never leave this computer, and the
New Innovations address is never part of it.

Publishing puts one HTML file in its own *private* GitHub repository whose Pages
site is public, through the GitHub CLI's existing sign-in. It starts only when the
owner turns it on; turning it off takes the site down. The page works out "today"
itself, so it stays right while this computer is off, and shows its own date.
"""
from __future__ import annotations

import base64
import hashlib
import html
import json
import re
import shutil
import subprocess
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from . import residency, storage

DOC = "scheduleShare"  # backend-only: /api/state can't read it or change where the page goes
REPO = "days-off"
MARK = "CQ OS: public days-off page (generated)"  # tells our repository from one that happens to share the name
TEMPLATE = Path(__file__).with_name("share_page.html")

_OFF = re.compile(r"\b(paid time off|pto|vacation|holiday|leave)\b|^off\b", re.I)
_REST = re.compile(r"^post[- ]?call\b", re.I)
GAP = timedelta(hours=3)  # a longer break between shifts is shown as two spans


# --- Schedule -> days (pure) ------------------------------------------------------

def _local(iso: str, zone) -> datetime:
    return residency._parse_iso(iso).astimezone(zone)


def _clock(t: datetime) -> str:
    return f"{t.hour % 12 or 12}{f':{t.minute:02d}' if t.minute else ''} {'AM' if t.hour < 12 else 'PM'}"


def _overnight(a: datetime, b: datetime) -> bool:
    return b.date() > a.date() and b.hour >= 4


def _label(spans: list[tuple[datetime, datetime]]) -> str:
    out = []
    for a, b in spans:
        if b - a >= timedelta(hours=20):
            out.append(f"24-hour shift from {_clock(a)}")
        else:
            out.append(f"{'night shift ' if _overnight(a, b) else ''}{_clock(a)} – {_clock(b)}")
    text = ", then ".join(out)
    return text[:1].upper() + text[1:]


def days(events: list[dict], today: date, zone=None, hours: bool = True) -> list[dict]:
    """One entry per day from today to the last posted one: {day, kind, text}. ``zone`` None = this computer's."""
    off: set[date] = set()
    rest: set[date] = set()
    shifts: dict[date, list[tuple[datetime, datetime]]] = {}
    last = None
    for e in events:
        title = str(e.get("title", "")).strip()
        if e.get("allDay"):
            a = date.fromisoformat(e["start"][:10])
            b = max(a, date.fromisoformat(e["end"][:10]) - timedelta(days=1))
            if not _OFF.search(title):
                continue  # a rotation says nothing about single days
            off.update(a + timedelta(days=i) for i in range((b - a).days + 1))
            last = max(last or b, b)
            continue
        a, b = _local(e["start"], zone), _local(e["end"], zone)
        last = max(last or a.date(), a.date())
        if _OFF.search(title):
            off.add(a.date())
        elif _REST.search(title):
            rest.add(a.date())
        elif b > a:
            shifts.setdefault(a.date(), []).append((a, b))
    out: list[dict] = []
    if last is None:
        return out
    posted = {d - timedelta(days=d.weekday()) for d in (*off, *rest, *shifts)}  # weeks with anything in them
    d = today
    while d <= last:
        spans: list[tuple[datetime, datetime]] = []
        for a, b in sorted(shifts.get(d, [])):
            if spans and a - spans[-1][1] <= GAP:
                spans[-1] = (spans[-1][0], max(spans[-1][1], b))
            else:
                spans.append((a, b))
        until, began = max(((b, a) for a, b in shifts.get(d - timedelta(days=1), []) if b.date() == d and _overnight(a, b)), default=(None, None))
        if d in rest or (until and not spans and d not in off):
            kind, text = "after", f"Done at {_clock(until)} after a {'24-hour' if until - began >= timedelta(hours=20) else 'night'} shift" if until else "Resting after a night shift"
        elif spans:  # a shift wins over a leftover "off": better to say working than to promise a day off
            night = any(_overnight(a, b) for a, b in spans)
            daytime = any(not _overnight(a, b) or b - a >= timedelta(hours=20) for a, b in spans)
            kind, text = ("both" if night and daytime else "night" if night else "work"), _label(spans)
        elif d in off or (d.weekday() >= 5 and d - timedelta(days=d.weekday()) in posted):
            kind, text = "off", ""
        else:  # an empty weekday is a gap in the schedule, not a day off
            kind, text = "unknown", ""
        out.append({"day": d.isoformat(), "kind": kind, "text": text if hours else ""})
        d += timedelta(days=1)
    while out and out[-1]["kind"] == "unknown":
        out.pop()
    return out


def page(items: list[dict], updated: str, name: str) -> str:
    """The whole page, self-contained: no other files, fonts or trackers."""
    data = json.dumps({"updated": updated[:10], "days": [[i["day"], i["kind"], i["text"]] for i in items]}, ensure_ascii=False)
    return TEMPLATE.read_text(encoding="utf-8").replace("{{NAME}}", html.escape(name)).replace("{{DATA}}", data.replace("<", "\\u003c"))


# --- Settings and state -----------------------------------------------------------

def _doc() -> dict:
    d = storage.get(DOC)
    return d if isinstance(d, dict) else {}


def _save(**changes) -> dict:
    d = {**_doc(), **changes}
    d = {k: v for k, v in d.items() if v is not None}
    storage.put(DOC, d)
    return d


def build() -> tuple[str, list[dict]]:
    d, r = _doc(), residency._doc()
    items = days(r.get("events", []), date.today(), hours=d.get("hours", True))
    synced = residency._parse_iso(r["lastSync"]).astimezone().isoformat() if r.get("lastSync") else ""
    return page(items, synced, d.get("name") or "CQ"), items


def state() -> dict:
    d = _doc()
    return {"on": bool(d.get("on")), "url": d.get("url"), "name": d.get("name") or "CQ", "hours": d.get("hours", True),
            "lastPublished": d.get("lastPublished"), "lastError": d.get("lastError"), "days": build()[1]}


def set_options(name: str | None = None, hours: bool | None = None) -> None:
    if name is not None:
        _save(name=name.strip()[:40] or None)
    if hours is not None:
        _save(hours=hours)


# --- Publishing (GitHub CLI) ------------------------------------------------------

class ShareError(Exception):
    """Readable reason the page couldn't be published."""


def _gh(method: str, path: str, body: dict | None = None, missing_ok: bool = False) -> dict | None:
    exe = shutil.which("gh")
    if not exe:
        raise ShareError("The GitHub CLI (gh) isn’t installed on this computer.")
    cmd = [exe, "api", "-X", method, path, *(["--input", "-"] if body is not None else [])]
    try:
        r = subprocess.run(cmd, input=json.dumps(body) if body is not None else None, capture_output=True, text=True,
                           encoding="utf-8", timeout=40)
    except (subprocess.SubprocessError, OSError) as exc:
        raise ShareError(f"GitHub didn’t answer ({type(exc).__name__}).") from exc
    if r.returncode:
        if missing_ok and "HTTP 404" in r.stderr:
            return None
        raise ShareError(f"GitHub refused: {r.stderr.strip().splitlines()[-1][:200] if r.stderr.strip() else 'unknown reason'}")
    return json.loads(r.stdout) if r.stdout.strip() else {}


def _put_page(full: str, text: str) -> None:
    old = _gh("GET", f"repos/{full}/contents/index.html", missing_ok=True)
    _gh("PUT", f"repos/{full}/contents/index.html", {
        "message": "Update days off", "content": base64.b64encode(text.encode()).decode(), **({"sha": old["sha"]} if old else {})})


def turn_on() -> dict:
    """Create the private repository and its public page (or bring them back), then publish."""
    login = (_gh("GET", "user") or {})["login"]
    full = f"{login}/{REPO}"
    repo = _gh("GET", f"repos/{full}", missing_ok=True)
    if repo and repo.get("description") != MARK:
        raise ShareError(f"You already have a repository called {REPO} that CQ OS didn’t make.")
    if not repo:
        _gh("POST", "user/repos", {"name": REPO, "private": True, "description": MARK, "has_issues": False, "has_wiki": False, "has_projects": False})
    text, _ = build()
    _put_page(full, text)
    site = _gh("GET", f"repos/{full}/pages", missing_ok=True) or _gh("POST", f"repos/{full}/pages", {"source": {"branch": "main", "path": "/"}})
    _save(on=True, repo=full, url=site["html_url"], hash=_hash(text), lastPublished=_now(), lastError=None)
    return state()


def turn_off() -> dict:
    """Take the public page down. The private repository stays, without a site."""
    full = _doc().get("repo")
    if full:
        _gh("DELETE", f"repos/{full}/pages", missing_ok=True)
    _save(on=None, hash=None, lastError=None)
    return state()


def publish_if_changed() -> bool:
    """Send the page when it reads differently from the published one. Never raises."""
    d = _doc()
    if not d.get("on"):
        return False
    try:
        text, _ = build()
        if _hash(text) == d.get("hash"):
            return False
        _put_page(d["repo"], text)
        _save(hash=_hash(text), lastPublished=_now(), lastError=None)
        return True
    except ShareError as exc:
        _save(lastError=str(exc))
        return False


def _hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()
