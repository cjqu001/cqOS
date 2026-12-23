from urllib.parse import parse_qs, urlparse

import pytest

from mcp_server.config import Config

from .conftest import PASSWORD, REDIRECT


def test_metadata_is_what_chatgpt_needs(make):
    w = make()
    r = w.rpc("tools/list")
    assert r.status_code == 401
    assert 'resource_metadata="https://cqos.example/.well-known/oauth-protected-resource/mcp"' in r.headers["www-authenticate"]
    prm = w.http.get("/.well-known/oauth-protected-resource/mcp").json()
    asm = w.http.get("/.well-known/oauth-authorization-server").json()
    assert prm["resource"] == "https://cqos.example/mcp"
    assert prm["authorization_servers"] == [asm["issuer"]]
    assert "S256" in asm["code_challenge_methods_supported"] and asm["registration_endpoint"]
    assert set(asm["scopes_supported"]) == {"tasks.read", "tasks.write", "habits.read", "habits.write", "dashboard.read"}


def test_only_public_routes_answer(make):
    w = make()
    for path in ("/api/state", "/api/state/tasks", "/api/health", "/docs", "/openapi.json", "/"):
        assert w.http.get(path).status_code == 404
    assert w.http.get("/healthz").json() == {"ok": True}


def test_registration_accepts_only_chatgpt(make):
    w = make()
    assert w.register().status_code == 201
    for bad in ("https://evil.example/cb", "https://chatgpt.com.evil.example/connector/oauth/x", "https://chatgpt.com/other",
                "https://chatgpt.com/connector/oauth/../../x", "https://chatgpt.com/connector/oauth/x?next=//evil"):
        assert w.register(bad).status_code == 400, bad


def test_full_sign_in_refresh_and_revoke(make):
    w = make()
    client, tokens = w.sign_in()
    assert w.rpc("tools/list").status_code == 200
    form = {"grant_type": "refresh_token", "client_id": client["client_id"], "client_secret": client["client_secret"]}
    new = w.http.post("/token", data={**form, "refresh_token": tokens["refresh_token"]}).json()
    assert new["access_token"] != tokens["access_token"]
    assert w.rpc("tools/list", token=new["access_token"]).status_code == 200
    raw = str([tuple(r) for r in w.ctx.store.run("SELECT * FROM grants")])
    assert new["access_token"] not in raw and new["refresh_token"] not in raw
    w.http.post("/revoke", data={"token": new["refresh_token"], "client_id": client["client_id"], "client_secret": client["client_secret"]})
    assert w.rpc("tools/list", token=new["access_token"]).status_code == 401
    assert w.http.post("/token", data={**form, "refresh_token": new["refresh_token"]}).status_code == 400


def test_code_is_single_use_and_bound_to_pkce(make):
    w = make()
    client = w.register().json()
    code = parse_qs(urlparse(w.approve(w.ticket(client), ["tasks.read"]).headers["location"]).query)["code"][0]
    assert w.exchange(client, code, "x" * 50).status_code == 400
    assert w.exchange(client, code).status_code == 200
    assert w.exchange(client, code).status_code == 400


def test_wrong_password_and_lockout(make):
    w = make()
    client = w.register().json()
    ticket = w.ticket(client)
    for _ in range(5):
        assert w.approve(ticket, ["tasks.read"], "nope").status_code == 401
    assert w.approve(ticket, ["tasks.read"], PASSWORD).status_code == 429


def test_cancel_and_unknown_resource(make):
    w = make()
    client = w.register().json()
    r = w.http.post("/login", data={"ticket": w.ticket(client), "action": "deny"})
    assert r.headers["location"].startswith(REDIRECT) and "access_denied" in r.headers["location"]
    assert "error=invalid_request" in w.ticket(client, resource="https://other.example/mcp")


def test_new_password_signs_everyone_out(make):
    w = make()
    w.sign_in()
    w.ctx.store.set_password("another long password")
    assert w.rpc("tools/list").status_code == 401


def test_each_module_has_its_own_permission(make):
    w = make()
    w.sign_in(("tasks.read", "dashboard.read"))
    w.task("t1", "Private title")
    assert w.call("list_tasks")["total"] == 1
    assert "tasks.write" in w.fails("create_task", title="x")
    assert "habits.read" in w.fails("list_habits")
    briefing = w.call("get_daily_briefing")
    assert "tasks" in briefing and "habits" not in briefing
    assert [r["outcome"] for r in w.ctx.store.run("SELECT outcome FROM audit WHERE module != 'auth'")].count("denied") == 2


def test_read_only_module_offers_no_write_tools(make):
    w = make(read_only=["habits"])
    w.sign_in()
    names = {t["name"] for t in w.rpc("tools/list").json()["result"]["tools"]}
    assert "get_today_habits" in names and "create_task" in names and "log_habit" not in names


def test_wrong_host_and_large_body(world):
    assert world.http.post("/mcp", headers={"Host": "evil.example", "Authorization": f"Bearer {world.token}"}, json={}).status_code == 421
    assert world.http.post("/register", content=b"x" * 70000).status_code == 413


def test_public_address_must_be_https():
    with pytest.raises(ValueError):
        Config(public_url="http://cqos.example")
    with pytest.raises(ValueError):
        Config(public_url="https://cqos.example/mcp")
