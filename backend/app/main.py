"""CQ OS backend.

A deliberately small FastAPI service (modular monolith):

* ``/api/health``            – version + capability report
* ``/api/state[/{key}]``     – JSON document store for CQ OS collections (SQLite)
* ``/api/health/app``        – availability check for launcher apps (service indicators)
* ``/api/integrations/habits`` – the user's Habit Tracker (read; POST ``/day`` to log one day)
* ``/api/calendar/residency`` – residency schedule from New Innovations (iCal), archived with sources
* ``/api/reading[/{name}]``  – private reading files (e.g. the monthly motivation PDF) kept in backend/data/reading
* ``/api/voice/transcribe``  – local speech recognition with faster-whisper
* ``/``                      – serves the built frontend (frontend/dist) when present

Nothing here calls a commercial AI or cloud API. The frontend works without this
service (browser storage only); the backend adds durable storage, LAN access,
health checks and on-device speech recognition.
"""

from __future__ import annotations

import os
import re
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import habits, residency, storage, voice

VERSION = "0.1.0"
ROOT = Path(__file__).resolve().parents[2]
DIST = Path(os.environ.get("CQOS_FRONTEND_DIST", ROOT / "frontend" / "dist"))
KEY_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_-]{0,63}$")
MAX_DOC_BYTES = 5 * 1024 * 1024
READING_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.()-]{0,120}\.(pdf|md|html|txt|epub)$", re.IGNORECASE)


def reading_dir() -> Path:
    """Private reading files live outside git (backend/data is ignored) so nothing personal or copyrighted is published."""
    return Path(os.environ.get("CQOS_READING", ROOT / "backend" / "data" / "reading"))

@asynccontextmanager
async def lifespan(_: FastAPI):
    storage.init()
    yield


app = FastAPI(title="CQ OS", version=VERSION, docs_url="/api/docs", openapi_url="/api/openapi.json", lifespan=lifespan)

# The dev server (5173) and LAN devices may call the API directly.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in os.environ.get("CQOS_CORS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "version": VERSION,
        "storage": {"engine": "sqlite", "path": str(storage.db_path())},
        "whisper": voice.status(),
    }


@app.get("/api/state")
def get_state() -> dict:
    return storage.all_docs()


@app.get("/api/state/{key}")
def get_doc(key: str):
    _check_key(key)
    doc = storage.get(key)
    if doc is None:
        raise HTTPException(404, "not found")
    return doc


@app.put("/api/state/{key}")
async def put_doc(key: str, request: Request) -> dict:
    _check_key(key)
    body = await request.body()
    if len(body) > MAX_DOC_BYTES:
        raise HTTPException(413, "document too large")
    try:
        value = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, "invalid JSON") from exc
    storage.put(key, value)
    return {"ok": True, "key": key}


@app.delete("/api/state/{key}")
def delete_doc(key: str) -> dict:
    _check_key(key)
    storage.delete(key)
    return {"ok": True}


def _check_key(key: str) -> None:
    if not KEY_RE.match(key):
        raise HTTPException(400, "invalid key")


@app.get("/api/health/app")
async def app_health(url: str = Query(..., max_length=2048)) -> dict:
    """Is a launcher app reachable? Only http(s); a short timeout; never follows to other schemes."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise HTTPException(400, "only http(s) URLs can be checked")
    try:
        async with httpx.AsyncClient(timeout=3.0, follow_redirects=True, verify=False) as client:
            r = await client.get(url)
        return {"status": "up" if r.status_code < 500 else "down", "code": r.status_code}
    except httpx.HTTPError:
        return {"status": "down", "code": None}


PROFILE_RE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")


@app.get("/api/integrations/habits")
async def habits_live(days: int = Query(14, ge=1, le=62), profile: str = Query("CQ", max_length=32)):
    """Recent days from the user's Habit Tracker. Read-only: only GET requests are sent."""
    if not PROFILE_RE.match(profile):
        raise HTTPException(400, "invalid profile")
    base = habits.tracker_url()
    if not base:
        return JSONResponse({"source": "unconfigured", "habits": []}, status_code=404)
    if not habits.valid_base(base):
        raise HTTPException(400, "habit tracker URL must be http(s)")
    try:
        return await habits.fetch(base, days, profile)
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        return JSONResponse({"source": "unavailable", "error": type(exc).__name__, "habits": []}, status_code=502)


@app.post("/api/integrations/habits/day")
async def habits_set_day(request: Request):
    """Log, mark missed or clear one habit on one day — forwarded to the tracker's own /api/day."""
    try:
        body = await request.json()
        payload = habits.day_payload(body if isinstance(body, dict) else {})
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - malformed JSON
        raise HTTPException(400, "invalid JSON") from exc
    base = habits.tracker_url()
    if not base:
        return JSONResponse({"error": "No Habit Tracker URL set"}, status_code=404)
    if not habits.valid_base(base):
        raise HTTPException(400, "habit tracker URL must be http(s)")
    try:
        return {"ok": True, **(await habits.set_day(base, payload))}
    except (httpx.HTTPError, ValueError) as exc:
        return JSONResponse({"ok": False, "error": f"Habit Tracker didn’t accept it ({type(exc).__name__})"}, status_code=502)


@app.get("/api/calendar/residency")
async def residency_get(refresh: bool = False) -> dict:
    """The archived residency schedule; re-reads the New Innovations feed when it is over an hour old."""
    return await residency.sync(force=refresh)


@app.put("/api/calendar/residency/feed")
async def residency_set_feed(request: Request) -> dict:
    """Save the New Innovations iCalendar address (kept server-side only) and read it once."""
    try:
        body = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, "invalid JSON") from exc
    url = str((body or {}).get("url", "")).strip() if isinstance(body, dict) else ""
    if not residency.valid_feed(url):
        raise HTTPException(400, "Use the New Innovations iCalendar link (https://www.new-innov.com/ical/…ics)")
    residency.set_feed(url)
    return await residency.sync(force=True)


@app.delete("/api/calendar/residency/feed")
def residency_forget_feed() -> dict:
    """Forget the feed address. The archive is kept."""
    residency.set_feed(None)
    return residency.public_state()


@app.post("/api/calendar/residency/import")
async def residency_import(request: Request) -> dict:
    """Add earlier weeks from another copy of the schedule.

    Body: {source, events: [{uid,title,start,end,location?,ref?,hours?}], supersedes?: [older source labels]}.
    """
    try:
        body = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, "invalid JSON") from exc
    if not isinstance(body, dict) or not isinstance(body.get("events"), list) or not str(body.get("source", "")).strip():
        raise HTTPException(400, "expected {source, events: [...]}")
    source = str(body["source"]).strip()[:120]
    if source == residency.FEED_SOURCE:
        raise HTTPException(400, "imported events need their own source label")
    supersedes = body.get("supersedes") or []
    if not isinstance(supersedes, list):
        raise HTTPException(400, "supersedes must be a list of source labels")
    return residency.import_events([e for e in body["events"] if isinstance(e, dict)], source,
                                   [str(s) for s in supersedes])


@app.get("/api/reading")
def list_reading() -> dict:
    d = reading_dir()
    files = sorted(p.name for p in d.iterdir() if p.is_file() and READING_RE.match(p.name)) if d.is_dir() else []
    return {"files": files}


@app.get("/api/reading/{name}")
def get_reading(name: str):
    if not READING_RE.match(name):
        raise HTTPException(400, "invalid name")
    d = reading_dir().resolve()
    target = (d / name).resolve()
    if target.parent != d or not target.is_file():
        raise HTTPException(404, "not found")
    # inline so the browser's own PDF viewer opens it
    return FileResponse(target, headers={"Content-Disposition": f'inline; filename="{name}"', "Cache-Control": "no-store"})


@app.post("/api/voice/transcribe")
async def transcribe(audio: UploadFile = File(...), hints: str = Form("")) -> dict:
    data = await audio.read()
    if not data:
        raise HTTPException(400, "empty audio")
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(413, "audio too long")
    if not voice.available():
        return JSONResponse({"error": "faster-whisper is not installed", "text": ""}, status_code=503)
    return voice.transcribe_bytes(data, hints=hints)


# --- Frontend -----------------------------------------------------------------
if DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        target = (DIST / path).resolve()
        if path and target.is_file() and DIST.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(DIST / "index.html")
