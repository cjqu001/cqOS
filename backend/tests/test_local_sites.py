from backend.app import local_sites
from backend.tests.test_api import client  # noqa: F401  (fixture)


def _site(tmp_path):
    (tmp_path / "data").mkdir()
    (tmp_path / "index.html").write_text("<h1>hi</h1>", encoding="utf-8")
    (tmp_path / "data" / "bundle.js").write_text("window.X=1", encoding="utf-8")
    (tmp_path.parent / "secret.txt").write_text("no", encoding="utf-8")
    return tmp_path


def test_parse_skips_bad_names_and_missing_folders(tmp_path):
    raw = f"mdm={tmp_path}; Bad Name={tmp_path};gone={tmp_path / 'nope'};noequals"
    assert local_sites.sites(raw) == {"mdm": tmp_path.resolve()}
    assert local_sites.sites("") == {}


def test_resolve_stays_inside_the_folder(tmp_path):
    root = _site(tmp_path).resolve()
    assert local_sites.resolve(root, "") == root / "index.html"
    assert local_sites.resolve(root, "data/bundle.js") == root / "data" / "bundle.js"
    assert local_sites.resolve(root, "../secret.txt") is None
    assert local_sites.resolve(root, "data/../../secret.txt") is None
    assert local_sites.resolve(root, "/etc/passwd") is None
    assert local_sites.resolve(root, "..\\secret.txt") is None
    assert local_sites.resolve(root, "missing.js") is None


def test_route_serves_listed_folder_only(client, tmp_path, monkeypatch):  # noqa: F811
    monkeypatch.setenv("CQOS_LOCAL_SITES", f"mdm={_site(tmp_path)}")
    r = client.get("/api/local/mdm", follow_redirects=False)
    assert r.status_code == 307 and r.headers["location"] == "/api/local/mdm/"
    assert "<h1>hi</h1>" in client.get("/api/local/mdm/").text
    assert client.get("/api/local/mdm/data/bundle.js").text == "window.X=1"
    assert client.get("/api/local/mdm/../secret.txt").status_code == 404
    assert client.get("/api/local/other/").status_code == 404


def test_folder_without_index_gets_a_read_only_listing(client, tmp_path, monkeypatch):  # noqa: F811
    lib = tmp_path / "Library"
    (lib / "Atlas (2nd ed.)").mkdir(parents=True)
    (lib / "Atlas (2nd ed.)" / "atlas.pdf").write_bytes(b"%PDF-1.4 x")
    (lib / "notes & tips.pdf").write_bytes(b"%PDF-1.4 y")
    (lib / "@eaDir").mkdir()
    (tmp_path / "secret.txt").write_text("no")
    monkeypatch.setenv("CQOS_LOCAL_SITES", f"library={lib}")

    r = client.get("/api/local/library/")
    assert r.status_code == 200 and "text/html" in r.headers["content-type"]
    assert 'href="Atlas%20%282nd%20ed.%29/"' in r.text
    assert "notes &amp; tips.pdf" in r.text and "notes & tips" not in r.text
    assert "@eaDir" not in r.text
    # Sub-folder: redirected to a trailing slash, then listed; its files are served.
    assert client.get("/api/local/library/Atlas (2nd ed.)", follow_redirects=False).status_code == 307
    assert "atlas.pdf" in client.get("/api/local/library/Atlas (2nd ed.)/").text
    assert client.get("/api/local/library/Atlas (2nd ed.)/atlas.pdf").content == b"%PDF-1.4 x"
    # Nothing outside the folder.
    assert client.get("/api/local/library/../secret.txt").status_code == 404
    assert client.get("/api/local/library/%2E%2E/secret.txt").status_code == 404


def test_library_lists_top_level_books_only(client, tmp_path, monkeypatch):  # noqa: F811
    lib = tmp_path / "Library"
    (lib / "Series").mkdir(parents=True)
    (lib / "Series" / "vol1.pdf").write_bytes(b"x")
    (lib / "Bland - Medical Statistics (2015).pdf").write_bytes(b"x")
    (lib / "Notes.epub").write_bytes(b"x")
    (lib / "Thumbs.db").write_bytes(b"x")
    (lib / "draft.docx").write_bytes(b"x")
    monkeypatch.setenv("CQOS_LOCAL_SITES", f"library={lib}")
    r = client.get("/api/library/library").json()
    assert sorted(f["name"] for f in r["files"]) == ["Bland - Medical Statistics (2015).pdf", "Notes.epub"]
    assert r["scannedAt"] and r["newest"]
    assert client.get("/api/library/nope").status_code == 404
