from backend.app import embed
from backend.tests.test_api import client  # noqa: F401  (fixture)

APPS = [
    {"id": "kb", "url": "http://nas.lan:8088", "embed": True},
    {"id": "page", "url": "http://nas.lan:9000/docs/index.html", "embed": True},
    {"id": "noembed", "url": "http://nas.lan:7000", "embed": False},
    {"id": "app", "url": "obsidian://open", "embed": True},
]


def test_base_only_for_embeddable_http_apps():
    assert embed.app_base(APPS, "kb") == "http://nas.lan:8088/"
    assert embed.app_base(APPS, "page") == "http://nas.lan:9000/docs/"
    assert embed.app_base(APPS, "noembed") is None
    assert embed.app_base(APPS, "app") is None
    assert embed.app_base(APPS, "missing") is None
    assert embed.app_base(None, "kb") is None


def test_paths_stay_below_the_app():
    base = "http://nas.lan:8088/"
    assert embed.target_url(base, "") == base
    assert embed.target_url(base, "calculators.html", "x=1") == "http://nas.lan:8088/calculators.html?x=1"
    assert embed.target_url(base, "../etc/passwd") is None
    assert embed.target_url(base, "a/../../b") is None
    assert embed.target_url(base, "//evil.example/x") is None
    assert embed.target_url(base, "http://evil.example/") is None
    assert embed.stays_inside(base, "http://nas.lan:8088/x") and not embed.stays_inside(base, "http://evil.example/")


def test_headers_allow_only_cqos_to_frame():
    h = embed.response_headers({"Content-Type": "text/html", "X-Frame-Options": "DENY", "Set-Cookie": "a=b", "Content-Security-Policy": "frame-ancestors 'none'"})
    assert h == {"Content-Type": "text/html", "X-Frame-Options": "SAMEORIGIN", "X-Content-Type-Options": "nosniff"}


def test_unknown_app_is_404(client):  # noqa: F811
    assert client.get("/api/embed/nope/").status_code == 404
    r = client.get("/api/embed/nope", follow_redirects=False)
    assert r.status_code == 307 and r.headers["location"] == "/api/embed/nope/"
