"""GitHub adapter (read-only): every repository on the owner's account.

Uses the GitHub CLI when it is installed and signed in, so private repositories
are included without storing a token in CQ OS. Otherwise falls back to the
public REST API (public repositories only, or all of them when GITHUB_TOKEN is
set in the environment). Results are cached for a few minutes.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import time

import httpx

OWNER_ENV = "CQOS_GITHUB_USER"
DEFAULT_OWNER = "cjqu001"
CACHE_SECONDS = 300
_cache: dict[str, tuple[float, dict]] = {}

GH_FIELDS = "name,description,primaryLanguage,isPrivate,isArchived,isFork,pushedAt,url,stargazerCount"


def owner() -> str:
    return os.environ.get(OWNER_ENV, "").strip() or DEFAULT_OWNER


def _from_gh(item: dict) -> dict:
    return {
        "name": item.get("name", ""),
        "description": item.get("description") or "",
        "language": (item.get("primaryLanguage") or {}).get("name") or "",
        "private": bool(item.get("isPrivate")),
        "archived": bool(item.get("isArchived")),
        "fork": bool(item.get("isFork")),
        "pushedAt": item.get("pushedAt") or "",
        "url": item.get("url") or "",
        "stars": item.get("stargazerCount") or 0,
    }


def _from_api(item: dict) -> dict:
    return {
        "name": item.get("name", ""),
        "description": item.get("description") or "",
        "language": item.get("language") or "",
        "private": bool(item.get("private")),
        "archived": bool(item.get("archived")),
        "fork": bool(item.get("fork")),
        "pushedAt": item.get("pushed_at") or "",
        "url": item.get("html_url") or "",
        "stars": item.get("stargazers_count") or 0,
    }


def sort_repos(repos: list[dict]) -> list[dict]:
    """Most recently pushed first; archived repositories last."""
    newest_first = sorted(repos, key=lambda r: r["pushedAt"], reverse=True)
    return sorted(newest_first, key=lambda r: r["archived"])


def _via_gh(who: str) -> list[dict] | None:
    gh = shutil.which("gh")
    if not gh:
        return None
    try:
        out = subprocess.run(
            [gh, "repo", "list", who, "--limit", "1000", "--json", GH_FIELDS],
            capture_output=True, text=True, timeout=30, check=True,
        ).stdout
        return [_from_gh(i) for i in json.loads(out)]
    except (subprocess.SubprocessError, OSError, ValueError):
        return None


async def _via_api(who: str) -> list[dict]:
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "cq-os"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
        url = "https://api.github.com/user/repos?affiliation=owner&per_page=100"
    else:
        url = f"https://api.github.com/users/{who}/repos?type=owner&per_page=100"
    repos: list[dict] = []
    async with httpx.AsyncClient(timeout=10, headers=headers) as client:
        for page in range(1, 21):
            r = await client.get(f"{url}&page={page}")
            r.raise_for_status()
            batch = r.json()
            repos += [_from_api(i) for i in batch]
            if len(batch) < 100:
                break
    return repos


async def list_repos(refresh: bool = False) -> dict:
    who = owner()
    hit = _cache.get(who)
    if hit and not refresh and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    repos = _via_gh(who)
    source = "gh"
    if repos is None:
        repos = await _via_api(who)
        source = "api"
    result = {"source": source, "owner": who, "repos": sort_repos(repos)}
    _cache[who] = (time.time(), result)
    return result
