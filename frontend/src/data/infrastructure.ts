// Synthetic example inventory for the Infrastructure page. Shown with a Mock
// badge until the user saves their own inventory (which stays in localStorage /
// the local backend and is never committed). Machine names, address ranges and
// ports below are illustrative, not anyone's real network.
import type { Infra } from "../core/infra";

export const SEED_INFRA: Infra = {
  mock: true,
  networks: [
    { id: "home", name: "Home LAN", kind: "lan", cidr: "192.168.1.0/24", notes: "Router + switch at home." },
    { id: "tailnet", name: "Tailscale", kind: "vpn", cidr: "100.64.0.0/10", notes: "Private mesh for remote access to home machines." },
    { id: "cloud", name: "Cloud", kind: "cloud", notes: "Rented servers." },
    { id: "public", name: "Public", kind: "public", notes: "Managed hosting (static sites, repos)." },
  ],
  hosts: [
    { id: "nas", name: "NAS", kind: "nas", networks: ["home", "tailnet"], os: "NAS OS · Docker", notes: "Media, backups and long-running containers." },
    { id: "workstation", name: "Workstation", kind: "desktop", networks: ["home", "tailnet"], os: "Windows 11", notes: "Day-to-day development." },
    { id: "pi", name: "Raspberry Pi", kind: "pi", networks: ["home"], os: "Debian" },
    { id: "laptop", name: "Laptop", kind: "laptop", networks: ["tailnet"], os: "Windows / macOS" },
    { id: "phone", name: "Phone", kind: "phone", networks: ["tailnet"] },
    { id: "vps", name: "VPS", kind: "vps", networks: ["cloud", "tailnet"], os: "Ubuntu · Docker" },
    { id: "pages", name: "GitHub Pages", kind: "hosted", networks: ["public"] },
    { id: "github", name: "GitHub", kind: "hosted", networks: ["public"] },
  ],
  services: [
    { id: "jellyfin", name: "Jellyfin", host: "nas", kind: "self-hosted", port: 8096, appId: "jellyfin", status: "up" },
    { id: "audiobooks", name: "Audiobook app", host: "nas", kind: "project", port: 13378, appId: "audiobooks", status: "up" },
    { id: "manga", name: "Manga reader", host: "nas", kind: "self-hosted", port: 8080, appId: "manga", status: "up" },
    { id: "ebooks", name: "Ebook reader", host: "nas", kind: "self-hosted", port: 8083, appId: "ebooks", status: "slow" },
    { id: "research-db", name: "Research database", host: "nas", kind: "project", appId: "research-db", status: "up", notes: "Anonymized; encrypted volume." },
    { id: "backups", name: "Backups", host: "nas", kind: "infra", status: "up" },
    { id: "cqos-dev", name: "CQ OS dev", host: "workstation", kind: "dev", port: 5173, status: "up" },
    { id: "cqos-api", name: "CQ OS API", host: "workstation", kind: "dev", port: 8000, status: "up" },
    { id: "whisper", name: "Whisper (local)", host: "workstation", kind: "infra", status: "unknown" },
    { id: "pihole", name: "Pi-hole", host: "pi", kind: "infra", port: 80, status: "up" },
    { id: "homeassistant", name: "Home Assistant", host: "pi", kind: "self-hosted", port: 8123, status: "up" },
    { id: "habits", name: "Habit tracker", host: "vps", kind: "project", appId: "habits", status: "up" },
    { id: "finance", name: "Finance dashboard", host: "vps", kind: "project", appId: "finance", status: "up" },
    { id: "cqos-demo", name: "CQ OS demo", host: "pages", kind: "project", url: "https://cjqu001.github.io/cqOS/", status: "up" },
    { id: "website", name: "Personal website", host: "pages", kind: "project", appId: "website", status: "up" },
    { id: "repos", name: "Repositories", host: "github", kind: "infra", appId: "github", status: "up" },
  ],
  projects: [
    { id: "cqos", name: "CQ OS", code: "github", dev: "workstation", deployed: "pages", data: "SQLite · Workstation" },
    { id: "habits", name: "Habit tracker", code: "github", dev: "workstation", deployed: "vps", data: "Postgres · VPS" },
    { id: "audiobooks", name: "Audiobook app", code: "github", dev: "workstation", deployed: "nas", data: "NAS media share" },
    { id: "research-db", name: "Research database", code: "Local repo", dev: "workstation", deployed: "nas", data: "NAS · encrypted" },
    { id: "website", name: "Personal website", code: "github", dev: "laptop", deployed: "pages", data: "Markdown in repo" },
  ],
};
