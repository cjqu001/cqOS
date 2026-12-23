"""Settings, all from the environment (mcp_server/.env in Docker). No secret has a default."""

import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]


def _list(name: str, default: str = "") -> list[str]:
    return [x.strip() for x in os.environ.get(name, default).split(",") if x.strip()]


@dataclass
class Config:
    public_url: str = "http://localhost:8790"  # where ChatGPT reaches this server, without /mcp
    host: str = "127.0.0.1"
    port: int = 8790
    data_dir: Path = ROOT / "backend" / "data" / "mcp"
    cqos_url: str = "http://127.0.0.1:8000"
    habits_url: str = "http://home-nas:5055"
    profile: str = "CQ"
    timezone: str = "America/New_York"
    modules: list[str] = field(default_factory=lambda: ["tasks", "habits", "dashboard"])
    read_only: list[str] = field(default_factory=list)  # modules whose write tools are not offered at all
    hidden_habits: list[str] = field(default_factory=list)  # habit names never shown to ChatGPT
    redirect_prefixes: list[str] = field(default_factory=lambda: [
        "https://chatgpt.com/connector/oauth/", "https://chatgpt.com/connector_platform_oauth_redirect",
    ])

    def __post_init__(self) -> None:
        self.public_url = self.public_url.rstrip("/")
        self.cqos_url = self.cqos_url.rstrip("/")
        self.habits_url = self.habits_url.rstrip("/")
        self.data_dir = Path(self.data_dir)
        ZoneInfo(self.timezone)  # fail at start, not in the middle of a call
        p = urlparse(self.public_url)
        if p.path or p.query or not p.netloc:
            raise ValueError("CQOS_MCP_PUBLIC_URL must be just https://host[:port], without a path")
        if p.scheme != "https" and p.hostname not in ("localhost", "127.0.0.1"):
            raise ValueError("CQOS_MCP_PUBLIC_URL must be https")

    @property
    def resource(self) -> str:
        return f"{self.public_url}/mcp"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "mcp.sqlite3"

    @classmethod
    def from_env(cls) -> "Config":
        e = os.environ.get
        d = cls()
        return cls(
            public_url=e("CQOS_MCP_PUBLIC_URL") or d.public_url,
            host=e("CQOS_MCP_HOST") or d.host,
            port=int(e("CQOS_MCP_PORT") or d.port),
            data_dir=Path(e("CQOS_MCP_DATA") or d.data_dir),
            cqos_url=e("CQOS_API_URL") or d.cqos_url,
            habits_url=e("CQOS_HABITS_URL") or d.habits_url,
            profile=e("CQOS_MCP_PROFILE") or d.profile,
            timezone=e("CQOS_MCP_TIMEZONE") or d.timezone,
            modules=_list("CQOS_MCP_MODULES") or d.modules,
            read_only=_list("CQOS_MCP_READ_ONLY"),
            hidden_habits=_list("CQOS_MCP_HIDDEN_HABITS"),
            redirect_prefixes=d.redirect_prefixes + _list("CQOS_MCP_EXTRA_REDIRECTS"),
        )
