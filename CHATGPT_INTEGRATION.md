# CQ OS in ChatGPT

One private server (`mcp_server/`) gives ChatGPT your tasks, projects and habits through one connection. It costs nothing to run: no OpenAI API key, no hosting. CQ OS and the Habit Tracker keep all the data; nothing is copied.

```
ChatGPT ──https──> tunnel ──> cqos-mcp (Docker, 127.0.0.1:8790) ──> CQ OS backend  (127.0.0.1:8000)
                              sign-in, permissions, audit log   └─> Habit Tracker (home-nas:5055)
```

Only the MCP server gets a public address. It answers `/mcp`, the sign-in pages and `/healthz`; everything else is 404. The dashboards and databases stay private.

## What OpenAI's documentation says (checked 2026-12-23)

| Question | Answer |
|---|---|
| Custom MCP servers on **Plus** | **Not confirmed.** The [help article](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt) names only Business and Enterprise/Edu. The [developer guide](https://developers.openai.com/api/docs/guides/developer-mode) lists no plans. Forum users report it working on Plus. Step 1 below settles it for your account before anything is made public. |
| Mobile | Adding a custom server is web only. Whether one added on the web then works in the phone app isn't stated. |
| Voice | [Voice can use plugins and connected apps](https://help.openai.com/en/articles/20001274-chatgpt-voice), Plus included. Custom servers aren't mentioned, so test it. |
| Approving changes by voice | Not possible: "spoken approval is not supported". You tap Approve on the screen, so logging a habit fully hands-free will not work where ChatGPT asks. |
| Changes in general | ChatGPT asks before each change by default. You can remember the answer for one conversation. |

If Plus turns out not to allow it, don't upgrade for this alone: the same server works with any MCP client that supports remote servers and OAuth. Add that client's redirect address to `CQOS_MCP_EXTRA_REDIRECTS`.

## Connect

Run the commands in the repository folder on the computer that runs CQ OS.

1. **Check your account.** On chatgpt.com open **Plugins**, press **+**, and look for **Add custom MCP server**. If it isn't there, stop here.
2. **Create the settings file** (skip if `mcp_server/.env` exists): copy `mcp_server/.env.example` to `mcp_server/.env` and set `CQOS_MCP_PUBLIC_URL`.
3. **Start the server.**
   ```powershell
   docker compose -f mcp_server/docker-compose.yml up -d --build
   ```
4. **Choose the connection password** (12+ characters, used only here).
   ```powershell
   docker compose -f mcp_server/docker-compose.yml run --rm mcp set-password
   ```
5. **Open the tunnel** (this makes the MCP server, and only it, reachable from the internet).
   First sign the server's own Tailscale device (`cqos`) in, once. Open the link it prints and approve; the command ends by itself.
   ```powershell
   docker compose -f mcp_server/docker-compose.yml --profile login run --rm tailscale-login
   ```
   Then start it:
   ```powershell
   docker compose -f mcp_server/docker-compose.yml --profile tailscale up -d
   ```
   Set `CQOS_MCP_PUBLIC_URL` to the address `docker exec cqos-mcp-tailscale tailscale funnel status` shows, and run the second command again.
6. **Add it in ChatGPT.** **Plugins → + → Add custom MCP server**:
   - Name: `CQ OS`
   - Server URL: `CQOS_MCP_PUBLIC_URL` followed by `/mcp`
   - Authentication: **OAuth**, client credentials left empty (ChatGPT registers itself)
   - Accept the risk notice, then **Create as a plugin** and install it.
7. **Sign in** on the CQ OS page that opens: tick the permissions you want and enter the password from step 4.
8. **Try it.** In a new chat type `@`, pick CQ OS and ask "Give me my morning briefing".

### The tunnel

| Option | Cost | Use when |
|---|---|---|
| **Tailscale Funnel** (default) | Free | You have no domain. The server gets its own Tailscale device, so it uses port 443 while this computer's private `:443` and `:8443` stay as they are. On port 10000 ChatGPT's requests never arrived (2026-12-23). |
| Cloudflare Tunnel | Free, **but needs a domain on Cloudflare** | You already own one. Point a public hostname at `http://mcp:8790`, put the token in `mcp_server/.env` as `CLOUDFLARE_TUNNEL_TOKEN`, start with `--profile cloudflare`. Leave Cloudflare Access off for this hostname; ChatGPT can't pass it. Quick tunnels (trycloudflare.com) change address at every start and won't do. |
| [OpenAI Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) | Price and plans not stated | Not used: it needs an OpenAI Platform account and key. |

The computer has to be on, with Docker and the CQ OS backend running.

## What you can say

| You say | Tool |
|---|---|
| What do I need to do today? / Morning briefing | `get_daily_briefing` |
| Log my workout / Mark reading complete | `log_habit` without an amount |
| Log 30 minutes of exercise | `log_habit`, amount 30, unit minutes |
| What habits haven't I done today? | `get_remaining_habits` |
| How consistent have I been this month? | `get_monthly_habits` |
| What's my longest streak? | `get_habit_streak` |
| Add a task to redesign the IQMD protocols | `create_task` |
| Weekly productivity review | `get_weekly_review` |

All tools: [MCP_MODULES.md](MCP_MODULES.md).

## Safety

- **Sign-in:** OAuth 2.1 with PKCE. Only ChatGPT's redirect addresses are accepted. Access lasts an hour and renews; a connection unused for 90 days ends. Five wrong passwords lock sign-in for 15 minutes. Tokens are stored as hashes, the password as a scrypt hash.
- **Permissions per module:** `tasks.read`, `tasks.write`, `habits.read`, `habits.write`, `dashboard.read`, chosen when you sign in. The dashboard shows a module only if that module's read permission was given. `CQOS_MCP_READ_ONLY=habits` removes a module's changing tools altogether.
- **Private habits:** only the CQ profile is reachable. `CQOS_MCP_HIDDEN_HABITS` hides habits by name. Everything ChatGPT reads is sent to OpenAI, so **use this for medication or other health entries you don't want there.**
- **No duplicates:** the same amount within ten minutes, a ticked checkbox and a task with the same title are not entered twice.
- **Confirmation:** deleting a task, archiving a project or habit, and clearing a day logged elsewhere need a second call with a one-use code. All of them can be undone. No tool deletes anything for good.
- **Audit log:** every call, allowed or refused, with its arguments (so task text too), in the server's own volume.

Only sign in on the CQ OS page when you started it yourself. The page can't tell your ChatGPT account from someone else's.

## Look after it

```powershell
docker compose -f mcp_server/docker-compose.yml run --rm mcp check
```
```powershell
docker compose -f mcp_server/docker-compose.yml run --rm mcp audit --writes
```
```powershell
docker compose -f mcp_server/docker-compose.yml run --rm mcp sign-out
```
```powershell
docker compose -f mcp_server/docker-compose.yml stop tailscale
```

`check` tests both apps, `audit` shows what ChatGPT changed, `sign-out` ends every connection, the last one closes the public address.

| Problem | Fix |
|---|---|
| "The app behind … didn't answer" | Start CQ OS (`scripts/start.ps1`), or check the Habit Tracker container. Then run `check`. |
| "The CQ OS backend is running an old version" | Close the *CQ OS backend* window and run `scripts/start.ps1`. Project changes are refused until then, so they can't overwrite another device's. |
| ChatGPT can't reach the server | `docker exec cqos-mcp-tailscale tailscale funnel status` must say "Funnel on". Open `<public address>/healthz` in a browser. |
| `421` in the server log | `CQOS_MCP_PUBLIC_URL` differs from the address ChatGPT uses, port included. |
| New tools don't appear | Refresh the plugin's tools in ChatGPT, or remove and add it again. |

## Known limits

- The Habit Tracker has daily targets only, and no way to change a target or unit after a habit is created. The server says so rather than pretending.
- Undoing a decimal amount merges that day's entries into one; the day's total is right.
- Tests use temporary databases. Connecting from a real ChatGPT account is the one part they can't cover.
