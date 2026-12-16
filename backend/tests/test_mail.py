import os
import tempfile

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.app import mail

RAW = (
    b"From: Dr. Lee <lee@example.org>\r\nSubject: =?utf-8?q?Case_review_=E2=80=93_today?=\r\n"
    b"Date: Mon, 14 Dec 2026 09:30:00 -0500\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n"
    b"Please bring the slides.\r\nThanks!\r\n"
)


class FakeImap:
    """Just enough of imaplib.IMAP4_SSL for the adapter."""
    stored: list = []
    password = "goodpass"

    def __init__(self, host, port, timeout=None):
        self.host = host

    def login(self, user, password):
        if password != self.password:
            raise mail.imaplib.IMAP4.error("AUTHENTICATIONFAILED")

    def select(self, box, readonly=False):
        return "OK", [b"1"]

    def uid(self, cmd, *args):
        if cmd == "SEARCH":
            return "OK", [b"7"]
        if cmd == "FETCH":
            return "OK", [(b"7 (FLAGS (\\Flagged) X-GM-MSGID 255 BODY[]<0> {10}", RAW), b")"]
        FakeImap.stored.append((cmd, *args))
        return "OK", [b""]

    def expunge(self):
        FakeImap.stored.append(("EXPUNGE",))

    def logout(self):
        pass


@pytest.fixture()
def client(monkeypatch):
    tmp = tempfile.mkdtemp()
    monkeypatch.setenv("CQOS_DB", os.path.join(tmp, "test.sqlite3"))
    monkeypatch.delenv("MS_GRAPH_CLIENT_ID", raising=False)
    monkeypatch.delenv("CQOS_MAIL_LAN", raising=False)
    monkeypatch.setattr(mail.imaplib, "IMAP4_SSL", FakeImap)
    FakeImap.stored = []
    mail._cache.clear()
    from backend.app import main

    with TestClient(main.app) as c:
        yield c


def test_gmail_connect_list_read_archive_and_secrets_stay_private(client):
    bad = client.post("/api/mail/accounts/imap", json={"address": "me@gmail.com", "password": "nope"})
    assert bad.status_code == 400 and "app password" in bad.json()["detail"]

    ok = client.post("/api/mail/accounts/imap", json={"address": "me@gmail.com", "password": "good pass"[:4] + "pass"})
    assert ok.status_code == 200
    assert ok.json() == {"id": "imap-me@gmail.com", "provider": "gmail", "label": "Gmail", "address": "me@gmail.com"}

    # The password is never served back, not even through the generic state API.
    assert "goodpass" not in client.get("/api/mail/accounts").text
    assert "mail" not in client.get("/api/state").json()
    assert client.get("/api/state/mail").status_code == 404
    assert client.put("/api/state/mail", json={}).status_code == 404

    msgs = client.get("/api/mail/messages").json()
    assert msgs["errors"] == []
    m = msgs["messages"][0]
    assert m["subject"] == "Case review – today" and m["from"] == "Dr. Lee <lee@example.org>"
    assert m["unread"] is True and m["snippet"] == "Please bring the slides. Thanks!"
    assert m["webLink"] == "https://mail.google.com/mail/u/0/#all/ff"

    body = client.get("/api/mail/messages/imap-me@gmail.com/7").json()
    assert "Please bring the slides." in body["body"]

    assert client.post("/api/mail/messages/imap-me@gmail.com/7/read", json={"read": True}).json() == {"ok": True}
    assert client.post("/api/mail/messages/imap-me@gmail.com/7/archive").json() == {"ok": True}
    assert ("STORE", b"7", "+FLAGS", "(\\Seen)") in FakeImap.stored
    assert ("STORE", b"7", "+FLAGS", "(\\Deleted)") in FakeImap.stored and ("EXPUNGE",) in FakeImap.stored
    # Archived messages leave the cached list at once.
    assert client.get("/api/mail/messages").json()["messages"] == []


def test_mail_is_local_only_by_default(client, monkeypatch):
    r = client.get("/api/mail/accounts", headers={"host": "192.168.1.20:5173"})
    assert r.status_code == 403
    monkeypatch.setenv("CQOS_MAIL_LAN", "1")
    assert client.get("/api/mail/accounts", headers={"host": "192.168.1.20:5173"}).status_code == 200


def test_outlook_device_code_sign_in_and_inbox(client, monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/devicecode"):
            return httpx.Response(200, json={"device_code": "dc", "user_code": "ABCD-1234", "verification_uri": "https://microsoft.com/devicelogin", "expires_in": 900, "interval": 5})
        if url.endswith("/token"):
            return httpx.Response(200, json={"access_token": "at", "refresh_token": "rt", "expires_in": 3600})
        if url.endswith("/me"):
            return httpx.Response(200, json={"mail": "cq@university.edu"})
        if "/mailFolders/inbox/messages" in url:
            assert request.headers["Authorization"] == "Bearer at"
            return httpx.Response(200, json={"value": [{"id": "m1", "subject": "Grand rounds", "from": {"emailAddress": {"name": "Dept", "address": "dept@university.edu"}},
                                                       "receivedDateTime": "2026-12-14T13:00:00Z", "bodyPreview": "Thursday 8 AM", "isRead": False, "importance": "high", "webLink": "https://outlook.office.com/mail/m1"}]})
        return httpx.Response(404)

    real = httpx.AsyncClient
    monkeypatch.setattr(mail, "_client", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))

    no_id = client.post("/api/mail/accounts/outlook/start", json={})
    assert no_id.status_code == 400
    start = client.post("/api/mail/accounts/outlook/start", json={"label": "Outlook · University", "clientId": "11111111-2222-3333-4444-555555555555"})
    assert start.status_code == 200 and start.json()["userCode"] == "ABCD-1234"
    done = client.post("/api/mail/accounts/outlook/poll", json={"flowId": start.json()["flowId"]}).json()
    assert done["status"] == "ok" and done["account"]["address"] == "cq@university.edu"
    assert client.get("/api/mail/accounts").json()["outlookReady"] is True
    assert "rt" not in client.get("/api/mail/accounts").text

    m = client.get("/api/mail/messages").json()["messages"][0]
    assert m["account"] == "Outlook · University" and m["priority"] == "high" and m["unread"] is True
    assert m["from"] == "Dept <dept@university.edu>"


def test_html_to_text_and_snippet():
    assert mail.html_to_text("<p>Hi&nbsp;there</p><style>x{}</style><br>Bye") == "Hi there\n\nBye"
    assert mail.snippet("a " * 200, 10).endswith("…")
