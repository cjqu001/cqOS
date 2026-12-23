import io
import zipfile

import pytest

from backend.app import book_covers
from backend.tests.test_api import client  # noqa: F401  (fixture)

pytestmark = pytest.mark.skipif(not book_covers.available(), reason="pypdfium2/Pillow not installed")


def _pdf(path):
    from PIL import Image

    Image.new("RGB", (600, 900), (200, 30, 30)).save(path, "PDF")


def _epub(path, opf_extra="", cover_name="images/cover.png"):
    from PIL import Image

    img = io.BytesIO()
    Image.new("RGB", (400, 600), (20, 90, 200)).save(img, "PNG")
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("META-INF/container.xml", '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>')
        z.writestr("OEBPS/content.opf", f'<package><metadata><meta name="cover" content="c1"/></metadata><manifest>'
                   f'<item id="c1" href="{cover_name}" media-type="image/png"/>{opf_extra}</manifest></package>')
        z.writestr(f"OEBPS/{cover_name}", img.getvalue())


def test_pdf_first_page_becomes_a_cached_jpeg(tmp_path, monkeypatch):
    monkeypatch.setenv("CQOS_COVER_CACHE", str(tmp_path / "cache"))
    _pdf(tmp_path / "a.pdf")
    data = book_covers.cover(tmp_path / "a.pdf")
    assert data[:2] == b"\xff\xd8"
    assert len(list((tmp_path / "cache").glob("*.jpg"))) == 1
    assert book_covers.cover(tmp_path / "a.pdf") == data


def test_text_pages_and_sideways_pages_are_not_covers(tmp_path, monkeypatch):
    from PIL import Image, ImageDraw

    page = Image.new("RGB", (600, 900), "white")
    for y in range(80, 860, 14):
        ImageDraw.Draw(page).line((60, y, 540, y), fill=(60, 60, 60), width=1)
    assert book_covers.plain_page(page)
    assert book_covers.plain_page(Image.new("RGB", (900, 600), (200, 30, 30)))
    big = Image.new("RGB", (600, 900), "white")
    ImageDraw.Draw(big).rectangle((100, 300, 500, 420), fill="black")  # large type on white is a cover
    assert not book_covers.plain_page(big)

    # A cover cached by an earlier version is dropped, and remembered as "none".
    monkeypatch.setenv("CQOS_COVER_CACHE", str(tmp_path / "cache"))
    page.save(tmp_path / "t.pdf", "PDF")
    monkeypatch.setattr(book_covers, "plain_page", lambda img: False)
    assert book_covers.cover(tmp_path / "t.pdf")
    monkeypatch.undo()
    monkeypatch.setenv("CQOS_COVER_CACHE", str(tmp_path / "cache"))
    assert book_covers.cover(tmp_path / "t.pdf") is None
    assert [p.suffix for p in (tmp_path / "cache").iterdir()] == [".none"]


def test_epub_cover_comes_from_its_package(tmp_path, monkeypatch):
    monkeypatch.setenv("CQOS_COVER_CACHE", str(tmp_path / "cache"))
    _epub(tmp_path / "b.epub")
    assert book_covers.cover(tmp_path / "b.epub")[:2] == b"\xff\xd8"
    names = ["OEBPS/x.opf", "OEBPS/img/Cover.JPG"]
    assert book_covers.epub_cover_path(names, lambda n: (_ for _ in ()).throw(KeyError(n))) == "OEBPS/img/Cover.JPG"


def test_broken_file_is_remembered_as_no_cover(tmp_path, monkeypatch):
    monkeypatch.setenv("CQOS_COVER_CACHE", str(tmp_path / "cache"))
    (tmp_path / "bad.pdf").write_bytes(b"not a pdf")
    assert book_covers.cover(tmp_path / "bad.pdf") is None
    assert len(list((tmp_path / "cache").glob("*.none"))) == 1


def test_route_serves_covers_for_books_in_listed_folders_only(client, tmp_path, monkeypatch):  # noqa: F811
    lib = tmp_path / "lib"
    lib.mkdir()
    _pdf(lib / "Pro Git.pdf")
    (lib / "notes.txt").write_text("x", encoding="utf-8")
    monkeypatch.setenv("CQOS_LOCAL_SITES", f"library={lib}")
    monkeypatch.setenv("CQOS_COVER_CACHE", str(tmp_path / "cache"))
    r = client.get("/api/cover/library/Pro%20Git.pdf")
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    assert client.get("/api/cover/library/notes.txt").status_code == 404
    assert client.get("/api/cover/library/../secret.pdf").status_code == 404
    assert client.get("/api/cover/other/Pro%20Git.pdf").status_code == 404


def _doc(title, cover, author, year):
    return {"title": title, "cover_i": cover, "author_name": [author] if author else [], "first_publish_year": year}


def test_open_library_match_needs_the_same_book():
    docs = [_doc("Ferri's Clinical Advisor 2023", 1, "Fred F. Ferri", 2022), _doc("Ferri's Clinical Advisor 2024", 2, "Fred F. Ferri", 2023),
            _doc("Ferri's Clinical Advisor 2025", None, "Fred F. Ferri", 2024), _doc("1000 Questions from Ferri's Clinical Advisor", 9, "X", 2025)]
    assert book_covers.pick_cover("Ferri's Clinical Advisor 2027", docs) == 2  # newest edition with a cover
    assert book_covers.pick_cover("Ferri's Clinical Advisor 2023", docs) == 1  # the same year wins
    generic = [_doc("Diagnostic ultrasound", 1, "Frederick W. Kremkau", 1980), _doc("Diagnostic ultrasound", 2, "Carol M. Rumack", 2004)]
    assert book_covers.pick_cover("Diagnostic Ultrasound", generic) is None  # different books with one short title
    assert book_covers.pick_cover("Diagnostic Ultrasound", generic, author="Carol Rumack") == 2
    named = [_doc("Textbook of physical diagnosis", 5, "Mark H. Swartz", 1989), _doc("Pocket companion for Textbook of physical diagnosis", 6, "Mark H. Swartz", 1998)]
    assert book_covers.pick_cover("Swartz Textbook of Physical Diagnosis", named) == 5
    assert book_covers.pick_cover("Oh's Intensive Care Manual", [_doc("Oh's Intensive Care Manual : Expert Consult", 7, "Andrew D Bersten MB", 2013)]) == 7
    assert book_covers.pick_cover("Unrelated Title", docs) is None


def test_lookup_route_is_off_when_disabled(client, monkeypatch):  # noqa: F811
    monkeypatch.setenv("CQOS_COVER_LOOKUP", "0")
    assert client.get("/api/cover-lookup", params={"title": "Pro Git"}).status_code == 404


def test_lookup_caches_a_miss_without_asking_again(tmp_path, monkeypatch):
    monkeypatch.setenv("CQOS_COVER_CACHE", str(tmp_path))
    calls = []

    class Fake:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def get(self, url, params=None):
            calls.append(url)
            import httpx
            return httpx.Response(200, json={"docs": []}, request=httpx.Request("GET", url))

    monkeypatch.setattr(book_covers.httpx, "Client", Fake)
    assert book_covers.lookup("Nothing Like This") is None
    n = len(calls)
    assert book_covers.lookup("Nothing Like This") is None and len(calls) == n
