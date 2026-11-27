# Application registry (launcher)

The launcher makes CQ OS the homepage for everything you self-host. All configuration happens in the UI — **no source code changes** — and is saved in the browser (and in SQLite when the backend runs).

![Launcher](docs/screenshots/02-launcher.png)

## Record

```ts
interface AppEntry {
  id: string;
  name: string;            // display name — also a voice phrase
  description: string;
  url: string;             // "" until you configure it
  route?: string;          // built-in CQ OS page, if any
  icon: string;            // lucide icon name, emoji, or image URL
  category: string;        // productivity · media · academic · communication · infrastructure · publishing · custom
  favorite: boolean;       // dashboard favorites strip
  pinned: boolean;         // top-bar dock
  order: number;           // drag-and-drop order
  aliases: string[];       // extra voice phrases ("movies", "media server")
  integration: 1|2|3|4|5|6;
  lifecycle: "existing" | "phase1" | "future" | "external" | "infrastructure";
  openIn: "same" | "new";
  embed: boolean;          // show inside CQ OS when allowed
  healthCheck: boolean;    // availability dot (needs backend)
}
```

## Everyday tasks
| I want to… | Do this |
|---|---|
| Set Jellyfin’s address | Launcher → pencil on Jellyfin → URL → Save (or say “open Jellyfin” — an unconfigured app opens its settings) |
| Add a new service | **Add application** → name, URL, icon, category → Add |
| Rename / change icon | Edit dialog; pick an icon or paste an emoji / favicon URL |
| Reorder | Drag tiles, or focus a tile and press **Alt ←/→** (Custom order view) |
| Favorite / pin | ☆ on the tile; “Pin to top bar” in the editor |
| New category | Editor → New category → Add |
| Rename a category | Edit mode → Rename next to the category heading |
| Remove | Editor → Remove → confirm (Undo appears for a few seconds) |
| Back up / move to another device | Export → JSON; Import on the other device |

## Voice integration
`buildCommands(apps)` creates one command per app with phrases `[name, ...aliases]`. Saying “open *name*”, “launch *alias*”, “take me to *name*” all work, with fuzzy matching for mis-hearings (“jelly fin”). Adding or renaming an app updates voice immediately.

## Opening behaviour
1. URL set and **Embedded** + built-in page → opens inside CQ OS.
2. URL set → opens in a new tab (or current tab).
3. No URL but a built-in page → opens the CQ OS page.
4. Neither → opens the editor so you can add the URL.

Pop-up blockers may stop a new tab opened after a voice command; CQ OS then shows a one-click “Open in new tab” toast.

## Default tiles
Productivity: Habit Tracker, Financial Dashboard, Projects, Tasks, Calendar · Media: Jellyfin, Manga Reader, Ebook Reader, Audiobooks · Academic & Research: Zotero, Obsidian, Academic Writing, Research Hub, Academic Articles, Research Database · Communication: Outlook, Gmail, WhatsApp · Infrastructure: NAS, GitHub, Other Self-hosted · Publishing: Personal Website, Blog.

Self-hosted URLs are intentionally blank placeholders; public services (Gmail, Outlook web, WhatsApp Web, GitHub, Zotero web) have their standard addresses.
