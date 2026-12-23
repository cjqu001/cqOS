"""Every module this server knows, by name. To add one: write the file, import it, add it here (MCP_MODULES.md)."""

from . import dashboard, habits, tasks

AVAILABLE = {m.name: m for m in (tasks.module, habits.module, dashboard.module)}
