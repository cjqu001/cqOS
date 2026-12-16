"""Live mail adapter: Gmail (IMAP + app password) and Outlook (Microsoft Graph).

Gmail and Outlook stay the source of truth. CQ OS reads the inbox on demand,
keeps the message list in memory for a couple of minutes, and fetches a message
body only when you open it. Nothing is copied into the CQ OS database.

* **Gmail** – IMAP over TLS (imap.gmail.com:993) with a Google *app password*
  (Google Account → Security → 2-Step Verification → App passwords). Any other
  IMAP server works the same way with its host and port.
* **Outlook / Microsoft 365** – Microsoft Graph with the OAuth *device code*
  flow: CQ OS shows a short code, you sign in at microsoft.com/devicelogin, and
  the backend keeps the refresh token. It needs the client ID of an app you
  register yourself in Microsoft Entra (public client flows on, delegated
  ``Mail.ReadWrite``). Institutional tenants may require IT consent.

Passwords and tokens live only in the backend's private store (``backend/data``,
git-ignored; the ``mail`` document is never served by ``/api/state``). The API
never returns them.
"""
from __future__ import annotations

import asyncio
import email
import email.header
import email.utils
import imaplib
import os
import re
import secrets
import time
from email.message import Message
from typing import Any

import httpx

from . import storage

DOC = "mail"  # private backend document
GRAPH = "https://graph.microsoft.com/v1.0"
AUTHORITY = "https://login.microsoftonline.com/common/oauth2/v2.0"
SCOPES = "offline_access User.Read Mail.ReadWrite"
LIST_LIMIT = 40
CACHE_SECONDS = 120
SNIPPET_BYTES = 12_000

_cache: dict[str, tuple[float, list[dict]]] = {}
_flows: dict[str, dict] = {}  # device-code sign-ins in progress


class MailError(Exception):
    """A problem worth showing to the user (bad password, expired sign-in…)."""


# --- private store ---------------------------------------------------------------

def _load() -> dict:
    d = storage.get(DOC) or {}
    d.setdefault("accounts", [])
    return d


def _save(d: dict) -> None:
    storage.put(DOC, d)


def graph_client_id() -> str:
    return os.environ.get("MS_GRAPH_CLIENT_ID", "").strip() or str(_load().get("graphClientId") or "")


def public_accounts() -> dict:
    """Accounts without secrets, for the browser."""
    d = _load()
    return {
        "accounts": [{k: a.get(k) for k in ("id", "provider", "label", "address")} for a in d["accounts"]],
        "outlookReady": bool(graph_client_id()),
    }


def _account(account_id: str) -> dict:
    for a in _load()["accounts"]:
        if a["id"] == account_id:
            return a
    raise MailError("That mail account isn’t connected.")


def _upsert(account: dict) -> dict:
    d = _load()
    d["accounts"] = [a for a in d["accounts"] if a["id"] != account["id"]] + [account]
    _save(d)
    _cache.clear()
    return {k: account.get(k) for k in ("id", "provider", "label", "address")}


def remove_account(account_id: str) -> dict:
    d = _load()
    d["accounts"] = [a for a in d["accounts"] if a["id"] != account_id]
    _save(d)
    _cache.clear()
    return public_accounts()


# --- message helpers ---------------------------------------------------------------

def _decode(value: str | None) -> str:
    if not value:
        return ""
    try:
        return str(email.header.make_header(email.header.decode_header(value)))
    except Exception:  # noqa: BLE001
        return value


def _plain_text(msg: Message) -> str:
    """Best text/plain body (falls back to tag-stripped HTML)."""
    html = ""
    for part in msg.walk() if msg.is_multipart() else [msg]:
        if part.get_content_maintype() == "multipart" or part.get("Content-Disposition", "").startswith("attachment"):
            continue
        try:
            payload = part.get_payload(decode=True) or b""
            text = payload.decode(part.get_content_charset() or "utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            continue
        if part.get_content_type() == "text/plain" and text.strip():
            return text
        if part.get_content_type() == "text/html" and not html:
            html = text
    return html_to_text(html)


def html_to_text(html: str) -> str:
    text = re.sub(r"(?is)<(script|style|head).*?</\1>", " ", html)
    text = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</li>|</tr>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    for a, b in (("&nbsp;", " "), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"'), ("&#39;", "'")):
        text = text.replace(a, b)
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    return re.sub(r"\n\s*\n+", "\n\n", text).strip()


def snippet(text: str, n: int = 160) -> str:
    s = re.sub(r"\s+", " ", text).strip()
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def _iso(date_header: str | None) -> str:
    try:
        dt = email.utils.parsedate_to_datetime(date_header or "")
        return dt.isoformat()
    except Exception:  # noqa: BLE001
        return ""


# --- IMAP (Gmail) ------------------------------------------------------------------

GMAIL_HOST = "imap.gmail.com"


def _imap_connect(acc: dict) -> imaplib.IMAP4_SSL:
    imap = acc["imap"]
    try:
        conn = imaplib.IMAP4_SSL(imap["host"], int(imap.get("port", 993)), timeout=20)
        conn.login(imap["user"], imap["password"])
    except imaplib.IMAP4.error as exc:
        raise MailError("Sign-in was refused. For Gmail use an app password, not your normal password.") from exc
    except OSError as exc:
        raise MailError(f"Couldn’t reach {imap['host']}.") from exc
    return conn


def _is_gmail(acc: dict) -> bool:
    return acc["imap"]["host"].lower() == GMAIL_HOST


def _imap_list(acc: dict) -> list[dict]:
    conn = _imap_connect(acc)
    try:
        conn.select("INBOX", readonly=True)
        typ, data = conn.uid("SEARCH", None, "ALL")
        uids = (data[0] or b"").split()[-LIST_LIMIT:][::-1]
        out: list[dict] = []
        gmail = _is_gmail(acc)
        for uid in uids:
            items = "(FLAGS X-GM-MSGID BODY.PEEK[]<0.%d>)" % SNIPPET_BYTES if gmail else "(FLAGS BODY.PEEK[]<0.%d>)" % SNIPPET_BYTES
            typ, parts = conn.uid("FETCH", uid, items)
            if typ != "OK" or not parts or not isinstance(parts[0], tuple):
                continue
            meta, raw = parts[0][0].decode(errors="replace"), parts[0][1]
            msg = email.message_from_bytes(raw)
            gm = re.search(r"X-GM-MSGID (\d+)", meta)
            out.append({
                "id": uid.decode(),
                "accountId": acc["id"],
                "account": acc["label"],
                "from": _decode(msg.get("From")),
                "subject": _decode(msg.get("Subject")) or "(no subject)",
                "snippet": snippet(_plain_text(msg)),
                "received": _iso(msg.get("Date")),
                "unread": "\\Seen" not in meta,
                "priority": "high" if (msg.get("Importance", "").lower() == "high" or msg.get("X-Priority", "").startswith("1")) else "normal",
                "webLink": f"https://mail.google.com/mail/u/0/#all/{int(gm.group(1)):x}" if gm else "",
            })
        return out
    finally:
        try:
            conn.logout()
        except Exception:  # noqa: BLE001
            pass


def _imap_body(acc: dict, uid: str) -> str:
    conn = _imap_connect(acc)
    try:
        conn.select("INBOX", readonly=True)
        typ, parts = conn.uid("FETCH", uid.encode(), "(BODY.PEEK[])")
        if typ != "OK" or not parts or not isinstance(parts[0], tuple):
            raise MailError("That message is no longer in the inbox.")
        return _plain_text(email.message_from_bytes(parts[0][1]))
    finally:
        conn.logout()


def _imap_set(acc: dict, uid: str, *, read: bool | None = None, archive: bool = False) -> None:
    conn = _imap_connect(acc)
    try:
        conn.select("INBOX")
        if read is not None:
            conn.uid("STORE", uid.encode(), "+FLAGS" if read else "-FLAGS", "(\\Seen)")
        if archive:
            if _is_gmail(acc):
                # In Gmail, removing a message from INBOX archives it (it stays in All Mail).
                conn.uid("STORE", uid.encode(), "+FLAGS", "(\\Deleted)")
                conn.expunge()
            else:
                typ, _ = conn.uid("MOVE", uid.encode(), "Archive")
                if typ != "OK":
                    raise MailError("This server has no Archive folder.")
    finally:
        conn.logout()


def add_imap(label: str, address: str, password: str, host: str = GMAIL_HOST, port: int = 993) -> dict:
    address, password, host = address.strip(), password.replace(" ", "").strip(), (host or GMAIL_HOST).strip()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", address):
        raise MailError("Enter the full email address.")
    if not password:
        raise MailError("Enter the app password.")
    acc = {"id": f"imap-{address.lower()}", "provider": "gmail" if host.lower() == GMAIL_HOST else "imap",
           "label": label.strip() or ("Gmail" if host.lower() == GMAIL_HOST else address), "address": address,
           "imap": {"host": host, "port": int(port), "user": address, "password": password}}
    _imap_connect(acc).logout()  # test the sign-in before saving
    return _upsert(acc)


# --- Microsoft Graph (Outlook) -----------------------------------------------------

def _client(**kw: Any) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=20, **kw)


async def start_outlook(label: str, client_id: str = "") -> dict:
    client_id = client_id.strip()
    if client_id:
        if not re.fullmatch(r"[0-9a-fA-F-]{36}", client_id):
            raise MailError("The client ID is the Application (client) ID GUID from Microsoft Entra.")
        if not os.environ.get("MS_GRAPH_CLIENT_ID"):
            d = _load()
            d["graphClientId"] = client_id
            _save(d)
    cid = graph_client_id()
    if not cid:
        raise MailError("Add the Application (client) ID of your Microsoft Entra app first.")
    async with _client() as c:
        r = await c.post(f"{AUTHORITY}/devicecode", data={"client_id": cid, "scope": SCOPES})
    body = r.json()
    if r.status_code != 200:
        raise MailError(body.get("error_description", "Microsoft didn’t start the sign-in.").split("\r\n")[0])
    flow = secrets.token_urlsafe(12)
    _flows[flow] = {"device_code": body["device_code"], "interval": int(body.get("interval", 5)),
                    "expires": time.time() + int(body.get("expires_in", 900)), "label": label.strip()}
    return {"flowId": flow, "userCode": body["user_code"], "verificationUri": body["verification_uri"],
            "expiresIn": int(body.get("expires_in", 900))}


async def poll_outlook(flow_id: str) -> dict:
    flow = _flows.get(flow_id)
    if not flow or time.time() > flow["expires"]:
        _flows.pop(flow_id, None)
        raise MailError("The sign-in code expired. Start again.")
    async with _client() as c:
        r = await c.post(f"{AUTHORITY}/token", data={
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code", "client_id": graph_client_id(), "device_code": flow["device_code"]})
        body = r.json()
        if r.status_code != 200:
            if body.get("error") in ("authorization_pending", "slow_down"):
                return {"status": "pending"}
            _flows.pop(flow_id, None)
            raise MailError(body.get("error_description", "Sign-in failed.").split("\r\n")[0])
        me = (await c.get(f"{GRAPH}/me", headers={"Authorization": f"Bearer {body['access_token']}"})).json()
    _flows.pop(flow_id, None)
    address = me.get("mail") or me.get("userPrincipalName") or "outlook"
    acc = {"id": f"graph-{address.lower()}", "provider": "outlook", "label": flow["label"] or f"Outlook · {address}", "address": address,
           "graph": {"refresh_token": body.get("refresh_token", ""), "access_token": body["access_token"],
                     "expires": time.time() + int(body.get("expires_in", 3600)) - 60}}
    return {"status": "ok", "account": _upsert(acc)}


async def _graph_token(acc: dict) -> str:
    g = acc["graph"]
    if g.get("access_token") and time.time() < g.get("expires", 0):
        return g["access_token"]
    async with _client() as c:
        r = await c.post(f"{AUTHORITY}/token", data={"grant_type": "refresh_token", "client_id": graph_client_id(),
                                                     "refresh_token": g.get("refresh_token", ""), "scope": SCOPES})
    body = r.json()
    if r.status_code != 200:
        raise MailError("Outlook sign-in expired. Remove the account and connect it again.")
    g.update(access_token=body["access_token"], refresh_token=body.get("refresh_token", g.get("refresh_token")),
             expires=time.time() + int(body.get("expires_in", 3600)) - 60)
    d = _load()
    d["accounts"] = [acc if a["id"] == acc["id"] else a for a in d["accounts"]]
    _save(d)
    return g["access_token"]


async def _graph(acc: dict, method: str, path: str, **kw: Any) -> dict:
    token = await _graph_token(acc)
    headers = {"Authorization": f"Bearer {token}", **kw.pop("headers", {})}
    async with _client() as c:
        r = await c.request(method, f"{GRAPH}{path}", headers=headers, **kw)
    if r.status_code >= 400:
        raise MailError(f"Outlook answered {r.status_code}.")
    return r.json() if r.content else {}


def _from_graph(acc: dict, m: dict) -> dict:
    sender = (m.get("from") or {}).get("emailAddress") or {}
    name, addr = sender.get("name") or "", sender.get("address") or ""
    return {
        "id": m["id"], "accountId": acc["id"], "account": acc["label"],
        "from": f"{name} <{addr}>" if name and addr and name != addr else (name or addr),
        "subject": m.get("subject") or "(no subject)", "snippet": snippet(m.get("bodyPreview") or ""),
        "received": m.get("receivedDateTime") or "", "unread": not m.get("isRead", True),
        "priority": "high" if m.get("importance") == "high" else "low" if m.get("importance") == "low" else "normal",
        "webLink": m.get("webLink") or "",
    }


async def _graph_list(acc: dict) -> list[dict]:
    data = await _graph(acc, "GET", "/me/mailFolders/inbox/messages", params={
        "$top": str(LIST_LIMIT), "$orderby": "receivedDateTime desc",
        "$select": "id,subject,from,receivedDateTime,bodyPreview,isRead,importance,webLink"})
    return [_from_graph(acc, m) for m in data.get("value", [])]


# --- public operations ------------------------------------------------------------

async def list_messages(refresh: bool = False) -> dict:
    accounts = _load()["accounts"]
    messages: list[dict] = []
    errors: list[dict] = []

    async def one(acc: dict) -> None:
        hit = _cache.get(acc["id"])
        if hit and not refresh and time.time() - hit[0] < CACHE_SECONDS:
            messages.extend(hit[1])
            return
        try:
            got = await _graph_list(acc) if acc["provider"] == "outlook" else await asyncio.to_thread(_imap_list, acc)
            _cache[acc["id"]] = (time.time(), got)
            messages.extend(got)
        except MailError as exc:
            errors.append({"accountId": acc["id"], "account": acc["label"], "error": str(exc)})
        except Exception as exc:  # noqa: BLE001
            errors.append({"accountId": acc["id"], "account": acc["label"], "error": f"Couldn’t read this inbox ({type(exc).__name__})."})

    await asyncio.gather(*(one(a) for a in accounts))
    messages.sort(key=lambda m: m.get("received") or "", reverse=True)
    return {"messages": messages, "errors": errors}


async def message_body(account_id: str, message_id: str) -> dict:
    acc = _account(account_id)
    if acc["provider"] == "outlook":
        m = await _graph(acc, "GET", f"/me/messages/{message_id}", params={"$select": "body,webLink"},
                         headers={"Prefer": 'outlook.body-content-type="text"'})
        return {"body": (m.get("body") or {}).get("content", ""), "webLink": m.get("webLink", "")}
    return {"body": await asyncio.to_thread(_imap_body, acc, message_id)}


def _forget_cached(account_id: str, message_id: str, *, read: bool | None = None, archived: bool = False) -> None:
    hit = _cache.get(account_id)
    if not hit:
        return
    msgs = [m for m in hit[1] if not (archived and m["id"] == message_id)]
    if read is not None:
        msgs = [{**m, "unread": not read} if m["id"] == message_id else m for m in msgs]
    _cache[account_id] = (hit[0], msgs)


async def set_read(account_id: str, message_id: str, read: bool) -> dict:
    acc = _account(account_id)
    if acc["provider"] == "outlook":
        await _graph(acc, "PATCH", f"/me/messages/{message_id}", json={"isRead": read})
    else:
        await asyncio.to_thread(_imap_set, acc, message_id, read=read)
    _forget_cached(account_id, message_id, read=read)
    return {"ok": True}


async def archive(account_id: str, message_id: str) -> dict:
    acc = _account(account_id)
    if acc["provider"] == "outlook":
        await _graph(acc, "POST", f"/me/messages/{message_id}/move", json={"destinationId": "archive"})
    else:
        await asyncio.to_thread(_imap_set, acc, message_id, archive=True)
    _forget_cached(account_id, message_id, archived=True)
    return {"ok": True}
