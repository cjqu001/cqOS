"""CQ OS backend.

A deliberately small FastAPI service (modular monolith):

* ``/api/health``            – version + capability report
* ``/api/state[/{key}]``     – JSON document store for CQ OS collections (SQLite)
* ``/api/revs``              – when each document last changed (devices poll this, then fetch only what changed)
* ``/api/tasks/sync``        – task-by-task sync between devices (phone, desktop)
* ``/api/health/app``        – availability check for launcher apps (service indicators)
* ``/api/integrations/github/repos`` – every repository on the owner's GitHub account (read-only)
* ``/api/integrations/habits`` – the user's Habit Tracker (read; POST ``/day`` to log one day)
* ``/api/calendar/residency`` – residency schedule from New Innovations (iCal), archived with sources
* ``/api/share/schedule``     – public days-off page made from it: state, preview, on/off
* ``/api/mail/…``           – live Gmail (IMAP) and Outlook (Microsoft Graph) inboxes; this computer only by default
* ``/api/reading[/{name}]``  – private reading files (e.g. the monthly motivation PDF) kept in backend/data/reading
* ``/api/embed/{app}/…``     – the user's own web app passed through so CQ OS can frame it (apps marked embed)
* ``/api/local/{name}/…``    – a static page from a folder listed in CQOS_LOCAL_SITES (read-only)
* ``/api/voice/transcribe``  – local speech recognition with faster-whisper
* ``/``                      – serves the built frontend (frontend/dist) when present

Nothing here calls a commercial AI or cloud API. The frontend works without this
service (browser storage only); the backend adds durable storage, LAN access,
health checks and on-device speech recognition.
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from . import book_covers, chrome_reading, embed, github, habits, local_sites, mail, residency, share, storage, tasksync, voice

VERSION = "0.1.0"
ROOT = Path(__file__).resolve().parents[2]
DIST = Path(os.environ.get("CQOS_FRONTEND_DIST", ROOT / "frontend" / "dist"))
KEY_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_-]{0,63}$")
MAX_DOC_BYTES = 5 * 1024 * 1024
# Backend-only documents holding secrets (feed addresses, mail passwords and tokens): never served by /api/state.
PRIVATE_DOCS = {residency.DOC, mail.DOC, share.DOC}
SHARE_EVERY = 30 * 60  # seconds between checks of the public days-off page
READING_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.()-]{0,120}\.(pdf|md|html|txt|epub)$", re.IGNORECASE)


def reading_dir() -> Path:
    """Private reading files live outside git (backend/data is ignored) so nothing personal or copyrighted is published."""
    return Path(os.environ.get("CQOS_READING", ROOT / "backend" / "data" / "reading"))

@asynccontextmanager
async def lifespan(_: FastAPI):
    storage.init()
    updates = asyncio.create_task(_keep_share_fresh())
    yield
    updates.cancel()


async def _keep_share_fresh() -> None:
    """While the public days-off page is on, re-read the schedule and publish what changed."""
    while True:
        await asyncio.sleep(SHARE_EVERY)
        try:
            if share._doc().get("on"):
                await residency.sync()
                await asyncio.to_thread(share.publish_if_changed)
        except Exception:  # noqa: BLE001 - one bad round must not stop later ones
            logging.getLogger("uvicorn.error").exception("days-off page update failed")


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
        "if_rev": True,  # PUT /api/state honours if_rev; mcp_server checks this before saving
        "storage": {"engine": "sqlite", "path": str(storage.db_path())},
        "whisper": voice.status(),
    }


@app.get("/api/state")
def get_state() -> dict:
    return {k: v for k, v in storage.all_docs().items() if k not in PRIVATE_DOCS}


@app.get("/api/state/{key}")
def get_doc(key: str):
    _check_key(key)
    doc = storage.get(key)
    if doc is None:
        raise HTTPException(404, "not found")
    return doc


@app.put("/api/state/{key}")
async def put_doc(key: str, request: Request, if_rev: str | None = Query(None, max_length=64)) -> dict:
    """Save a document. With ``if_rev`` it is saved only if nobody changed it since that revision (409 otherwise)."""
    _check_key(key)
    body = await request.body()
    if len(body) > MAX_DOC_BYTES:
        raise HTTPException(413, "document too large")
    try:
        value = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, "invalid JSON") from exc
    if tasksync.is_task_key(key):
        try:
            tasksync.put_whole(key, value)  # merged task by task, so an old tab can't undo newer edits
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return {"ok": True, "key": key}
    if if_rev is None:
        return {"ok": True, "key": key, "rev": storage.put(key, value)}
    rev = storage.put_if(key, value, if_rev)
    if rev is None:
        raise HTTPException(409, "changed on another device")
    return {"ok": True, "key": key, "rev": rev}


@app.get("/api/revs")
def get_revs() -> dict:
    return {k: v for k, v in storage.revs().items() if k not in PRIVATE_DOCS}


@app.post("/api/tasks/sync")
async def sync_tasks(request: Request) -> dict:
    """{key, changes: [task], deleted: [{id, at}], rev?} -> {rev, tasks} or {rev, unchanged}."""
    if len(await request.body()) > MAX_DOC_BYTES:
        raise HTTPException(413, "too large")
    b = await _json(request)
    key = str(b.get("key", "tasks"))
    _check_key(key)
    if not tasksync.is_task_key(key):
        raise HTTPException(400, "not a task list")
    try:
        return tasksync.sync(key, b.get("changes") or [], b.get("deleted") or [], b.get("rev"))
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.delete("/api/state/{key}")
def delete_doc(key: str) -> dict:
    _check_key(key)
    storage.delete(key)
    return {"ok": True}


def _check_key(key: str) -> None:
    if not KEY_RE.match(key):
        raise HTTPException(400, "invalid key")
    if key in PRIVATE_DOCS:
        raise HTTPException(404, "not found")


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


@app.get("/api/library/{name}")
def local_library(name: str) -> dict:
    """PDF/EPUB files at the top of a CQOS_LOCAL_SITES folder (e.g. the NAS book library), for the Books shelf."""
    root = local_sites.sites().get(name)
    if root is None:
        raise HTTPException(404, "no local folder with that name (see CQOS_LOCAL_SITES)")
    try:
        out = local_sites.books(root)
    except OSError as exc:
        raise HTTPException(503, "the folder can't be read right now") from exc
    return {"name": name, "scannedAt": time.time(), **out}


@app.get("/api/cover-lookup")
def book_cover_lookup(title: str = Query(..., min_length=2, max_length=300), author: str | None = Query(None, max_length=200)) -> Response:
    """Cover for a book that is only a link (e.g. ClinicalKey), looked up once on Open Library by title and cached."""
    if not book_covers.lookup_enabled():
        raise HTTPException(404, "cover lookup is off (CQOS_COVER_LOOKUP=0) or Pillow is missing")
    try:
        data = book_covers.lookup(title, author)
    except (httpx.HTTPError, OSError, ValueError) as exc:
        raise HTTPException(503, "Open Library couldn't be reached just now") from exc
    if data is None:
        raise HTTPException(404, "no matching cover")
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=604800"})


@app.get("/api/cover/{name}/{path:path}")
def book_cover(name: str, path: str) -> Response:
    """Cover of a PDF/EPUB in a CQOS_LOCAL_SITES folder (first page or the EPUB's cover image), rendered here and cached."""
    root = local_sites.sites().get(name)
    if root is None:
        raise HTTPException(404, "no local folder with that name (see CQOS_LOCAL_SITES)")
    target = local_sites.resolve(root, path)
    if target is None or target.suffix.lower() not in local_sites.BOOK_EXT:
        raise HTTPException(404, "not a book in that folder")
    if not book_covers.available():
        raise HTTPException(501, "covers need pypdfium2 and Pillow (pip install -r backend/requirements.txt)")
    try:
        data = book_covers.cover(target)
    except OSError as exc:
        raise HTTPException(503, "the book can't be read right now") from exc
    if data is None:
        raise HTTPException(404, "this book has no cover")
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=604800"})


@app.get("/api/local/{name}")
def local_site_root(name: str) -> RedirectResponse:
    # A trailing slash, so the page's relative links (app.js, data/…) resolve under /api/local/<name>/.
    return RedirectResponse(f"/api/local/{name}/", status_code=307)


@app.get("/api/local/{name}/{path:path}")
def local_site_file(name: str, path: str) -> Response:
    root = local_sites.sites().get(name)
    if root is None:
        raise HTTPException(404, "no local site with that name (see CQOS_LOCAL_SITES)")
    target = local_sites.resolve(root, path)
    if target is None:
        # A folder without index.html (e.g. a NAS book library) gets a read-only file list.
        d = local_sites.folder(root, path)
        if d is None:
            raise HTTPException(404, "not found")
        if path and not path.endswith("/"):
            return RedirectResponse(f"/api/local/{name}/{path}/", status_code=307)
        page = local_sites.listing_html(root, d, name.replace("-", " ").title())
        return HTMLResponse(page, headers={"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})
    return FileResponse(target, headers={"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})


@app.get("/api/embed/{app_id}")
def embed_root(app_id: str) -> RedirectResponse:
    # A trailing slash, so the app's relative links resolve under /api/embed/<id>/.
    return RedirectResponse(f"/api/embed/{app_id}/", status_code=307)


@app.get("/api/embed/{app_id}/{path:path}")
async def embed_page(app_id: str, path: str, request: Request) -> Response:
    """GET a page of a registry app marked "Embedded widget", so it can show inside CQ OS."""
    base = embed.app_base(storage.get("apps"), app_id)
    if not base:
        raise HTTPException(404, "no embeddable app with that id")
    url = embed.target_url(base, path, request.url.query)
    if not url:
        raise HTTPException(400, "path outside the app")
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            r = await client.get(url)
    except httpx.HTTPError as exc:
        raise HTTPException(502, f"app not reachable: {exc.__class__.__name__}") from exc
    if not embed.stays_inside(base, str(r.url)):
        raise HTTPException(502, "app redirected elsewhere")
    return Response(content=r.content, status_code=r.status_code, headers=embed.response_headers(dict(r.headers)))


PROFILE_RE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")


@app.get("/api/integrations/github/repos")
async def github_repos(refresh: bool = Query(False)):
    """Every repository on the owner's GitHub account (read-only; via the signed-in gh CLI or the REST API)."""
    try:
        return await github.list_repos(refresh)
    except (httpx.HTTPError, ValueError) as exc:
        return JSONResponse({"source": "unavailable", "error": type(exc).__name__, "repos": []}, status_code=502)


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


# --- Public days-off page --------------------------------------------------------

@app.get("/api/share/schedule")
def share_state() -> dict:
    return share.state()


@app.get("/api/share/schedule/page")
def share_preview() -> HTMLResponse:
    """Exactly what the public link shows (or would show)."""
    return HTMLResponse(share.build()[0], headers={"Cache-Control": "no-store"})


@app.put("/api/share/schedule")
async def share_update(request: Request) -> dict:
    """{on?, hours?, name?}. Turning it on publishes to the internet, so only this computer may."""
    if not _from_this_computer(request):
        raise HTTPException(403, "Change sharing on the computer that runs CQ OS.")
    b = await _json(request)
    if not all(isinstance(b.get(k, False), bool) for k in ("on", "hours")) or not isinstance(b.get("name", ""), str):
        raise HTTPException(400, "expected {on?: boolean, hours?: boolean, name?: string}")
    share.set_options(b.get("name"), b.get("hours"))
    try:
        if b.get("on") is True:
            await residency.sync()
            return await asyncio.to_thread(share.turn_on)
        if b.get("on") is False:
            return await asyncio.to_thread(share.turn_off)
    except share.ShareError as exc:
        raise HTTPException(502, str(exc)) from exc
    await asyncio.to_thread(share.publish_if_changed)
    return share.state()


# --- Mail (live Gmail + Outlook) -------------------------------------------------

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "[::1]", "testserver"}


def _mail_guard(request: Request) -> None:
    """Mail is readable from this computer only, unless CQOS_MAIL_LAN=1 (the backend has no login)."""
    if os.environ.get("CQOS_MAIL_LAN") != "1" and not _from_this_computer(request):
        raise HTTPException(403, "Mail is only available on this computer (set CQOS_MAIL_LAN=1 to allow your network).")


def _from_this_computer(request: Request) -> bool:
    client = request.client.host if request.client else ""
    raw_host = (request.headers.get("host") or "").lower()
    host = raw_host.split("]")[0] + "]" if raw_host.startswith("[") else raw_host.rsplit(":", 1)[0]
    return client in ("127.0.0.1", "::1", "testclient") and host in LOCAL_HOSTS


async def _json(request: Request) -> dict:
    try:
        body = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, "invalid JSON") from exc
    if not isinstance(body, dict):
        raise HTTPException(400, "expected an object")
    return body


async def _mail(awaitable):
    """Await a mail operation, turning MailError into a 400 with a readable message."""
    try:
        return await awaitable
    except mail.MailError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/api/mail/accounts")
def mail_accounts(request: Request) -> dict:
    _mail_guard(request)
    return mail.public_accounts()


@app.post("/api/mail/accounts/imap")
async def mail_add_imap(request: Request) -> dict:
    """Connect Gmail (or any IMAP inbox): {label?, address, password, host?, port?}. The sign-in is tested before saving."""
    _mail_guard(request)
    b = await _json(request)
    port = b.get("port") or 993
    if not isinstance(port, int) or not 1 <= port <= 65535:
        raise HTTPException(400, "port must be a number")
    return await _mail(asyncio.to_thread(mail.add_imap, str(b.get("label", "")), str(b.get("address", "")),
                                         str(b.get("password", "")), str(b.get("host") or mail.GMAIL_HOST), port))


@app.post("/api/mail/accounts/outlook/start")
async def mail_outlook_start(request: Request) -> dict:
    """Start the Microsoft device-code sign-in: {label?, clientId?}."""
    _mail_guard(request)
    b = await _json(request)
    return await _mail(mail.start_outlook(str(b.get("label", "")), str(b.get("clientId", ""))))


@app.post("/api/mail/accounts/outlook/poll")
async def mail_outlook_poll(request: Request) -> dict:
    _mail_guard(request)
    b = await _json(request)
    return await _mail(mail.poll_outlook(str(b.get("flowId", ""))))


@app.delete("/api/mail/accounts/{account_id}")
def mail_remove(account_id: str, request: Request) -> dict:
    _mail_guard(request)
    return mail.remove_account(account_id)


@app.get("/api/mail/messages")
async def mail_messages(request: Request, refresh: bool = False) -> dict:
    _mail_guard(request)
    return await mail.list_messages(refresh=refresh)


@app.get("/api/mail/messages/{account_id}/{message_id}")
async def mail_body(account_id: str, message_id: str, request: Request) -> dict:
    _mail_guard(request)
    return await _mail(mail.message_body(account_id, message_id))


@app.post("/api/mail/messages/{account_id}/{message_id}/read")
async def mail_read(account_id: str, message_id: str, request: Request) -> dict:
    _mail_guard(request)
    b = await _json(request)
    return await _mail(mail.set_read(account_id, message_id, bool(b.get("read", True))))


@app.post("/api/mail/messages/{account_id}/{message_id}/archive")
async def mail_archive(account_id: str, message_id: str, request: Request) -> dict:
    _mail_guard(request)
    return await _mail(mail.archive(account_id, message_id))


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


@app.get("/api/chrome/reading-list")
def chrome_reading_list() -> dict:
    """Chrome's Reading List from every local Chrome profile (copied, never modified).

    Only works where the backend runs on the same machine as Chrome; elsewhere it
    reports ``ok: false`` and the page keeps the last import."""
    try:
        return chrome_reading.read_chrome_reading_list()
    except OSError as exc:
        return {"ok": False, "error": f"Couldn't read the Chrome profile: {exc.strerror or exc}", "items": [], "profiles": []}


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
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "unknown API route")  # not the SPA: callers expect JSON
        target = (DIST / path).resolve()
        if path and target.is_file() and DIST.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(DIST / "index.html")
