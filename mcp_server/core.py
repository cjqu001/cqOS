"""The module system. A module declares tools; this file adds permissions, auditing and error handling to each.

Every tool runs in a worker thread as a plain function. Writes run one at a time, so two retries of the
same request can't both pass the duplicate check.
"""

import functools
import inspect
import logging
import threading
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

import anyio.to_thread
import httpx
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.types import ToolAnnotations

from .config import Config
from .store import Store

log = logging.getLogger("cqos.mcp")


class UserError(Exception):
    """A problem the person can fix; the text is shown to ChatGPT."""


@dataclass
class ToolSpec:
    fn: Callable[..., dict]
    write: bool
    destructive: bool
    idempotent: bool


@dataclass
class Module:
    """One independent area (tasks, habits, …). ``name`` also names its permissions: name.read and name.write."""

    name: str
    title: str
    description: str
    writable: bool = True
    tools: list[ToolSpec] = field(default_factory=list)
    # Optional: this module's part of the combined daily tools. (ctx, first_day, last_day) -> dict
    # with "done" and "total" counts plus anything worth showing. See MCP_MODULES.md.
    daily: Callable[["Context", date, date], dict] | None = None

    def tool(self, *, write: bool = False, destructive: bool = False, idempotent: bool = False):
        def add(fn: Callable[..., dict]) -> Callable[..., dict]:
            self.tools.append(ToolSpec(fn, write, destructive, idempotent or not write))
            return fn
        return add

    @property
    def scopes(self) -> dict[str, str]:
        out = {f"{self.name}.read": f"See {self.description}"}
        if self.writable:
            out[f"{self.name}.write"] = f"Add and change {self.description}"
        return out


@dataclass
class Context:
    """What a module's tools can use. Clients are created in server.py and looked up by name."""

    config: Config
    store: Store
    clients: dict[str, Any] = field(default_factory=dict)
    modules: dict[str, Module] = field(default_factory=dict)
    clock: Callable[[], datetime] = lambda: datetime.now(timezone.utc)
    write_lock: threading.RLock = field(default_factory=threading.RLock)

    def now(self) -> datetime:
        return self.clock().astimezone(ZoneInfo(self.config.timezone))

    def today(self) -> date:
        return self.now().date()

    def allowed(self, scope: str) -> bool:
        token = get_access_token()
        return token is not None and scope in token.scopes

    def confirm(self, code: str | None, action: str, summary: str) -> dict | None:
        """None when ``code`` confirms exactly this action; otherwise the answer that asks for confirmation."""
        if code and self.store.confirmed(code.strip(), action):
            return None
        return {
            "status": "confirmation_required",
            "summary": summary,
            "confirmation_code": self.store.ask(action),
            "next": "Nothing has changed. Tell the user the summary and ask. Only after they say yes, "
                    "call this tool again with the same values and this confirmation_code.",
        }


def parse_day(value: str | None, today: date, *, future: bool = True) -> date:
    text = (value or "today").strip().lower()
    if text in ("today", "yesterday", "tomorrow"):
        d = today + timedelta(days={"yesterday": -1, "today": 0, "tomorrow": 1}[text])
    else:
        try:
            d = date.fromisoformat(text)
        except ValueError:
            raise UserError("Dates must be YYYY-MM-DD, today, yesterday or tomorrow.") from None
    if not future and d > today:
        raise UserError(f"{d} is in the future. Today is {today}.")
    return d


def match(items: list[dict], wanted: str | int, what: str, name: str = "name") -> dict:
    """Find one item by id or by spoken name. Never guesses between two."""
    text = str(wanted).strip()
    for i in items:
        if str(i["id"]) == text:
            return i
    fold = text.casefold()
    if not fold:
        raise UserError(f"Say which {what}.")
    words = set(fold.split())
    for test in (
        lambda n: n == fold,
        lambda n: fold in n,
        lambda n: words <= set(n.split()),
        lambda n: n in fold,
    ):
        hits = [i for i in items if i[name].strip() and test(i[name].casefold())]
        if len(hits) == 1:
            return hits[0]
        if hits:
            names = "; ".join(f"{h[name]} (id {h['id']})" for h in hits[:8])
            raise UserError(f"More than one {what} matches “{text}”: {names}. Ask which one.")
    names = ", ".join(i[name] for i in items[:40])
    raise UserError(f"No {what} matches “{text}”." + (f" There are: {names}." if what != "task" else " Try search_tasks."))


def install(server: FastMCP, ctx: Context, modules: list[Module]) -> None:
    for m in modules:
        ctx.modules[m.name] = m
        for spec in m.tools:
            if spec.write and (m.name in ctx.config.read_only or not m.writable):
                continue
            _add(server, ctx, m, spec)


def _add(server: FastMCP, ctx: Context, module: Module, spec: ToolSpec) -> None:
    tool = spec.fn.__name__
    scope = f"{module.name}.{'write' if spec.write else 'read'}"

    @functools.wraps(spec.fn)
    async def run(**kwargs: Any) -> dict[str, Any]:
        token = get_access_token()
        client = token.client_id if token else ""

        def audit(outcome: str, detail: str = "") -> None:
            ctx.store.audit(ctx.now().isoformat(timespec="seconds"), client, module.name, tool, spec.write, outcome, kwargs, detail)

        if token is None or scope not in token.scopes:
            audit("denied", f"needs {scope}")
            raise ToolError(f"This connection doesn't have the “{scope}” permission. Reconnect CQ OS in ChatGPT and allow it.")

        def call() -> dict:
            if spec.write:
                with ctx.write_lock:
                    return spec.fn(ctx, **kwargs)
            return spec.fn(ctx, **kwargs)

        try:
            out = await anyio.to_thread.run_sync(call)
        except UserError as exc:
            audit("refused", str(exc))
            raise ToolError(str(exc)) from None
        except httpx.HTTPError as exc:
            audit("error", type(exc).__name__)
            hint = " The change may or may not have been saved, so check before trying again." if spec.write else ""
            raise ToolError(f"The app behind {module.title} didn't answer ({type(exc).__name__}).{hint}") from None
        except Exception as exc:  # noqa: BLE001 - internals stay in the server log
            log.exception("%s failed", tool)
            audit("error", type(exc).__name__)
            raise ToolError("Something went wrong inside the CQ OS server; its log has the details.") from None
        audit(str(out.get("status", "ok")))
        return out

    # Hide the ctx parameter: ChatGPT sees only the tool's own arguments.
    sig = inspect.signature(spec.fn)
    run.__signature__ = sig.replace(parameters=list(sig.parameters.values())[1:], return_annotation=dict[str, Any])  # type: ignore[attr-defined]
    del run.__wrapped__  # type: ignore[attr-defined]
    server.tool(
        name=tool,
        description=inspect.getdoc(spec.fn),
        annotations=ToolAnnotations(
            title=tool.replace("_", " ").capitalize(), readOnlyHint=not spec.write,
            destructiveHint=spec.destructive, idempotentHint=spec.idempotent, openWorldHint=False,
        ),
        meta={"securitySchemes": [{"type": "oauth2", "scopes": [scope]}]},
    )(run)
