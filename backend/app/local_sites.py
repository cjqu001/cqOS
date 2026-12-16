"""Serve the user's own static web pages that live in a folder on this machine.

A launcher tile cannot open a ``file://`` page from CQ OS (browsers block it), so
folders listed in ``CQOS_LOCAL_SITES`` are served read-only under
``/api/local/<name>/``. Format: ``name=C:/path/to/folder;other=/srv/site``.
Nothing outside a listed folder is ever served, and the folders are never modified.
"""

from __future__ import annotations

import html
import os
import re
from pathlib import Path
from urllib.parse import quote

NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}$")


def sites(raw: str | None = None) -> dict[str, Path]:
    """Parse ``CQOS_LOCAL_SITES`` into {name: folder}; skips bad names and missing folders."""
    raw = os.environ.get("CQOS_LOCAL_SITES", "") if raw is None else raw
    out: dict[str, Path] = {}
    for part in raw.split(";"):
        name, sep, folder = part.partition("=")
        name, folder = name.strip().lower(), folder.strip().strip('"')
        if not sep or not NAME_RE.match(name) or not folder:
            continue
        p = Path(folder).expanduser()
        if p.is_dir():
            out[name] = p.resolve()
    return out


def resolve(root: Path, path: str) -> Path | None:
    """The file to serve for ``path`` below ``root`` (``index.html`` for folders), or None."""
    if "\\" in path or path.startswith("/") or any(seg in ("..", "") for seg in path.split("/")[:-1]):
        return None
    target = (root / path).resolve() if path else root
    if target != root and root not in target.parents:
        return None
    if target.is_dir():
        target = target / "index.html"
    return target if target.is_file() else None


def folder(root: Path, path: str) -> Path | None:
    """A sub-folder of ``root`` with no ``index.html`` (so it gets a file list), or None."""
    if "\\" in path or path.startswith("/") or any(seg == ".." for seg in path.split("/")) or "//" in path:
        return None
    target = (root / path).resolve() if path else root
    if target != root and root not in target.parents:
        return None
    if target.is_dir() and not (target / "index.html").is_file():
        return target
    return None


def _hidden(name: str) -> bool:
    # Dotfiles and Synology/Windows housekeeping folders.
    return name.startswith((".", "@", "#")) or name in ("Thumbs.db", "desktop.ini")


def listing_html(root: Path, target: Path, title: str) -> str:
    """A plain, read-only file list for a folder: sub-folders first, then files, each a relative link."""
    entries = sorted((e for e in target.iterdir() if not _hidden(e.name)), key=lambda e: (not e.is_dir(), e.name.lower()))
    rel = target.relative_to(root).as_posix()
    parts = [] if rel == "." else rel.split("/")
    crumbs = [f'<a href="{"../" * len(parts) or "./"}">{html.escape(title)}</a>']
    for i, part in enumerate(parts):
        up = "../" * (len(parts) - i - 1) or "./"
        crumbs.append(f'<a href="{up}">{html.escape(part)}</a>')
    rows = []
    for e in entries:
        d = e.is_dir()
        href = quote(e.name) + ("/" if d else "")
        size = "" if d else _size(e)
        rows.append(f'<li class="{"dir" if d else "file"}"><a href="{href}"{"" if d else " target=_blank"}>{"&#128193;" if d else "&#128196;"} {html.escape(e.name)}</a><span>{size}</span></li>')
    return f"""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(parts[-1] if parts else title)}</title>
<style>body{{font:14px system-ui,sans-serif;max-width:980px;margin:24px auto;padding:0 16px;color:#1f2937}}
nav{{font-size:13px;margin-bottom:12px}}nav a{{color:#0f766e}}h1{{font-size:20px;margin:0 0 4px}}p{{color:#6b7280;margin:0 0 14px;font-size:12px}}
input{{width:100%;box-sizing:border-box;padding:8px 12px;border:1px solid #d1d5db;border-radius:999px;margin-bottom:12px;font:inherit}}
ul{{list-style:none;padding:0;margin:0}}li{{display:flex;gap:12px;padding:6px 4px;border-top:1px solid #f0f0f0}}
li a{{flex:1;color:#111827;text-decoration:none;overflow-wrap:anywhere}}li a:hover{{color:#0f766e;text-decoration:underline}}li.dir a{{font-weight:600}}li span{{color:#9ca3af;font-size:12px;white-space:nowrap}}
@media (prefers-color-scheme:dark){{body{{background:#111418;color:#e5e7eb}}li a{{color:#e5e7eb}}li{{border-color:#22262d}}input{{background:#1b2029;color:#e5e7eb;border-color:#374151}}}}</style></head>
<body><nav>{" / ".join(crumbs)}</nav><h1>{html.escape(parts[-1] if parts else title)}</h1><p>{len(entries)} items · read-only</p>
<input type="search" placeholder="Filter this folder…" aria-label="Filter" oninput="for(const li of document.querySelectorAll('li'))li.hidden=!li.textContent.toLowerCase().includes(this.value.toLowerCase())">
<ul>{"".join(rows)}</ul></body></html>"""


def _size(p: Path) -> str:
    try:
        n = float(p.stat().st_size)
    except OSError:
        return ""
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024:
            return f"{n:.0f} {unit}" if unit == "B" else f"{n:.1f} {unit}"
        n /= 1024
    return f"{n:.1f} TB"


BOOK_EXT = (".pdf", ".epub")


def books(root: Path) -> dict:
    """Top-level PDF/EPUB files of a book folder, newest first, for the Books page shelf (names only, nothing copied)."""
    files = []
    for e in root.iterdir():
        if e.is_file() and not _hidden(e.name) and e.suffix.lower() in BOOK_EXT:
            try:
                st = e.stat()
            except OSError:
                continue
            files.append({"name": e.name, "size": st.st_size, "modified": st.st_mtime})
    files.sort(key=lambda f: (-f["modified"], f["name"].lower()))
    return {"files": files, "newest": files[0]["modified"] if files else None}
