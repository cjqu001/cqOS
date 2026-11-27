import os
import tempfile

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(monkeypatch):
    tmp = tempfile.mkdtemp()
    monkeypatch.setenv("CQOS_DB", os.path.join(tmp, "test.sqlite3"))
    from backend.app import main

    with TestClient(main.app) as c:
        yield c


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert "whisper" in body and "available" in body["whisper"]


def test_state_roundtrip(client):
    apps = [{"id": "jellyfin", "name": "Jellyfin", "url": "http://nas.local:8096"}]
    assert client.put("/api/state/apps", json=apps).status_code == 200
    assert client.get("/api/state/apps").json() == apps
    assert client.get("/api/state").json()["apps"] == apps
    # overwrite
    client.put("/api/state/apps", json=[])
    assert client.get("/api/state/apps").json() == []


def test_state_rejects_bad_keys(client):
    # path traversal never reaches the store (normalized away → 404/405)
    assert client.put("/api/state/../etc", json={}).status_code in (400, 404, 405)
    assert client.put("/api/state/bad key", json={}).status_code == 400
    assert client.get("/api/state/missing").status_code == 404


def test_state_rejects_invalid_json(client):
    r = client.put("/api/state/apps", content=b"{not json", headers={"Content-Type": "application/json"})
    assert r.status_code == 400


def test_app_health_only_http(client):
    assert client.get("/api/health/app", params={"url": "file:///etc/passwd"}).status_code == 400
    assert client.get("/api/health/app", params={"url": "obsidian://open"}).status_code == 400
    # an unroutable port should be reported down, not crash
    r = client.get("/api/health/app", params={"url": "http://127.0.0.1:9"})
    assert r.status_code == 200 and r.json()["status"] == "down"


def test_transcribe_requires_audio(client):
    r = client.post("/api/voice/transcribe", files={"audio": ("a.webm", b"", "audio/webm")})
    assert r.status_code == 400
