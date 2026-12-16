"""Show one of the user's own web apps inside CQ OS.

Many self-hosted apps send ``X-Frame-Options: SAMEORIGIN``, so a page on another
port cannot frame them. For apps the user marked "Embedded widget" in the
launcher, the backend fetches pages under ``/api/embed/<app id>/...`` (same
origin as CQ OS) and passes them through unchanged, except that the framing
header now allows CQ OS itself. Only GET, only below the app's own URL, only to
apps in the user's registry. The app is never modified.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urljoin, urlparse

# Response headers worth passing through; everything else (cookies, framing, CSP) is dropped.
PASS_HEADERS = ("content-type", "cache-control", "etag", "last-modified", "content-language")


def app_base(apps: Any, app_id: str) -> str | None:
    """The app's URL as a directory ("http://host:8088/") if it is in the registry, marked embed, and http(s)."""
    if not isinstance(apps, list):
        return None
    for a in apps:
        if isinstance(a, dict) and a.get("id") == app_id and a.get("embed") and isinstance(a.get("url"), str):
            u = urlparse(a["url"])
            if u.scheme not in ("http", "https") or not u.netloc:
                return None
            path = u.path if u.path.endswith("/") else (u.path.rsplit("/", 1)[0] + "/" if "." in u.path.rsplit("/", 1)[-1] else u.path + "/")
            return f"{u.scheme}://{u.netloc}{path or '/'}"
    return None


def target_url(base: str, path: str, query: str = "") -> str | None:
    """Resolve a requested path below the app's base. None if it would leave it."""
    if any(seg == ".." for seg in path.split("/")) or "\\" in path or path.startswith("/"):
        return None
    url = urljoin(base, path)
    if not url.startswith(base):
        return None
    return f"{url}?{query}" if query else url


def stays_inside(base: str, final_url: str) -> bool:
    """After redirects, the page must still be the same app."""
    return str(final_url).startswith(base)


def response_headers(upstream: dict[str, str]) -> dict[str, str]:
    out = {k: v for k, v in upstream.items() if k.lower() in PASS_HEADERS}
    out["X-Frame-Options"] = "SAMEORIGIN"
    out["X-Content-Type-Options"] = "nosniff"
    return out
