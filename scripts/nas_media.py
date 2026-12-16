#!/usr/bin/env python3
"""Index, analyze and sort the photos and videos on the NAS.

Commands (run `python scripts/nas_media.py <cmd> -h` for options):
  scan   ROOT        read every file's capture date, camera, size, GPS, duration and hash into a local SQLite index
  report             summary: counts by year/kind/camera, duplicates, live photos, undated files, misplaced files
  query              filter the index (by date, kind, camera, extension, duplicates, GPS...) and print/CSV the matches
  sort   ROOT        move files into ROOT/YYYY/YYYY-MM/YYYY-MM-DD_HHMMSS_<name> (dry run unless --apply)
  tidy   ROOT        rename to house style: no spaces, upper-case extensions (dry run unless --apply)
  purge-duplicates ROOT  delete files in ROOT/_duplicates that have a verified identical copy (dry run unless --apply)
  undo   JOURNAL     reverse a sort run from its journal CSV (dry run unless --apply)

Safety: only purge-duplicates deletes anything. Duplicates are moved to ROOT/_duplicates/, undated files stay where they are,
sort is a dry run by default and every real move is journaled so `undo` can put it back.

Dependencies: Python 3.9+ and Pillow. Optional: pillow-heif (better HEIC reading; a built-in fallback covers iPhone
HEIC), ffprobe on PATH (video dates, duration, size).
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

try:
    from PIL import Image, ExifTags  # noqa: F401
except ImportError:  # pragma: no cover
    Image = None
try:
    import pillow_heif  # type: ignore

    pillow_heif.register_heif_opener()
    HAVE_HEIF = True
except ImportError:
    HAVE_HEIF = False

# --------------------------------------------------------------------------------------------- classification

PHOTO_EXT = {".jpg", ".jpeg", ".heic", ".heif", ".png", ".gif", ".webp", ".tif", ".tiff", ".bmp",
             ".dng", ".cr2", ".cr3", ".nef", ".arw", ".orf", ".rw2", ".raf"}
VIDEO_EXT = {".mov", ".mp4", ".m4v", ".avi", ".mkv", ".3gp", ".mts", ".m2ts", ".wmv", ".webm", ".mpg", ".mpeg"}
SIDECAR_EXT = {".aae", ".xmp"}
JUNK_NAMES = {"thumbs.db", "desktop.ini", ".ds_store", "picasa.ini", "zbthumbnail.info"}
DEFAULT_EXCLUDES = {"_archive", "_duplicates", "@eaDir", "#recycle", "@Recycle", ".@__thumb", "$RECYCLE.BIN"}
PREFIX_RE = re.compile(r"^\d{4}-\d{2}-\d{2}_\d{6}_")
MONTH_DIR_RE = re.compile(r"^(\d{4})-(\d{2})$")
DEFAULT_DB = Path.home() / ".nas-media" / "media.sqlite"


def kind_of(path: Path) -> str:
    name, ext = path.name.lower(), path.suffix.lower()
    if name in JUNK_NAMES or name.startswith("._"):
        return "junk"
    if ext in PHOTO_EXT:
        return "photo"
    if ext in VIDEO_EXT:
        return "video"
    if ext in SIDECAR_EXT:
        return "sidecar"
    return "other"


# --------------------------------------------------------------------------------------------- metadata

@dataclass
class Meta:
    taken: datetime | None = None
    source: str = ""          # exif | video | xmp | filename | mtime
    make: str | None = None
    model: str | None = None
    width: int | None = None
    height: int | None = None
    duration: float | None = None
    lat: float | None = None
    lon: float | None = None
    screenshot: bool = False
    extra: dict = field(default_factory=dict)


def parse_exif_dt(value) -> datetime | None:
    if not value:
        return None
    s = str(value).strip().replace("\x00", "")
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d %H:%M"):
        try:
            dt = datetime.strptime(s[:19] if "%S" in fmt else s[:16], fmt)
            return dt if 1990 <= dt.year <= datetime.now().year + 1 else None
        except ValueError:
            continue
    return None


def _ratio(v) -> float:
    try:
        return float(v)
    except (TypeError, ValueError, ZeroDivisionError):
        try:
            return v[0] / v[1]
        except Exception:
            return 0.0


def _gps(gps: dict) -> tuple[float | None, float | None]:
    try:
        lat = sum(_ratio(x) / 60 ** i for i, x in enumerate(gps[2]))
        lon = sum(_ratio(x) / 60 ** i for i, x in enumerate(gps[4]))
        if str(gps.get(1, "N")).upper().startswith("S"):
            lat = -lat
        if str(gps.get(3, "E")).upper().startswith("W"):
            lon = -lon
        if lat == 0 and lon == 0:
            return None, None
        return round(lat, 6), round(lon, 6)
    except Exception:
        return None, None


def apply_exif(exif, m: Meta) -> None:
    """Fill Meta from a PIL Image.Exif object."""
    if exif is None:
        return
    sub = {}
    try:
        sub = exif.get_ifd(0x8769)  # Exif IFD
    except Exception:
        pass
    dt = parse_exif_dt(sub.get(0x9003) or sub.get(0x9004) or exif.get(0x0132))
    if dt:
        m.taken, m.source = dt, "exif"
    m.make = (str(exif.get(0x010F) or "").strip("\x00 ") or None)
    m.model = (str(exif.get(0x0110) or "").strip("\x00 ") or None)
    m.width = m.width or sub.get(0xA002)
    m.height = m.height or sub.get(0xA003)
    comment = sub.get(0x9286)
    if comment and b"screenshot" in (comment if isinstance(comment, bytes) else str(comment).encode()).lower():
        m.screenshot = True
    try:
        gps = exif.get_ifd(0x8825)
        if gps:
            m.lat, m.lon = _gps(gps)
    except Exception:
        pass


XMP_DATE_RE = re.compile(
    rb"(?:exif:DateTimeOriginal|photoshop:DateCreated|xmp:CreateDate)\s*(?:=\s*\"|>)\s*(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)")


def scan_head_for_metadata(path: Path, m: Meta, head_bytes: int = 256 * 1024) -> None:
    """Fallback for HEIC without pillow-heif, PNG screenshots, etc.: find an embedded Exif blob or XMP date."""
    try:
        with open(path, "rb") as f:
            head = f.read(head_bytes)
    except OSError:
        return
    if m.taken is None and Image is not None:
        start = 0
        while True:
            i = head.find(b"Exif\x00\x00", start)
            if i < 0:
                break
            tiff = head[i + 6:i + 10]
            if tiff in (b"MM\x00*", b"II*\x00"):
                try:
                    ex = Image.Exif()
                    ex.load(head[i:])
                    apply_exif(ex, m)
                except Exception:
                    pass
                if m.taken:
                    break
            start = i + 6
    if m.taken is None:
        mt = XMP_DATE_RE.search(head)
        if mt:
            try:
                dt = datetime.fromisoformat(mt.group(1).decode())
                m.taken, m.source = dt, "xmp"
            except ValueError:
                pass
    if b"Screenshot" in head[:200_000] and (b"UserComment" in head or b"exif:UserComment" in head):
        m.screenshot = True


def read_image(path: Path, m: Meta) -> None:
    ext = path.suffix.lower()
    if Image is not None and (ext not in {".heic", ".heif"} or HAVE_HEIF):
        try:
            with Image.open(path) as im:
                m.width, m.height = im.size
                apply_exif(im.getexif(), m)
        except Exception:
            pass
    if m.taken is None or ext in {".heic", ".heif"} and not m.make:
        scan_head_for_metadata(path, m)


FFPROBE = shutil.which("ffprobe")
ISO6709_RE = re.compile(r"([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)")


def read_video(path: Path, m: Meta) -> None:
    if not FFPROBE:
        return
    try:
        out = subprocess.run([FFPROBE, "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams",
                              str(path)], capture_output=True, timeout=60, check=False).stdout
        info = json.loads(out or b"{}")
    except Exception:
        return
    fmt = info.get("format", {})
    tags = {k.lower(): v for k, v in (fmt.get("tags") or {}).items()}
    for s in info.get("streams", []):
        if s.get("codec_type") == "video" and not m.width:
            m.width, m.height = s.get("width"), s.get("height")
            for k, v in (s.get("tags") or {}).items():
                tags.setdefault(k.lower(), v)
    try:
        m.duration = round(float(fmt.get("duration")), 2)
    except (TypeError, ValueError):
        pass
    apple = tags.get("com.apple.quicktime.creationdate")
    utc = tags.get("creation_time")
    dt = None
    if apple:  # local wall time with offset, e.g. 2026-08-01T13:52:30-0400
        try:
            dt = datetime.strptime(apple[:19], "%Y-%m-%dT%H:%M:%S")
        except ValueError:
            dt = None
    if dt is None and utc:
        try:
            dt = datetime.fromisoformat(re.sub(r"\.\d+", "", utc.replace("Z", "+00:00")))
            dt = dt.astimezone().replace(tzinfo=None) if dt.tzinfo else dt
        except ValueError:
            dt = None
    if dt and 1990 <= dt.year <= datetime.now().year + 1 and not (dt.year == 1970 or dt.year == 1904):
        m.taken, m.source = dt, "video"
    m.make = tags.get("com.apple.quicktime.make") or tags.get("make") or m.make
    m.model = tags.get("com.apple.quicktime.model") or tags.get("model") or m.model
    loc = tags.get("com.apple.quicktime.location.iso6709") or tags.get("location")
    if loc:
        g = ISO6709_RE.match(loc)
        if g:
            m.lat, m.lon = float(g.group(1)), float(g.group(2))


FILENAME_DT_RES = [
    # 2026-08-01_135230_, IMG_20260801_135230, PXL_20260801_135230123, Screenshot 2026-08-01 at 13.52.30
    re.compile(r"(?<!\d)((?:19|20)\d{2})[-_.]?(\d{2})[-_.]?(\d{2})[ _T-]?(?:at )?(\d{2})[.:_-]?(\d{2})[.:_-]?(\d{2})"),
    # IMG-20260801-WA0001 (WhatsApp), 2026-08-01
    re.compile(r"(?<!\d)((?:19|20)\d{2})-?(\d{2})-?(\d{2})(?!\d)"),
]


def date_from_name(name: str) -> datetime | None:
    for rx in FILENAME_DT_RES:
        for g in rx.finditer(name):
            try:
                dt = datetime(*map(int, g.groups()))
            except ValueError:
                continue
            if 1990 <= dt.year <= datetime.now().year + 1:
                return dt
    return None


def extract(path: Path) -> Meta:
    m = Meta()
    k = kind_of(path)
    if k == "photo":
        read_image(path, m)
    elif k == "video":
        read_video(path, m)
    if m.taken is None:
        dt = date_from_name(path.name)
        if dt:
            m.taken, m.source = dt, "filename"
    if k == "photo" and not m.screenshot:
        low = path.name.lower()
        if "screenshot" in low or "screen shot" in low or (path.suffix.lower() == ".png" and not m.make):
            m.screenshot = True
    return m


# --------------------------------------------------------------------------------------------- index (SQLite)

SCHEMA = """
CREATE TABLE IF NOT EXISTS files (
  path TEXT PRIMARY KEY, root TEXT, dir TEXT, name TEXT, ext TEXT, kind TEXT, screenshot INT,
  size INT, mtime REAL, taken TEXT, date_source TEXT, make TEXT, model TEXT,
  width INT, height INT, duration REAL, lat REAL, lon REAL,
  qhash TEXT, sha256 TEXT, scanned_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_taken ON files(taken);
CREATE INDEX IF NOT EXISTS ix_size ON files(size);
CREATE INDEX IF NOT EXISTS ix_sha ON files(sha256);
"""


def open_db(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(path))
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    return con


def norm(p: Path | str) -> str:
    return os.path.normpath(str(p))


def walk(root: Path, excludes: set[str]):
    ex = {e.lower() for e in excludes}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d.lower() not in ex]
        for fn in filenames:
            yield Path(dirpath) / fn


def quick_hash(path: Path, size: int, chunk: int = 65536) -> str:
    h = hashlib.sha1(str(size).encode())
    with open(path, "rb") as f:
        h.update(f.read(chunk))
        if size > 2 * chunk:
            f.seek(-chunk, os.SEEK_END)
            h.update(f.read(chunk))
    return h.hexdigest()


def full_hash(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def progress(msg: str) -> None:
    sys.stderr.write("\r" + msg[:110].ljust(110))
    sys.stderr.flush()


def cmd_scan(a) -> None:
    root = Path(a.root)
    if not root.is_dir():
        sys.exit(f"Not a folder: {root}")
    con = open_db(Path(a.db))
    excludes = DEFAULT_EXCLUDES | set(a.exclude or [])
    known = {r["path"]: (r["size"], r["mtime"]) for r in con.execute(
        "SELECT path,size,mtime FROM files WHERE root=?", (norm(root),))}
    seen, todo = set(), []
    t0 = time.time()
    for p in walk(root, excludes):
        try:
            st = p.stat()
        except OSError:
            continue
        key = norm(p)
        seen.add(key)
        if not a.rescan and known.get(key) == (st.st_size, st.st_mtime):
            continue
        todo.append((p, st))
        if len(seen) % 500 == 0:
            progress(f"listing... {len(seen)} files")
    progress(f"listed {len(seen)} files, {len(todo)} new/changed")
    sys.stderr.write("\n")

    def work(item):
        p, st = item
        k = kind_of(p)
        m = extract(p) if k in ("photo", "video") else Meta()
        if k == "sidecar" and m.taken is None:
            dt = date_from_name(p.name)
            if dt:
                m.taken, m.source = dt, "filename"
        return p, st, k, m

    now = datetime.now().isoformat(timespec="seconds")
    done = 0
    with ThreadPoolExecutor(max_workers=a.workers) as pool:
        for p, st, k, m in pool.map(work, todo):
            con.execute(
                """INSERT OR REPLACE INTO files(path,root,dir,name,ext,kind,screenshot,size,mtime,taken,date_source,
                   make,model,width,height,duration,lat,lon,qhash,sha256,scanned_at)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL,?)""",
                (norm(p), norm(root), norm(p.parent), p.name, p.suffix.lower(), k, int(m.screenshot), st.st_size,
                 st.st_mtime, m.taken.isoformat(timespec="seconds") if m.taken else None, m.source or None,
                 m.make, m.model, m.width, m.height, m.duration, m.lat, m.lon, now))
            done += 1
            if done % 50 == 0:
                con.commit()
                rate = done / max(time.time() - t0, 0.01)
                progress(f"reading metadata {done}/{len(todo)}  ({rate:.0f}/s)  {p.name}")
    con.commit()
    gone = [k for k in known if k not in seen]
    con.executemany("DELETE FROM files WHERE path=?", [(g,) for g in gone])
    con.commit()
    sys.stderr.write("\n")
    if not a.no_hash:
        hash_duplicates(con, norm(root), a.workers)
    print(f"Indexed {len(seen)} files under {root} ({len(todo)} read, {len(gone)} removed) "
          f"in {time.time() - t0:.0f}s -> {a.db}")


def hash_duplicates(con: sqlite3.Connection, root: str, workers: int) -> None:
    """Hash only files that share a size with another file: quick hash first, full SHA-256 on quick-hash ties."""
    rows = con.execute("""SELECT path,size,qhash,sha256 FROM files WHERE root=? AND kind IN ('photo','video','sidecar')
                          AND size>0 AND size IN (SELECT size FROM files WHERE root=? AND kind IN
                          ('photo','video','sidecar') GROUP BY size HAVING COUNT(*)>1)""", (root, root)).fetchall()
    need_q = [r for r in rows if not r["qhash"]]

    def q(r):
        try:
            return r["path"], quick_hash(Path(r["path"]), r["size"])
        except OSError:
            return r["path"], None

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i, (p, h) in enumerate(pool.map(q, need_q), 1):
            con.execute("UPDATE files SET qhash=? WHERE path=?", (h, p))
            if i % 100 == 0:
                progress(f"quick-hashing size matches {i}/{len(need_q)}")
    con.commit()
    need_f = con.execute("""SELECT path FROM files WHERE root=? AND sha256 IS NULL AND qhash IS NOT NULL AND qhash IN
                            (SELECT qhash FROM files WHERE root=? AND qhash IS NOT NULL GROUP BY qhash
                             HAVING COUNT(*)>1)""", (root, root)).fetchall()

    def f(r):
        try:
            return r["path"], full_hash(Path(r["path"]))
        except OSError:
            return r["path"], None

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i, (p, h) in enumerate(pool.map(f, need_f), 1):
            con.execute("UPDATE files SET sha256=? WHERE path=?", (h, p))
            if i % 20 == 0:
                progress(f"verifying duplicates {i}/{len(need_f)}")
    con.commit()
    if need_q or need_f:
        sys.stderr.write("\n")


# --------------------------------------------------------------------------------------------- analysis helpers

def load(con, root: str | None) -> list[sqlite3.Row]:
    if root:
        return con.execute("SELECT * FROM files WHERE root=?", (norm(root),)).fetchall()
    return con.execute("SELECT * FROM files").fetchall()


def dup_groups(rows) -> dict[str, list]:
    g = defaultdict(list)
    for r in rows:
        if r["sha256"]:
            g[r["sha256"]].append(r)
    return {k: v for k, v in g.items() if len(v) > 1}


def stem_key(r) -> tuple[str, str]:
    return r["dir"].lower(), Path(r["name"]).stem.lower()


# iPhone exports: IMG_1234.HEIC (original), IMG_E1234.HEIC (edited render), IMG_O1234.AAE (original's edit
# instructions); the 4-letter style does the same: CGYC5474.JPG / CGYCE5474.JPG / CGYCO5474.AAE.
EO_RE = re.compile(r"^(IMG_|[A-Z]{4})[EO]?(\d{4})(?:_\d)?$", re.I)  # also drops a "_1" collision suffix


def base_stem(name: str) -> str:
    """Name without our date prefix, extension or the iPhone E/O marker: '2026-10-04_073940_IMG_O1913.AAE' -> img_1913."""
    stem = Path(PREFIX_RE.sub("", name)).stem
    m = EO_RE.match(stem)
    return (m.group(1) + m.group(2) if m else stem).lower()


def copy_key(name: str) -> str:
    """Identity of a sidecar copy: name without date prefix or "_1" collision suffix (E/O markers kept)."""
    return re.sub(r"_\d$", "", Path(PREFIX_RE.sub("", name)).stem).lower()


def in_dupes(r) -> bool:
    return "_duplicates" in Path(r["path"]).parts


@dataclass
class Bundle:
    primary: sqlite3.Row
    companions: list = field(default_factory=list)  # live-photo MOV, AAE edits, XMP sidecars

    @property
    def files(self):
        return [self.primary, *self.companions]


def bundles(rows) -> tuple[list[Bundle], list]:
    """Group each photo with same-folder, same-stem companions (Live Photo .MOV, .AAE, .XMP)."""
    media = [r for r in rows if r["kind"] in ("photo", "video", "sidecar")]
    by_stem = defaultdict(list)
    for r in media:
        by_stem[stem_key(r)].append(r)
    out, orphans = [], []
    for group in by_stem.values():
        photos = [r for r in group if r["kind"] == "photo"]
        videos = [r for r in group if r["kind"] == "video"]
        side = [r for r in group if r["kind"] == "sidecar"]
        if photos:
            photos.sort(key=lambda r: (r["ext"] not in (".heic", ".jpg", ".jpeg"), r["name"]))
            b = Bundle(photos[0], photos[1:] + videos + side)
            out.append(b)
        elif videos:
            out.append(Bundle(videos[0], videos[1:] + side))
        else:
            orphans.extend(side)
    return out, orphans


def is_live_pair(b: Bundle) -> bool:
    return b.primary["kind"] == "photo" and any(c["kind"] == "video" for c in b.companions)


def in_month_folder(r) -> bool:
    """True if the file sits in .../YYYY/YYYY-MM/ matching its capture date."""
    if not r["taken"]:
        return False
    d = Path(r["dir"])
    mm = MONTH_DIR_RE.match(d.name)
    return bool(mm and d.parent.name == mm.group(1) and r["taken"][:7] == d.name)


def human(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024 or unit == "TB":
            return f"{n:.1f} {unit}" if unit != "B" else f"{int(n)} B"
        n /= 1024
    return str(n)


# --------------------------------------------------------------------------------------------- report

def cmd_report(a) -> None:
    con = open_db(Path(a.db))
    rows = load(con, a.root)
    if not rows:
        sys.exit("Index is empty. Run: scan <ROOT> first.")
    media = [r for r in rows if r["kind"] in ("photo", "video")]
    total = sum(r["size"] for r in rows)
    kinds = Counter(("screenshot" if r["screenshot"] else r["kind"]) for r in rows)
    sizes = Counter()
    for r in rows:
        sizes["screenshot" if r["screenshot"] else r["kind"]] += r["size"]
    print(f"\n== {len(rows)} files, {human(total)}  (index: {a.db})")
    for k, n in kinds.most_common():
        print(f"   {k:<11} {n:>7}  {human(sizes[k]):>10}")

    print("\n== By year (photos + videos)")
    years = Counter((r["taken"] or "undated")[:4] if r["taken"] else "undated" for r in media)
    ymax = max(years.values())
    for y in sorted(years):
        print(f"   {y:<8} {years[y]:>6}  " + "#" * max(1, round(40 * years[y] / ymax)))

    print("\n== Where the dates came from")
    for s, n in Counter(r["date_source"] or "none" for r in media).most_common():
        print(f"   {s:<9} {n:>6}")

    print("\n== Top cameras / phones")
    cams = Counter(" ".join(x for x in (r["make"], r["model"]) if x) or "(no camera info)" for r in media)
    for c, n in cams.most_common(8):
        print(f"   {n:>6}  {c}")

    ext = Counter(r["ext"] for r in rows)
    print("\n== File types: " + ", ".join(f"{e or '(none)'} {n}" for e, n in ext.most_common(12)))

    dups = dup_groups(rows)
    extra = sum(len(v) - 1 for v in dups.values())
    waste = sum(v[0]["size"] * (len(v) - 1) for v in dups.values())
    unhashed = sum(1 for r in media if r["sha256"] is None and r["qhash"] is None)
    print(f"\n== Duplicates: {len(dups)} groups, {extra} extra copies, {human(waste)} reclaimable")
    for v in sorted(dups.values(), key=lambda v: -v[0]["size"] * (len(v) - 1))[:5]:
        print(f"   {human(v[0]['size']):>9} x{len(v)}: " + "  |  ".join(r["path"] for r in v[:3]))

    bl, orphans = bundles(rows)
    live = sum(1 for b in bl if is_live_pair(b))
    print(f"\n== Live Photos (photo + .MOV pair): {live}   orphan sidecars (.AAE/.XMP with no photo): {len(orphans)}")
    gps = sum(1 for r in media if r["lat"] is not None)
    print(f"== With GPS location: {gps}/{len(media)}")

    undated = [r for r in media if not r["taken"]]
    misplaced = [r for r in media if r["taken"] and not in_month_folder(r)
                 and "_duplicates" not in Path(r["path"]).parts]
    print(f"\n== Undated photos/videos: {len(undated)}  (query --undated)")
    print(f"== Not yet in YYYY/YYYY-MM folders: {len(misplaced)}  (sort will move these)")
    by_dir = Counter(r["dir"] for r in misplaced)
    for d, n in by_dir.most_common(8):
        print(f"   {n:>6}  {os.path.relpath(d, rows[0]['root']) if a.root else d}")
    junk = [r for r in rows if r["kind"] == "junk"]
    if junk:
        print(f"\n== Junk files (Thumbs.db etc.): {len(junk)}, {human(sum(r['size'] for r in junk))}")
    if unhashed and not dups:
        print("\n(note: duplicates are only detected after a scan without --no-hash)")
    print()


# --------------------------------------------------------------------------------------------- query

def cmd_query(a) -> None:
    con = open_db(Path(a.db))
    where, args = [], []
    if a.root:
        where.append("root=?"); args.append(norm(a.root))
    if a.year:
        where.append("substr(taken,1,4)=?"); args.append(str(a.year))
    if a.month:
        where.append("substr(taken,1,7)=?"); args.append(a.month)
    if a.date_from:
        where.append("taken>=?"); args.append(a.date_from)
    if a.date_to:
        where.append("taken<=?"); args.append(a.date_to + "T23:59:59" if len(a.date_to) == 10 else a.date_to)
    if a.kind == "screenshot":
        where.append("screenshot=1")
    elif a.kind:
        where.append("kind=?"); args.append(a.kind)
        if a.kind == "photo":
            where.append("screenshot=0")
    if a.camera:
        where.append("(coalesce(make,'')||' '||coalesce(model,'')) LIKE ?"); args.append(f"%{a.camera}%")
    if a.ext:
        where.append("ext=?"); args.append("." + a.ext.lower().lstrip("."))
    if a.undated:
        where.append("taken IS NULL AND kind IN ('photo','video')")
    if a.gps:
        where.append("lat IS NOT NULL")
    if a.no_gps:
        where.append("lat IS NULL AND kind IN ('photo','video')")
    if a.path:
        where.append("path LIKE ?"); args.append(f"%{a.path}%")
    if a.min_mb:
        where.append("size>=?"); args.append(int(a.min_mb * 1024 * 1024))
    if a.min_seconds:
        where.append("duration>=?"); args.append(a.min_seconds)
    if a.dupes:
        where.append("sha256 IN (SELECT sha256 FROM files WHERE sha256 IS NOT NULL GROUP BY sha256 HAVING COUNT(*)>1)")
    sql = "SELECT * FROM files" + (" WHERE " + " AND ".join(where) if where else "")
    order = {"date": "taken", "size": "size DESC", "path": "path", "duration": "duration DESC"}[a.sort]
    sql += f" ORDER BY {'sha256, ' if a.dupes else ''}{order}"
    if a.limit:
        sql += f" LIMIT {int(a.limit)}"
    rows = con.execute(sql, args).fetchall()
    if a.live:
        bl, _ = bundles(load(con, a.root))
        live = {b.primary["path"] for b in bl if is_live_pair(b)}
        rows = [r for r in rows if r["path"] in live]

    cols = ["taken", "kind", "size", "make", "model", "width", "height", "duration", "lat", "lon", "date_source",
            "sha256", "path"]
    if a.format == "paths":
        for r in rows:
            print(r["path"])
    elif a.format == "csv":
        w = csv.writer(open(a.out, "w", newline="", encoding="utf-8") if a.out else sys.stdout)
        w.writerow(cols)
        for r in rows:
            w.writerow([r[c] for c in cols])
        if a.out:
            print(f"{len(rows)} rows -> {a.out}", file=sys.stderr)
    else:
        for r in rows:
            cam = " ".join(x for x in (r["make"], r["model"]) if x)[:22]
            kind = "screenshot" if r["screenshot"] else r["kind"]
            dur = f"{r['duration']:.0f}s" if r["duration"] else ""
            print(f"{(r['taken'] or '-')[:16]:<16}  {kind:<10} {human(r['size']):>9} {dur:>5}  {cam:<22}  "
                  f"{os.path.relpath(r['path'], r['root'])}")
        print(f"\n{len(rows)} files, {human(sum(r['size'] for r in rows))}", file=sys.stderr)


# --------------------------------------------------------------------------------------------- sort / undo

def clean_name(name: str) -> str:
    """House style: no spaces, upper-case extension (IMG_1234.HEIC, like the iPhone writes them)."""
    stem, ext = os.path.splitext(name)
    return re.sub(r"\s+", "_", stem.strip()) + ext.upper()


def target_name(name: str, taken: datetime) -> str:
    name = clean_name(name)
    return name if PREFIX_RE.match(name) else f"{taken:%Y-%m-%d_%H%M%S}_{name}"


def plan_sort(rows, dest: Path, use_mtime: bool) -> tuple[list[tuple[str, str, str]], dict]:
    """Return [(src, dst, reason)] and stats. Pure: touches nothing on disk except exists() checks."""
    stats = Counter()
    bl, orphans = bundles(rows)

    # Pick one keeper per duplicate group (by the bundle's primary); the rest go to _duplicates.
    dup_losers = set()
    size_of = {b.primary["path"]: len(b.files) for b in bl}
    copy_like = re.compile(r"(\(\d+\)|[ _-]copy|[ _-]\d)$", re.I)

    def rank(r):  # keeper: already sorted, keeps its Live/AAE companions, not a "(1)"/"copy" name, shortest path
        return (not in_month_folder(r), -size_of[r["path"]], bool(copy_like.search(Path(r["name"]).stem)),
                "dump" in r["path"].lower(), len(r["path"]), r["mtime"])

    for group in dup_groups([b.primary for b in bl]).values():
        keep = min(group, key=rank)
        dup_losers |= {r["path"] for r in group if r["path"] != keep["path"]}

    planned: set[str] = set()
    moves = []

    def free(dst: Path) -> Path:
        cand, i = dst, 1
        while norm(cand).lower() in planned or cand.exists():
            cand = dst.with_name(f"{dst.stem}_{i}{dst.suffix}")
            i += 1
        planned.add(norm(cand).lower())
        return cand

    for b in bl:
        p = b.primary
        dated = next((f for f in b.files if f["taken"]), None)  # e.g. stripped JPG + dated Live Photo .MOV
        taken = datetime.fromisoformat(dated["taken"]) if dated else None
        if taken is None and use_mtime:
            taken = datetime.fromtimestamp(p["mtime"])
        if p["path"] in dup_losers:
            sub = f"{taken:%Y-%m}" if taken else "undated"
            folder, reason = dest / "_duplicates" / sub, "duplicate"
        elif taken is None:
            stats["undated (left in place)"] += len(b.files)
            continue
        else:
            folder, reason = dest / f"{taken:%Y}" / f"{taken:%Y-%m}", "sort"
        for f in b.files:
            name = target_name(f["name"], taken) if taken else f["name"]
            dst = folder / name
            if norm(dst).lower() == norm(f["path"]).lower():
                stats["already in place"] += 1
                planned.add(norm(dst).lower())
                continue
            dst = free(dst)
            moves.append((f["path"], norm(dst), reason))
            stats[reason] += 1

    # Orphan sidecars: .AAE/.XMP whose photo was renamed or sits in another folder (e.g. IMG_O1913.AAE for
    # IMG_1913.HEIC). Put each next to its photo with the photo's date prefix; identical copies go to _duplicates.
    final = {src: dst for src, dst, _ in moves}
    homes = defaultdict(list)
    for b in bl:
        p = b.primary
        if p["taken"] and p["path"] not in dup_losers and not in_dupes(p):
            homes[base_stem(p["name"])].append(p)
    # Different photos can have byte-identical .AAE edits, so a sidecar copy = same bytes AND same base name.
    placed = {(f["sha256"], copy_key(f["name"])) for b in bl for f in b.companions
              if f["kind"] == "sidecar" and f["sha256"] and not in_dupes(f)}
    def already_sorted(r) -> bool:  # sidecars already in a YYYY/YYYY-MM folder win over copies elsewhere
        d = Path(r["dir"])
        mm = MONTH_DIR_RE.match(d.name)
        return bool(mm and d.parent.name == mm.group(1))

    # Then .AAE files parked in _duplicates (companions of a duplicate photo) whose kept photo has no copy of them.
    parked = sorted((r for r in rows if r["kind"] == "sidecar" and in_dupes(r)), key=lambda r: r["path"])
    loose = sorted((r for r in orphans if not in_dupes(r)), key=lambda r: (not already_sorted(r), r["path"]))
    for s in loose + parked:
        known = bool(s["sha256"]) and (s["sha256"], copy_key(s["name"])) in placed
        if in_dupes(s) and known:
            continue  # a true copy: purge-duplicates deletes it
        if known:
            taken = datetime.fromtimestamp(s["mtime"])
            dst = free(dest / "_duplicates" / f"{taken:%Y-%m}" / s["name"])
            moves.append((s["path"], norm(dst), "duplicate"))
            stats["duplicate"] += 1
            continue
        cands = homes.get(base_stem(s["name"]), [])
        if not cands:
            stats["orphan sidecar (left)"] += 1
            continue
        pm = PREFIX_RE.match(s["name"])
        ref = datetime.strptime(pm.group(0), "%Y-%m-%d_%H%M%S_") if pm else datetime.fromtimestamp(s["mtime"])
        gap = {c["path"]: abs((datetime.fromisoformat(c["taken"]) - ref).total_seconds()) for c in cands}
        best = min(cands, key=lambda c: gap[c["path"]])
        days = {c["taken"][:10] for c in cands}
        if len(days) > 1 and gap[best["path"]] > 3 * 86400:  # same IMG_#### on two dates: don't guess
            stats["orphan sidecar (ambiguous)"] += 1
            continue
        home = Path(final.get(best["path"], best["path"]))
        prefix = PREFIX_RE.match(home.name)
        name = (prefix.group(0) if prefix else "") + PREFIX_RE.sub("", s["name"])
        dst = home.parent / name
        if norm(dst).lower() == norm(s["path"]).lower():
            stats["already in place"] += 1
            planned.add(norm(dst).lower())
            if s["sha256"]:
                placed.add((s["sha256"], copy_key(s["name"])))
            continue
        moves.append((s["path"], norm(free(dst)), "sidecar"))
        stats["sidecar"] += 1
        if s["sha256"]:
            placed.add((s["sha256"], copy_key(s["name"])))
    return moves, stats


def journal_path(dest: Path) -> Path:
    d = Path.home() / ".nas-media" / "journals"
    d.mkdir(parents=True, exist_ok=True)
    return d / f"sort_{datetime.now():%Y%m%d_%H%M%S}.csv"


def move_file(src: str, dst: str) -> None:
    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    if os.path.normcase(src) == os.path.normcase(dst) and src != dst:  # case-only rename on SMB/NTFS
        tmp = src + ".renaming"
        os.rename(src, tmp)
        os.rename(tmp, dst)
        return
    if os.path.exists(dst):
        raise FileExistsError(dst)
    try:
        os.rename(src, dst)  # same share: instant, server-side
    except OSError:
        shutil.move(src, dst)


def prune_empty_dirs(dirs: set[str], stop_at: Path) -> int:
    removed = 0
    for d in sorted(dirs, key=len, reverse=True):
        p = Path(d)
        while p != stop_at and stop_at in p.parents:
            try:
                left = list(p.iterdir())
            except OSError:
                break
            if any(x.is_dir() or x.name.lower() not in JUNK_NAMES for x in left):
                break
            for x in left:  # only Thumbs.db / desktop.ini / .DS_Store
                x.unlink()
            p.rmdir()
            removed += 1
            p = p.parent
    return removed


def cmd_sort(a) -> None:
    con = open_db(Path(a.db))
    root = Path(a.root)
    dest = Path(a.dest) if a.dest else root
    rows = load(con, str(root))
    if not rows:
        sys.exit(f"Nothing indexed under {root}. Run: scan \"{root}\" first.")
    moves, stats = plan_sort(rows, dest, a.mtime_fallback)

    print(f"\nPlan for {root} -> {dest}")
    for k, n in stats.most_common():
        print(f"   {k:<26} {n:>6}")
    if a.plan:
        with open(a.plan, "w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            w.writerow(["src", "dst", "reason"])
            w.writerows(moves)
        print(f"   full plan -> {a.plan}")
    for src, dst, why in moves[: a.show]:
        print(f"   [{why}] {os.path.relpath(src, root)}  ->  {os.path.relpath(dst, dest)}")
    if len(moves) > a.show:
        print(f"   ... and {len(moves) - a.show} more (use --plan plan.csv to see all)")
    if not a.apply:
        print("\nDry run: nothing moved. Add --apply to do it.\n")
        return

    by_path = {r["path"]: r for r in rows}
    jpath = journal_path(dest)
    ok = fail = 0
    touched_dirs = set()
    with open(jpath, "w", newline="", encoding="utf-8") as jf:
        jw = csv.writer(jf)
        jw.writerow(["time", "src", "dst", "reason"])
        for i, (src, dst, why) in enumerate(moves, 1):
            r = by_path[src]
            try:
                st = os.stat(src)
                if (st.st_size, st.st_mtime) != (r["size"], r["mtime"]):
                    raise RuntimeError("changed since scan; rescan first")
                move_file(src, dst)
            except Exception as e:  # keep going; report at the end
                fail += 1
                print(f"\n   skip {src}: {e}", file=sys.stderr)
                continue
            jw.writerow([datetime.now().isoformat(timespec="seconds"), src, dst, why])
            jf.flush()
            touched_dirs.add(str(Path(src).parent))
            con.execute("UPDATE files SET path=?, dir=?, name=? WHERE path=?",
                        (dst, norm(Path(dst).parent), Path(dst).name, src))
            ok += 1
            if i % 100 == 0:
                con.commit()
                progress(f"moved {i}/{len(moves)}")
    con.commit()
    sys.stderr.write("\n")
    pruned = prune_empty_dirs(touched_dirs, root) if a.prune_empty else 0
    print(f"Moved {ok} files ({fail} skipped). Pruned {pruned} empty folders.\nJournal: {jpath}\n"
          f"Undo with: python scripts/nas_media.py undo \"{jpath}\" --apply")


def cmd_tidy(a) -> None:
    """Rename files to house style (no spaces, upper-case extension) in place, journaled like sort."""
    con = open_db(Path(a.db))
    root = Path(a.root)
    excludes = {e.lower() for e in DEFAULT_EXCLUDES}
    moves, taken_names = [], set()
    for p in walk(root, excludes):
        if kind_of(p) in ("junk", "other"):
            continue
        new = clean_name(p.name)
        if new == p.name:
            continue
        dst = p.with_name(new)
        if os.path.normcase(str(dst)) != os.path.normcase(str(p)) and (dst.exists() or norm(dst) in taken_names):
            stem, ext = os.path.splitext(new)
            i = 1
            while (p.parent / f"{stem}_{i}{ext}").exists():
                i += 1
            dst = p.parent / f"{stem}_{i}{ext}"
        taken_names.add(norm(dst))
        moves.append((norm(p), norm(dst), "tidy"))
    print(f"\n{len(moves)} files to rename under {root}")
    for src, dst, _ in moves[: a.show]:
        print(f"   {os.path.relpath(src, root)}  ->  {Path(dst).name}")
    if not a.apply:
        print("\nDry run: nothing renamed. Add --apply to do it.\n")
        return
    jpath = journal_path(root).with_name(f"tidy_{datetime.now():%Y%m%d_%H%M%S}.csv")
    ok = 0
    with open(jpath, "w", newline="", encoding="utf-8") as jf:
        jw = csv.writer(jf)
        jw.writerow(["time", "src", "dst", "reason"])
        for src, dst, why in moves:
            try:
                move_file(src, dst)
            except Exception as e:
                print(f"   skip {src}: {e}", file=sys.stderr)
                continue
            jw.writerow([datetime.now().isoformat(timespec="seconds"), src, dst, why])
            jf.flush()
            con.execute("UPDATE files SET path=?, name=?, ext=? WHERE path=?",
                        (dst, Path(dst).name, Path(dst).suffix.lower(), src))
            ok += 1
    con.commit()
    print(f"Renamed {ok} files. Journal: {jpath}\nUndo with: python scripts/nas_media.py undo \"{jpath}\" --apply")


def cmd_purge(a) -> None:
    """Permanently delete files in ROOT/_duplicates that have a verified identical copy outside it."""
    con = open_db(Path(a.db))
    root = Path(a.root)
    rows = load(con, str(root))
    keepers = defaultdict(list)
    for r in rows:
        if r["sha256"] and not in_dupes(r):
            keepers[r["sha256"]].append(r)
    plan, unverified = [], []
    for r in rows:
        if not in_dupes(r):
            continue
        try:
            st = os.stat(r["path"])
        except OSError:
            continue  # already gone
        keep = None
        for k in keepers.get(r["sha256"] or "", []):
            if r["kind"] == "sidecar" and copy_key(k["name"]) != copy_key(r["name"]):
                continue  # identical .AAE bytes on a different photo is not a copy of this one
            try:
                if os.stat(k["path"]).st_size == r["size"] == st.st_size and k["path"] != r["path"]:
                    keep = k
                    break
            except OSError:
                continue
        if keep and (st.st_size, st.st_mtime) == (r["size"], r["mtime"]):
            if a.verify and full_hash(Path(keep["path"])) != r["sha256"]:
                unverified.append(r)
                continue
            plan.append((r, keep))
        else:
            unverified.append(r)
    size = sum(r["size"] for r, _ in plan)
    print(f"\n{len(plan)} duplicates with a verified identical copy: {human(size)}")
    print(f"{len(unverified)} files in _duplicates with no verified copy elsewhere: kept")
    for r, k in plan[: a.show]:
        print(f"   delete {os.path.relpath(r['path'], root)}\n     keep {os.path.relpath(k['path'], root)}")
    if not a.apply:
        print("\nDry run: nothing deleted. Add --apply to delete permanently.\n")
        return
    log = journal_path(root).with_name(f"purge_{datetime.now():%Y%m%d_%H%M%S}.csv")
    done = 0
    with open(log, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["deleted", "identical_copy_kept", "sha256", "size"])
        for i, (r, k) in enumerate(plan, 1):
            try:
                os.remove(r["path"])
            except OSError as e:
                print(f"\n   skip {r['path']}: {e}", file=sys.stderr)
                continue
            w.writerow([r["path"], k["path"], r["sha256"], r["size"]])
            con.execute("DELETE FROM files WHERE path=?", (r["path"],))
            done += 1
            if i % 200 == 0:
                con.commit()
                progress(f"deleted {i}/{len(plan)}")
    con.commit()
    dirs = {str(Path(r["path"]).parent) for r, _ in plan}
    pruned = prune_empty_dirs(dirs, root)
    print(f"\nDeleted {done} files ({human(size)}), removed {pruned} empty folders. Log: {log}")


def cmd_undo(a) -> None:
    with open(a.journal, newline="", encoding="utf-8") as fh:
        entries = list(csv.DictReader(fh))
    con = open_db(Path(a.db))
    ok = fail = 0
    for e in reversed(entries):
        src, dst = e["src"], e["dst"]
        if not a.apply:
            print(f"   {dst}\n     -> {src}")
            continue
        try:
            move_file(dst, src)
            con.execute("UPDATE files SET path=?, dir=?, name=? WHERE path=?",
                        (src, norm(Path(src).parent), Path(src).name, dst))
            ok += 1
        except Exception as ex:
            fail += 1
            print(f"   skip {dst}: {ex}", file=sys.stderr)
    con.commit()
    print(f"{len(entries)} moves in journal." + ("" if a.apply else " Dry run: add --apply to restore.")
          + (f" Restored {ok}, skipped {fail}." if a.apply else ""))


# --------------------------------------------------------------------------------------------- CLI

def main(argv=None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--db", default=str(DEFAULT_DB), help=f"index file (default {DEFAULT_DB})")
    sp = p.add_subparsers(dest="cmd", required=True)

    s = sp.add_parser("scan", help="index a folder")
    s.add_argument("root")
    s.add_argument("--exclude", nargs="*", help="extra folder names to skip (always skipped: %s)"
                   % ", ".join(sorted(DEFAULT_EXCLUDES)))
    s.add_argument("--workers", type=int, default=8)
    s.add_argument("--rescan", action="store_true", help="re-read files even if unchanged")
    s.add_argument("--no-hash", action="store_true", help="skip duplicate detection (faster)")
    s.set_defaults(fn=cmd_scan)

    r = sp.add_parser("report", help="summarize the index")
    r.add_argument("--root")
    r.set_defaults(fn=cmd_report)

    q = sp.add_parser("query", help="filter the index")
    q.add_argument("--root")
    q.add_argument("--year", type=int)
    q.add_argument("--month", help="YYYY-MM")
    q.add_argument("--from", dest="date_from", help="YYYY-MM-DD")
    q.add_argument("--to", dest="date_to", help="YYYY-MM-DD")
    q.add_argument("--kind", choices=["photo", "video", "screenshot", "sidecar", "junk", "other"])
    q.add_argument("--camera", help="text in make/model, e.g. iPhone")
    q.add_argument("--ext", help="e.g. heic")
    q.add_argument("--path", help="text in the path")
    q.add_argument("--min-mb", type=float)
    q.add_argument("--min-seconds", type=float, help="videos at least this long")
    q.add_argument("--undated", action="store_true")
    q.add_argument("--dupes", action="store_true")
    q.add_argument("--live", action="store_true", help="Live Photos only")
    q.add_argument("--gps", action="store_true")
    q.add_argument("--no-gps", action="store_true")
    q.add_argument("--sort", choices=["date", "size", "path", "duration"], default="date")
    q.add_argument("--limit", type=int)
    q.add_argument("--format", choices=["table", "csv", "paths"], default="table")
    q.add_argument("--out", help="write CSV here")
    q.set_defaults(fn=cmd_query)

    so = sp.add_parser("sort", help="move into YYYY/YYYY-MM (dry run unless --apply)")
    so.add_argument("root")
    so.add_argument("--dest", help="destination root (default: same as root)")
    so.add_argument("--apply", action="store_true")
    so.add_argument("--mtime-fallback", action="store_true",
                    help="sort files with no EXIF/video/filename date by file modified time")
    so.add_argument("--prune-empty", action="store_true",
                    help="after moving, remove source folders left empty (or holding only Thumbs.db/desktop.ini)")
    so.add_argument("--plan", help="write the full plan to this CSV")
    so.add_argument("--show", type=int, default=15, help="moves to print (default 15)")
    so.set_defaults(fn=cmd_sort)

    t = sp.add_parser("tidy", help="rename to house style: no spaces, upper-case extensions (dry run unless --apply)")
    t.add_argument("root")
    t.add_argument("--apply", action="store_true")
    t.add_argument("--show", type=int, default=10)
    t.set_defaults(fn=cmd_tidy)

    pg = sp.add_parser("purge-duplicates",
                       help="permanently delete ROOT/_duplicates files that have a verified identical copy")
    pg.add_argument("root")
    pg.add_argument("--apply", action="store_true")
    pg.add_argument("--verify", action="store_true", help="re-hash each kept copy before deleting (slow)")
    pg.add_argument("--show", type=int, default=5)
    pg.set_defaults(fn=cmd_purge)

    u = sp.add_parser("undo", help="reverse a sort from its journal")
    u.add_argument("journal")
    u.add_argument("--apply", action="store_true")
    u.set_defaults(fn=cmd_undo)

    a = p.parse_args(argv)
    a.fn(a)


if __name__ == "__main__":
    main()
