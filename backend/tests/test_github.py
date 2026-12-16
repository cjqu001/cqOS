import asyncio

from backend.app import github


def test_maps_gh_output_and_sorts_newest_first_archived_last(monkeypatch):
    raw = [
        {"name": "old", "pushedAt": "2025-01-01T00:00:00Z", "isArchived": False, "primaryLanguage": {"name": "Python"}},
        {"name": "gone", "pushedAt": "2026-12-01T00:00:00Z", "isArchived": True},
        {"name": "new", "pushedAt": "2026-12-08T00:00:00Z", "isPrivate": True, "description": None, "primaryLanguage": None},
    ]
    monkeypatch.setattr(github, "_via_gh", lambda who: [github._from_gh(i) for i in raw])
    github._cache.clear()
    result = asyncio.run(github.list_repos(refresh=True))
    assert result["source"] == "gh"
    assert [r["name"] for r in result["repos"]] == ["new", "old", "gone"]
    first = result["repos"][0]
    assert first["private"] is True and first["description"] == "" and first["language"] == ""
    assert result["repos"][1]["language"] == "Python"


def test_api_fallback_maps_fields():
    r = github._from_api({"name": "x", "html_url": "https://github.com/o/x", "language": "TypeScript", "private": False, "pushed_at": "2026-01-01T00:00:00Z"})
    assert r == {"name": "x", "description": "", "language": "TypeScript", "private": False, "archived": False, "fork": False,
                 "pushedAt": "2026-01-01T00:00:00Z", "url": "https://github.com/o/x", "stars": 0}
