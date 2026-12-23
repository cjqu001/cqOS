"""Sign-in for ChatGPT: a small OAuth 2.1 server for one owner (authorization code + PKCE, rotating refresh tokens).

The MCP SDK provides the protocol endpoints; this file keeps the state and shows the approval page.
"""

import html
import json
import secrets
import time
from urllib.parse import urlparse

from mcp.server.auth.provider import (
    AccessToken, AuthorizationCode, AuthorizationParams, AuthorizeError, OAuthAuthorizationServerProvider,
    RefreshToken, RegistrationError, TokenError, construct_redirect_uri,
)
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import HTMLResponse, RedirectResponse, Response

from .config import Config
from .store import Store, sha

ACCESS_S = 3600
REFRESH_S = 90 * 86400
CODE_S = 300
LOGIN_S = 600
REUSE_S = 120  # an old refresh token still works this long, in case the answer with the new one was lost
MAX_CLIENTS = 50
MAX_TRIES = 5  # wrong passwords, for the whole server, per LOCK_S
LOCK_S = 900


class OwnerAuth(OAuthAuthorizationServerProvider[AuthorizationCode, RefreshToken, AccessToken]):
    def __init__(self, config: Config, store: Store, scopes: dict[str, str]):
        self.config, self.store, self.scopes = config, store, scopes
        self.pending: dict[str, dict] = {}
        self.failures: list[float] = []

    # --- stored grants ---
    def _save(self, kind: str, client_id: str, family: str, data: dict, ttl: int) -> str:
        value = secrets.token_urlsafe(32)
        self.store.run("DELETE FROM grants WHERE expires < ?", time.time())
        self.store.run("INSERT INTO grants VALUES (?,?,?,?,?,?)", sha(value), kind, client_id, family, json.dumps(data), time.time() + ttl)
        return value

    def _load(self, kind: str, value: str):
        rows = self.store.run("SELECT * FROM grants WHERE hash=? AND kind=? AND expires>=?", sha(value), kind, time.time())
        return (rows[0], json.loads(rows[0]["data"])) if rows else (None, {})

    # --- clients ---
    def _redirect_ok(self, uri: str) -> bool:
        p = urlparse(uri)
        if p.query or p.fragment or ".." in p.path or "%" in p.path or p.username:
            return False
        return any(uri.startswith(x) if x.endswith("/") else uri == x for x in self.config.redirect_prefixes)

    async def get_client(self, client_id: str) -> OAuthClientInformationFull | None:
        rows = self.store.run("SELECT info FROM clients WHERE id=?", client_id)
        return OAuthClientInformationFull.model_validate_json(rows[0]["info"]) if rows else None

    async def register_client(self, client_info: OAuthClientInformationFull) -> None:
        uris = [str(u) for u in client_info.redirect_uris or []]
        if not uris or not all(self._redirect_ok(u) for u in uris):
            raise RegistrationError("invalid_redirect_uri", "This server only accepts ChatGPT's redirect addresses.")
        # Registration is open to anyone who finds the address, so unused entries are cleared and the total is capped.
        self.store.run("DELETE FROM clients WHERE created < ? AND id NOT IN (SELECT client_id FROM grants)", time.time() - 86400)
        if self.store.run("SELECT COUNT(*) n FROM clients")[0]["n"] >= MAX_CLIENTS:
            raise RegistrationError("invalid_client_metadata", "Too many registrations; try again tomorrow.")
        info = client_info.model_dump_json(exclude_none=True)
        if len(info) > 8000:
            raise RegistrationError("invalid_client_metadata", "Registration is too large.")
        self.store.run("INSERT INTO clients VALUES (?,?,?)", client_info.client_id, info, time.time())

    # --- authorization ---
    async def authorize(self, client: OAuthClientInformationFull, params: AuthorizationParams) -> str:
        if params.resource and params.resource.rstrip("/") not in (self.config.resource, self.config.public_url):
            raise AuthorizeError("invalid_request", "Unknown resource.")
        now = time.time()
        self.pending = {k: v for k, v in self.pending.items() if v["expires"] > now}
        if len(self.pending) >= 100:
            raise AuthorizeError("temporarily_unavailable", "Too many sign-ins are open.")
        ticket = secrets.token_urlsafe(24)
        self.pending[ticket] = {
            "client": client, "params": params, "expires": now + LOGIN_S,
            "scopes": [s for s in (params.scopes or self.scopes) if s in self.scopes],
        }
        return f"{self.config.public_url}/login?ticket={ticket}"

    async def login(self, request: Request) -> Response:
        """The approval page: the owner's password and one tick box per permission."""
        form = await request.form() if request.method == "POST" else {}
        ticket = str(form.get("ticket") or request.query_params.get("ticket") or "")
        p = self.pending.get(ticket)
        if not p or p["expires"] < time.time():
            return _page("<h1>This sign-in has expired</h1><p>Start again from ChatGPT.</p>", 400)
        if request.method == "GET":
            return self._form(ticket, p)
        params: AuthorizationParams = p["params"]
        if form.get("action") == "deny":
            del self.pending[ticket]
            return RedirectResponse(construct_redirect_uri(str(params.redirect_uri), error="access_denied", state=params.state), 303)
        self.failures = [t for t in self.failures if t > time.time() - LOCK_S]
        if len(self.failures) >= MAX_TRIES:
            return self._form(ticket, p, "Too many wrong passwords. Wait 15 minutes.", 429)
        self.failures.append(time.time())  # counted before checking, so parallel guesses can't slip past
        if not await run_in_threadpool(self.store.check_password, str(form.get("password") or "")):
            self._audit(p["client"].client_id, "wrong password")
            return self._form(ticket, p, "Wrong password.", 401)
        self.failures.clear()
        scopes = [s for s in p["scopes"] if form.get(f"scope:{s}")]
        if not scopes:
            return self._form(ticket, p, "Tick at least one permission.", 400)
        if self.pending.pop(ticket, None) is None:
            return _page("<h1>Already used</h1>", 400)
        client_id = p["client"].client_id
        code = self._save("code", client_id, secrets.token_hex(8), {
            "scopes": scopes, "code_challenge": params.code_challenge, "redirect_uri": str(params.redirect_uri),
            "redirect_uri_provided_explicitly": params.redirect_uri_provided_explicitly, "resource": self.config.resource,
        }, CODE_S)
        self._audit(client_id, "connected", {"scopes": scopes})
        return RedirectResponse(construct_redirect_uri(str(params.redirect_uri), code=code, state=params.state), 303)

    def _audit(self, client_id: str, outcome: str, args: dict | None = None) -> None:
        self.store.audit(time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), client_id, "auth", "sign_in", True, outcome, args or {})

    def _form(self, ticket: str, p: dict, error: str = "", status: int = 200) -> Response:
        boxes = "".join(
            f'<label><input type="checkbox" name="scope:{html.escape(s)}" value="1" checked> {html.escape(self.scopes[s])}</label>'
            for s in p["scopes"])
        host = urlparse(str(p["params"].redirect_uri)).netloc
        setup = "" if self.store.has_password() else "<p class=e>No password is set yet. Run the set-password command first.</p>"
        return _page(
            f"<h1>Connect to CQ OS</h1><p>Access will go to an account on <b>{html.escape(host)}</b>. "
            "Continue only if you just started this yourself in your own ChatGPT.</p>"
            f'{setup}{f"<p class=e>{html.escape(error)}</p>" if error else ""}'
            f'<form method="post" action="/login"><input type="hidden" name="ticket" value="{html.escape(ticket)}">{boxes}'
            '<input type="password" name="password" placeholder="CQ OS connection password" aria-label="CQ OS connection password" autocomplete="current-password" autofocus>'
            '<button name="action" value="allow">Allow</button><button name="action" value="deny" formnovalidate class="s">Cancel</button></form>', status)

    async def load_authorization_code(self, client: OAuthClientInformationFull, authorization_code: str) -> AuthorizationCode | None:
        row, d = self._load("code", authorization_code)
        return AuthorizationCode(code=authorization_code, client_id=row["client_id"], expires_at=row["expires"], **d) if row else None

    async def exchange_authorization_code(self, client: OAuthClientInformationFull, authorization_code: AuthorizationCode) -> OAuthToken:
        rows = self.store.run("DELETE FROM grants WHERE hash=? AND kind='code' RETURNING family", sha(authorization_code.code))
        if not rows:
            raise TokenError("invalid_grant", "The code was already used.")
        return self._issue(client.client_id, rows[0]["family"], authorization_code.scopes)

    def _issue(self, client_id: str | None, family: str, scopes: list[str]) -> OAuthToken:
        data = {"scopes": scopes, "resource": self.config.resource}
        return OAuthToken(
            access_token=self._save("access", client_id or "", family, data, ACCESS_S),
            refresh_token=self._save("refresh", client_id or "", family, data, REFRESH_S),
            expires_in=ACCESS_S, scope=" ".join(scopes),
        )

    async def load_refresh_token(self, client: OAuthClientInformationFull, refresh_token: str) -> RefreshToken | None:
        row, d = self._load("refresh", refresh_token)
        return RefreshToken(token=refresh_token, client_id=row["client_id"], scopes=d["scopes"], expires_at=int(row["expires"])) if row else None

    async def exchange_refresh_token(self, client: OAuthClientInformationFull, refresh_token: RefreshToken, scopes: list[str]) -> OAuthToken:
        old = self.store.run("UPDATE grants SET expires=MIN(expires, ?) WHERE hash=? RETURNING family", time.time() + REUSE_S, sha(refresh_token.token))
        if not old:
            raise TokenError("invalid_grant", "The refresh token is no longer valid.")
        return self._issue(client.client_id, old[0]["family"], scopes)

    async def load_access_token(self, token: str) -> AccessToken | None:
        row, d = self._load("access", token)
        if not row or d["resource"] != self.config.resource:
            return None
        return AccessToken(token=token, client_id=row["client_id"], scopes=d["scopes"], expires_at=int(row["expires"]), resource=d["resource"])

    async def revoke_token(self, token: AccessToken | RefreshToken) -> None:
        self.store.run("DELETE FROM grants WHERE family IN (SELECT family FROM grants WHERE hash=?)", sha(token.token))


def _page(body: str, status: int = 200) -> HTMLResponse:
    style = ("body{font:16px system-ui;max-width:420px;margin:8vh auto;padding:0 20px;color:#1c2321}label{display:block;margin:10px 0}"
             "input[type=password]{width:100%;box-sizing:border-box;padding:10px;font-size:16px;margin:12px 0}"
             "button{padding:10px 18px;font-size:16px;margin-right:8px;background:#0f766e;color:#fff;border:0;border-radius:6px}.s{background:#5b6663}.e{color:#b42318}")
    # No form-action rule: browsers apply it to the redirect back to ChatGPT too, which would block signing in.
    return HTMLResponse(
        f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
        f"<title>Connect to CQ OS</title><style>{style}</style>{body}</html>", status,
        {"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
         "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY"})
