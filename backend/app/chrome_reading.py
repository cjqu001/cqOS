"""Read Chrome's Reading List straight from the local Chrome profile.

Chrome keeps reading-list entries in the profile's sync store
(``<profile>/Sync Data/LevelDB``) under keys ``reading_list-dt-<url>``, each value
a small ``ReadingListSpecifics``/``ReadingListLocal`` protobuf. This module copies
that LevelDB to a temp folder (Chrome holds a lock while running), reads it with a
tiny pure-Python LevelDB + Snappy reader, and decodes just the fields we need.

Nothing is sent anywhere and Chrome's files are never modified. Stdlib only.
"""
from __future__ import annotations

import os
import shutil
import struct
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path

# Local entries use the bare prefix; a signed-in profile keeps its account copy under "A-".
KEY_PREFIXES = (b"reading_list-dt-", b"A-reading_list-dt-")


# ── Snappy (raw block format) ──────────────────────────────────────────────

def _varint(buf: bytes, i: int) -> tuple[int, int]:
    shift = result = 0
    while True:
        b = buf[i]
        i += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, i
        shift += 7


def snappy_decompress(buf: bytes) -> bytes:
    n, i = _varint(buf, 0)
    out = bytearray()
    end = len(buf)
    while i < end:
        tag = buf[i]
        i += 1
        kind = tag & 3
        if kind == 0:  # literal
            ln = tag >> 2
            if ln >= 60:
                extra = ln - 59
                ln = int.from_bytes(buf[i:i + extra], "little")
                i += extra
            ln += 1
            out += buf[i:i + ln]
            i += ln
            continue
        if kind == 1:
            ln = ((tag >> 2) & 7) + 4
            off = ((tag >> 5) << 8) | buf[i]
            i += 1
        elif kind == 2:
            ln = (tag >> 2) + 1
            off = int.from_bytes(buf[i:i + 2], "little")
            i += 2
        else:
            ln = (tag >> 2) + 1
            off = int.from_bytes(buf[i:i + 4], "little")
            i += 4
        if off <= 0 or off > len(out):
            raise ValueError("bad snappy offset")
        start = len(out) - off
        for k in range(ln):  # byte-by-byte: copies may overlap
            out.append(out[start + k])
    if len(out) != n:
        raise ValueError("snappy length mismatch")
    return bytes(out)


# ── LevelDB ────────────────────────────────────────────────────────────────

def _block_entries(block: bytes):
    """Yield (key, value) from one SSTable block (prefix-compressed keys)."""
    if len(block) < 4:
        return
    restarts = struct.unpack_from("<I", block, len(block) - 4)[0]
    limit = len(block) - 4 - 4 * restarts
    i, key = 0, b""
    while i < limit:
        shared, i = _varint(block, i)
        unshared, i = _varint(block, i)
        vlen, i = _varint(block, i)
        key = key[:shared] + block[i:i + unshared]
        i += unshared
        yield key, block[i:i + vlen]
        i += vlen


def _read_block(data: bytes, off: int, size: int) -> bytes:
    raw = data[off:off + size]
    kind = data[off + size]
    if kind == 1:
        return snappy_decompress(raw)
    if kind == 0:
        return raw
    raise ValueError(f"unsupported block compression {kind}")


def _sstable(path: Path):
    """Yield (user_key, seq, is_value, value) from an .ldb/.sst file."""
    data = path.read_bytes()
    if len(data) < 48 or data[-8:] != bytes.fromhex("57fb808b247547db"):
        return
    footer = data[-48:]
    _, j = _varint(footer, 0)
    _, j = _varint(footer, j)  # metaindex handle (unused)
    idx_off, j = _varint(footer, j)
    idx_size, j = _varint(footer, j)
    for _, handle in _block_entries(_read_block(data, idx_off, idx_size)):
        off, k = _varint(handle, 0)
        size, _ = _varint(handle, k)
        for ikey, value in _block_entries(_read_block(data, off, size)):
            if len(ikey) < 8:
                continue
            tag = int.from_bytes(ikey[-8:], "little")
            yield ikey[:-8], tag >> 8, (tag & 0xFF) == 1, value


def _log(path: Path):
    """Yield (user_key, seq, is_value, value) from a LevelDB write-ahead .log file."""
    data = path.read_bytes()
    pos, pending = 0, bytearray()
    records: list[bytes] = []
    while pos + 7 <= len(data):
        block_left = 32768 - (pos % 32768)
        if block_left < 7:
            pos += block_left
            continue
        ln = struct.unpack_from("<H", data, pos + 4)[0]
        typ = data[pos + 6]
        frag = data[pos + 7:pos + 7 + ln]
        pos += 7 + ln
        if typ == 0 and ln == 0:  # zero padding
            pos += block_left - 7
            continue
        if typ == 1:
            records.append(bytes(frag))
        elif typ == 2:
            pending = bytearray(frag)
        elif typ == 3:
            pending += frag
        elif typ == 4:
            pending += frag
            records.append(bytes(pending))
            pending = bytearray()
    for rec in records:
        if len(rec) < 12:
            continue
        seq = int.from_bytes(rec[:8], "little")
        count = int.from_bytes(rec[8:12], "little")
        i = 12
        try:
            for n in range(count):
                tag = rec[i]
                i += 1
                kl, i = _varint(rec, i)
                key = rec[i:i + kl]
                i += kl
                if tag == 1:
                    vl, i = _varint(rec, i)
                    yield key, seq + n, True, rec[i:i + vl]
                    i += vl
                else:
                    yield key, seq + n, False, b""
        except IndexError:
            continue


def read_leveldb(folder: Path, prefix: bytes | tuple[bytes, ...] = b"") -> dict[bytes, bytes]:
    """Latest live value for every key starting with ``prefix`` (deletions applied)."""
    latest: dict[bytes, tuple[int, bool, bytes]] = {}
    for f in sorted(folder.iterdir()):
        if f.suffix in (".ldb", ".sst"):
            rows = _sstable(f)
        elif f.suffix == ".log":
            rows = _log(f)
        else:
            continue
        try:
            for key, seq, live, value in rows:
                if not key.startswith(prefix):
                    continue
                if key not in latest or seq > latest[key][0]:
                    latest[key] = (seq, live, value)
        except (ValueError, IndexError, struct.error):
            continue  # a damaged or half-written file shouldn't hide the rest
    return {k: v for k, (_, live, v) in latest.items() if live}


# ── Protobuf (just enough) ─────────────────────────────────────────────────

def _fields(buf: bytes) -> list[tuple[int, int | bytes]]:
    out, i = [], 0
    while i < len(buf):
        key, i = _varint(buf, i)
        num, wt = key >> 3, key & 7
        if wt == 0:
            v, i = _varint(buf, i)
        elif wt == 2:
            ln, i = _varint(buf, i)
            v = buf[i:i + ln]
            i += ln
        elif wt == 1:
            v = int.from_bytes(buf[i:i + 8], "little")
            i += 8
        elif wt == 5:
            v = int.from_bytes(buf[i:i + 4], "little")
            i += 4
        else:
            raise ValueError("unsupported wire type")
        out.append((num, v))
    return out


@dataclass
class ReadingItem:
    url: str
    title: str
    added: int  # unix ms
    read: bool
    profile: str


# ReadingListSpecifics: 1 entry_id, 2 title, 3 url, 4 creation_time_us,
# 5 update_time_us, 6 status (0 UNREAD, 1 READ, 2 UNSEEN), ...
# The on-disk ReadingListLocal shares those numbers.
def decode_entry(value: bytes, profile: str) -> ReadingItem | None:
    try:
        f = dict((n, v) for n, v in _fields(value))
    except (ValueError, IndexError):
        return None
    url = f.get(3)
    if not isinstance(url, bytes):
        return None
    title = f.get(2) if isinstance(f.get(2), bytes) else b""
    created = f.get(4) if isinstance(f.get(4), int) else 0
    status = f.get(6) if isinstance(f.get(6), int) else 0
    return ReadingItem(
        url=url.decode("utf-8", "replace"),
        title=title.decode("utf-8", "replace") or url.decode("utf-8", "replace"),
        added=created // 1000,
        read=status == 1,
        profile=profile,
    )


# ── Chrome profiles ────────────────────────────────────────────────────────

def chrome_user_data() -> Path | None:
    env = os.environ.get("CQOS_CHROME_USER_DATA")
    candidates = [Path(env)] if env else []
    if os.name == "nt" and os.environ.get("LOCALAPPDATA"):
        candidates.append(Path(os.environ["LOCALAPPDATA"]) / "Google" / "Chrome" / "User Data")
    home = Path.home()
    candidates += [home / "Library/Application Support/Google/Chrome", home / ".config/google-chrome"]
    return next((c for c in candidates if c.is_dir()), None)


def profile_names(user_data: Path) -> dict[str, str]:
    """Folder → display name from Chrome's Local State (falls back to the folder name)."""
    import json
    try:
        cache = json.loads((user_data / "Local State").read_text(encoding="utf-8"))["profile"]["info_cache"]
        return {k: (v.get("name") or k) for k, v in cache.items()}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def read_profile(profile_dir: Path, label: str) -> list[ReadingItem]:
    src = profile_dir / "Sync Data" / "LevelDB"
    if not src.is_dir():
        return []
    with tempfile.TemporaryDirectory(prefix="cqos-chrome-") as tmp:
        dst = Path(tmp)
        for f in src.iterdir():
            if f.suffix in (".ldb", ".sst", ".log"):
                try:
                    shutil.copy2(f, dst / f.name)
                except OSError:
                    pass  # file rotated away mid-copy; the rest is still useful
        rows = read_leveldb(dst, KEY_PREFIXES)
    items = [decode_entry(v, label) for v in rows.values()]
    return [i for i in items if i]


def read_chrome_reading_list(user_data: Path | None = None) -> dict:
    root = user_data or chrome_user_data()
    if not root:
        return {"ok": False, "error": "Chrome profile folder not found on this machine.", "items": [], "profiles": []}
    names = profile_names(root)
    items: list[ReadingItem] = []
    profiles = []
    for d in sorted(root.iterdir()):
        if d.is_dir() and (d.name == "Default" or d.name.startswith("Profile ")) and (d / "Sync Data").is_dir():
            got = read_profile(d, names.get(d.name, d.name))
            profiles.append({"folder": d.name, "name": names.get(d.name, d.name), "count": len(got)})
            items += got
    # Same URL saved in two profiles → keep the newest copy.
    best: dict[str, ReadingItem] = {}
    for it in items:
        if it.url not in best or it.added > best[it.url].added:
            best[it.url] = it
    out = sorted(best.values(), key=lambda i: i.added, reverse=True)
    return {"ok": True, "items": [asdict(i) for i in out], "profiles": profiles}


if __name__ == "__main__":  # quick manual check: python -m backend.app.chrome_reading
    import json
    r = read_chrome_reading_list()
    print(json.dumps({**r, "items": r["items"][:5], "total": len(r["items"])}, indent=2))
