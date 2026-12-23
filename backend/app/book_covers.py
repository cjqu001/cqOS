"""Cover images for book files, made on this machine.

PDF: the first page, rendered with pdfium (pypdfium2), unless it is only a page of text (``plain_page``). EPUB: the cover image the book names in its package file.
Each cover is a small JPEG cached in backend/data/covers (git-ignored), keyed by the file's path, size and
modification time, so a book is read once. The book files are only read, never changed. No network, no AI.

Books that are only links (e.g. ClinicalKey) can look their cover up on Open Library by title (``lookup``):
only the title (and author, if known) is sent, once per book; the answer, cover or none, is cached on disk.
Set CQOS_COVER_LOOKUP=0 to turn this off.
"""

from __future__ import annotations

import hashlib
import io
import os
import posixpath
import re
import threading
import time
import unicodedata
import zipfile
from pathlib import Path

import httpx

try:
    import pypdfium2 as pdfium
except ImportError:  # optional: without it, the Books page draws covers from the title
    pdfium = None
try:
    from PIL import Image
except ImportError:
    Image = None

WIDTH = 360  # px; covers show at up to ~180 CSS px, so this is sharp on 2x screens
_ROOT = Path(__file__).resolve().parents[2]
_pdf_lock = threading.Lock()  # pdfium is not thread-safe


def available() -> bool:
    return pdfium is not None and Image is not None


def cache_dir() -> Path:
    return Path(os.environ.get("CQOS_COVER_CACHE", _ROOT / "backend" / "data" / "covers"))


def cover(file: Path) -> bytes | None:
    """JPEG bytes of the cover for ``file`` (cached), or None when the book has no usable cover."""
    st = file.stat()
    key = hashlib.sha1(f"{file}|{st.st_size}|{st.st_mtime_ns}|{WIDTH}".encode()).hexdigest()
    cache = cache_dir()
    jpg, miss = cache / f"{key}.jpg", cache / f"{key}.none"
    if jpg.is_file():
        data = jpg.read_bytes()
        # Covers cached before plain pages were left out are checked here once, then remembered as "none".
        if file.suffix.lower() != ".pdf" or not plain_page(Image.open(io.BytesIO(data))):
            return data
        miss.touch()
        jpg.unlink(missing_ok=True)
    if miss.is_file():
        return None
    try:
        data = _render(file)
    except Exception:  # a broken or encrypted file: remember it and fall back to the drawn cover
        data = None
    cache.mkdir(parents=True, exist_ok=True)
    if data is None:
        miss.touch()
        return None
    tmp = jpg.with_suffix(".tmp")
    tmp.write_bytes(data)
    tmp.replace(jpg)
    return data


def _render(file: Path) -> bytes | None:
    ext = file.suffix.lower()
    if ext == ".pdf":
        return _pdf_cover(file)
    if ext == ".epub":
        return _epub_cover(file)
    return None


def _jpeg(img) -> bytes:
    img = img.convert("RGB")
    if img.width > WIDTH:
        img = img.resize((WIDTH, round(img.height * WIDTH / img.width)), Image.LANCZOS)
    out = io.BytesIO()
    img.save(out, "JPEG", quality=82, optimize=True)
    return out.getvalue()


def plain_page(img) -> bool:
    """True when a PDF's first page is not a cover: a sideways page (a table), or white paper with only small print.

    The Books page then draws a cover from the title, which reads better than a blank-looking white page. White covers
    with colour or large type ("The ONE Thing") are kept.
    """
    if img.width > img.height * 0.95:
        return True
    rgb = img.convert("RGB")
    small = rgb.resize((60, 90), Image.BOX).tobytes()
    cells = [small[i:i + 3] for i in range(0, len(small), 3)]
    white = sum(min(c) > 232 for c in cells) / len(cells)
    colour = sum(max(c) - min(c) > 40 for c in cells) / len(cells)
    # Averaged into coarse blocks, lines of text turn light grey; only big letters and pictures stay dark.
    blocks = rgb.convert("L").resize((24, 36), Image.BOX).tobytes()
    heavy = sum(v < 120 for v in blocks) / len(blocks)
    return white > 0.5 and colour < 0.05 and heavy < 0.035


def _pdf_cover(file: Path) -> bytes | None:
    with _pdf_lock:
        pdf = pdfium.PdfDocument(str(file))
        try:
            if len(pdf) == 0:
                return None
            page = pdf[0]
            width = page.get_width() or WIDTH
            img = page.render(scale=WIDTH / width).to_pil()
            page.close()
        finally:
            pdf.close()
    return None if plain_page(img) else _jpeg(img)


def epub_cover_path(names: list[str], read) -> str | None:
    """Path of the cover image inside an EPUB: the package's cover-image item, its <meta name="cover">, or a file named cover."""
    try:
        container = read("META-INF/container.xml").decode("utf-8", "replace")
        opf = re.search(r'full-path="([^"]+)"', container).group(1)
        pkg = read(opf).decode("utf-8", "replace")
    except (KeyError, AttributeError):
        opf, pkg = "", ""
    items = {}
    for tag in re.findall(r"<(?:\w+:)?item\b[^>]*>", pkg):
        attrs = dict(re.findall(r'([\w:-]+)="([^"]*)"', tag))
        if "href" in attrs:
            items[attrs.get("id", "")] = attrs
    href = next((a["href"] for a in items.values() if "cover-image" in a.get("properties", "").split()), None)
    if href is None:
        m = re.search(r'<meta\b[^>]*name="cover"[^>]*content="([^"]+)"', pkg) or re.search(r'<meta\b[^>]*content="([^"]+)"[^>]*name="cover"', pkg)
        if m and m.group(1) in items and items[m.group(1)].get("media-type", "").startswith("image/"):
            href = items[m.group(1)]["href"]
    if href is not None:
        path = posixpath.normpath(posixpath.join(posixpath.dirname(opf), href))
        if path in names:
            return path
    return next((n for n in names if re.search(r"cover[^/]*\.(jpe?g|png|gif|webp)$", n, re.IGNORECASE)), None)


def _epub_cover(file: Path) -> bytes | None:
    with zipfile.ZipFile(file) as z:
        path = epub_cover_path(z.namelist(), z.read)
        if path is None:
            return None
        return _jpeg(Image.open(io.BytesIO(z.read(path))))


# ---------- Open Library lookup for books that are only links ----------

OL_SEARCH = "https://openlibrary.org/search.json"
OL_COVER = "https://covers.openlibrary.org/b/id/{}-L.jpg"
MISS_DAYS = 30  # retry a book with no cover after a month (Open Library grows)
_ol_lock = threading.Lock()  # one request at a time: polite to a free service


def lookup_enabled() -> bool:
    return os.environ.get("CQOS_COVER_LOOKUP", "1") != "0" and Image is not None


def norm_title(title: str) -> str:
    """"Ferri's Clinical Advisor 2027" -> "ferris clinical advisor": no years, accents, punctuation or subtitle in brackets."""
    t = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode().lower()
    t = re.sub(r"\(.*?\)", " ", t)
    t = re.sub(r"\b(19|20)\d{2}\b", " ", t)
    t = re.sub(r"['’]", "", t)
    t = re.sub(r"[^a-z0-9]+", " ", t)
    return " ".join(t.split())


_DEGREES = {"md", "mb", "ms", "mbbs", "phd", "do", "dds", "facp", "frcp", "mph", "rn", "jr", "sr", "ii", "iii"}


def _surname(name: str) -> str:
    parts = [p for p in norm_title(name).split() if p not in _DEGREES]
    return parts[-1] if parts else ""


def _main(title: str) -> str:
    return norm_title(title.split(":")[0])


def _same_book(want: str, doc: dict) -> bool:
    """Our main title equals theirs, or is theirs with the author's name in front ("Swartz Textbook of …", "McGee's …")."""
    theirs = _main(str(doc.get("title", "")))
    if not theirs:
        return False
    if want == theirs:
        return True
    if want.endswith(" " + theirs):
        prefix = want[: -len(theirs) - 1]
        return any(_surname(a) in (prefix, prefix.rstrip("s")) for a in doc.get("author_name") or [])
    return False


def pick_cover(title: str, docs: list[dict], author: str | None = None) -> int | None:
    """Open Library cover id for ``title``, or None when no result is the same book or the title is ambiguous.

    Only results with the same main title (before ":", ignoring years and punctuation) count. A short, generic
    title ("Diagnostic Ultrasound") whose results are by different authors needs the book's author to choose;
    named or long titles ("Ferri's Clinical Advisor") are distinctive enough. Among the matches, the edition whose
    title has our year wins, else the newest edition with a cover.
    """
    want = _main(title)
    year = re.search(r"\b(19|20)\d{2}\b", title)
    same = [d for d in docs if d.get("cover_i") and want and _same_book(want, d)]
    if author:
        mine = _surname(author)
        same = [d for d in same if any(_surname(a) == mine for a in d.get("author_name") or [])]
    else:
        distinctive = bool(re.search(r"['’]s\b", title.split(":")[0])) or len(want.split()) >= 4
        authors = {_surname((d.get("author_name") or [""])[0]) for d in same} - {""}
        if len(authors) > 1 and not distinctive:
            return None
    if not same:
        return None
    if year:
        exact = [d for d in same if year.group(0) in str(d.get("title", ""))]
        if exact:
            return exact[0]["cover_i"]
    return max(same, key=lambda d: d.get("first_publish_year") or 0)["cover_i"]


def lookup(title: str, author: str | None = None) -> bytes | None:
    """JPEG cover for a book known only by title (cached, including "no cover"), or None."""
    key = hashlib.sha1(f"ol|{norm_title(title)}|{_surname(author or '')}|{WIDTH}".encode()).hexdigest()
    cache = cache_dir()
    jpg, miss = cache / f"{key}.jpg", cache / f"{key}.none"
    if jpg.is_file():
        return jpg.read_bytes()
    if miss.is_file() and time.time() - miss.stat().st_mtime < MISS_DAYS * 86400:
        return None
    with _ol_lock:
        with httpx.Client(timeout=10.0, follow_redirects=True, headers={"User-Agent": "CQ-OS book covers (self-hosted)"}) as client:
            q = re.sub(r"\b(19|20)\d{2}\b", " ", title.split(":")[0]).strip()
            cover_id = None
            # By title first; then a general search, which also finds "Swartz Textbook of …" via the author.
            for field in ("title", "q"):
                r = client.get(OL_SEARCH, params={field: q, "limit": 20, "fields": "title,cover_i,author_name,first_publish_year"})
                r.raise_for_status()
                cover_id = pick_cover(title, r.json().get("docs", []), author)
                if cover_id:
                    break
            data = None
            if cover_id:
                img = client.get(OL_COVER.format(cover_id), params={"default": "false"})
                if img.status_code == 200 and img.headers.get("content-type", "").startswith("image/"):
                    data = _jpeg(Image.open(io.BytesIO(img.content)))
    cache.mkdir(parents=True, exist_ok=True)
    if data is None:
        miss.touch()
        return None
    tmp = jpg.with_suffix(".tmp")
    tmp.write_bytes(data)
    tmp.replace(jpg)
    return data
