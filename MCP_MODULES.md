# MCP modules

The server is one process with independent modules. Each has its own tools and its own permissions. Setup: [CHATGPT_INTEGRATION.md](CHATGPT_INTEGRATION.md).

| Module | Tools | Data lives in |
|---|---|---|
| `tasks` | `list_tasks` `get_task` `search_tasks` `create_task` `update_task` `complete_task` `reopen_task` `delete_task` · `list_projects` `get_project` `create_project` `update_project` `archive_project` | CQ OS backend |
| `habits` | `list_habits` `get_habit` `log_habit` `undo_habit_log` `get_today_habits` `get_remaining_habits` `get_habit_history` `get_habit_streak` `get_habit_statistics` `get_weekly_habits` `get_monthly_habits` `create_habit` `update_habit` `archive_habit` | Habit Tracker |
| `dashboard` | `get_daily_briefing` `get_daily_progress` `get_weekly_review` `get_outstanding_items` `get_dashboard_summary` | Nowhere; it combines the others |

## Rules the numbers follow

- **Days** are New York days (`CQOS_MCP_TIMEZONE`), whatever clock the machines have.
- **Habit done:** a number habit reaches its daily target; a checkbox is ticked; a measurement has a reading.
- **Streak:** consecutive days with anything logged, as the Habit Tracker counts it. Today still open doesn't break it; a day marked missed does.
- **Completion rate:** days done out of days since the habit began. Today counts once it is done.
- **Daily progress:** habits done plus tasks finished today, out of all habits plus tasks finished, due, overdue or planned.
- **High priority:** priority 1 or marked important.

## Files

```
mcp_server/
  core.py        Module, Context, permissions, audit, confirmation, name matching
  server.py      builds the app; one client per outside app
  auth.py        sign-in          store.py   its own SQLite file
  clients/       adapters: cqos.py, tracker.py
  modules/       tasks.py, habits.py, dashboard.py; __init__.py lists them
  tests/         run on temporary databases
```

## Add a module

Calendar, notes, knowledge base, academic projects and time tracking are not built. Each would follow these steps; no existing module changes.

1. **Adapter.** `clients/notes.py`: a class around an `httpx.Client` that calls the app's own API. Never open another app's database. Add it to `build_context` in `server.py`.
2. **Module.** `modules/notes.py`:
   ```python
   from ..core import Context, Module, match

   module = Module("notes", "Notes", "notes")  # creates the permissions notes.read and notes.write

   @module.tool()
   def search_notes(ctx: Context, query: str) -> dict:
       """Find notes by words. ChatGPT reads this text to decide when to use the tool."""
       return {"notes": ctx.clients["notes"].search(query)}

   @module.tool(write=True, destructive=True)
   def delete_note(ctx: Context, note: str, confirmation_code: str | None = None) -> dict:
       """Move a note to the trash. Asks first."""
       n = match(ctx.clients["notes"].all(), note, "note")
       if ask := ctx.confirm(confirmation_code, f"delete_note:{n['id']}", f"Delete “{n['name']}”."):
           return ask
       ctx.clients["notes"].trash(n["id"])
       return {"status": "deleted"}

   def _daily(ctx, first, last) -> dict:  # optional: its part of the briefing
       return {"done": 0, "total": 0, "written_today": []}

   module.daily = _daily
   ```
3. **Register.** Add it to `AVAILABLE` in `modules/__init__.py`, and its name to the default `modules` in `config.py`. If you set `CQOS_MCP_MODULES`, add it there too.
4. **Test.** Add `tests/test_notes.py`, and the new tool names to `test_tool_list_matches_the_handoff`.
5. **Deploy.** Rebuild, then reconnect in ChatGPT and tick the new permission. Existing connections don't get it by themselves.

The framework already gives every tool its permission check, audit entry, error message, read/write label for ChatGPT, and one-at-a-time writes. A module must do these itself:

- Return the state read back from the app, not the state it asked for.
- Make a repeated request harmless.
- Use `ctx.confirm` before removing or hiding anything, and keep it recoverable.
- Use `ctx.today()`, never the machine's date.
- Raise `UserError` with a sentence the user can act on.

## Tests

```powershell
python -m pytest mcp_server/tests -q
```

The CQ OS backend runs in-process; the Habit Tracker is a small stand-in (`tests/fake_tracker.py`). To test against the real tracker code, copy its `app.py` and `templates` to a folder and point `CQOS_TRACKER_SRC` at it. The database is still temporary.
