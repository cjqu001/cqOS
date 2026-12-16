import json
import struct
import zlib

from backend.app import chrome_reading as cr
from backend.tests.test_api import client  # noqa: F401  (shared fixture)


def varint(n: int) -> bytes:
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


def pb_bytes(field: int, value: bytes) -> bytes:
    return varint(field << 3 | 2) + varint(len(value)) + value


def pb_int(field: int, value: int) -> bytes:
    return varint(field << 3) + varint(value)


def entry(url: str, title: str, created_us: int, status: int = 0) -> bytes:
    return pb_bytes(1, url.encode()) + pb_bytes(2, title.encode()) + pb_bytes(3, url.encode()) + pb_int(4, created_us) + pb_int(6, status)


def write_log(path, seq: int, ops: list[tuple[bytes, bytes | None]]) -> None:
    """One LevelDB write batch in one FULL log record."""
    batch = struct.pack("<QI", seq, len(ops))
    for key, value in ops:
        if value is None:
            batch += b"\x00" + varint(len(key)) + key
        else:
            batch += b"\x01" + varint(len(key)) + key + varint(len(value)) + value
    header = struct.pack("<IHB", zlib.crc32(batch), len(batch), 1)
    path.write_bytes(header + batch)


def test_snappy_literal_and_overlapping_copy():
    # "abcabcabc": literal "abc" then copy(offset 3, len 6), which overlaps itself
    stream = varint(9) + bytes([(3 - 1) << 2]) + b"abc" + bytes([((6 - 4) << 2) | 1, 3])
    assert cr.snappy_decompress(stream) == b"abcabcabc"


def test_reads_local_and_account_entries_and_applies_deletes(tmp_path):
    db = tmp_path / "Profile 1" / "Sync Data" / "LevelDB"
    db.mkdir(parents=True)
    write_log(db / "000003.log", 10, [
        (b"reading_list-dt-https://a.example/", entry("https://a.example/", "A", 1_700_000_000_000_000)),
        (b"A-reading_list-dt-https://b.example/", entry("https://b.example/", "B", 1_800_000_000_000_000, status=1)),
        (b"reading_list-dt-https://gone.example/", entry("https://gone.example/", "Gone", 1)),
        (b"preferences-x", b"ignored"),
    ])
    write_log(db / "000004.log", 20, [(b"reading_list-dt-https://gone.example/", None)])
    (tmp_path / "Local State").write_text(json.dumps({"profile": {"info_cache": {"Profile 1": {"name": "Work"}}}}))

    r = cr.read_chrome_reading_list(tmp_path)
    assert r["ok"] is True
    assert [i["url"] for i in r["items"]] == ["https://b.example/", "https://a.example/"]  # newest first, deleted one gone
    b = r["items"][0]
    assert b["title"] == "B" and b["read"] is True and b["profile"] == "Work" and b["added"] == 1_800_000_000_000
    assert r["profiles"] == [{"folder": "Profile 1", "name": "Work", "count": 2}]


def test_missing_chrome_is_reported_not_raised(client, monkeypatch, tmp_path):
    monkeypatch.setattr(cr, "chrome_user_data", lambda: None)
    r = client.get("/api/chrome/reading-list").json()
    assert r["ok"] is False and r["items"] == []
