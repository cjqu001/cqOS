#!/usr/bin/env node
// Generates the visual documentation from the real application:
//   docs/screenshots/*.png      desktop (1920×1080) and mobile (390×844) screenshots
//   docs/diagrams/*.svg         standalone diagrams (CSS variables resolved)
//   docs/workflows/*.svg        workflow diagrams
//   docs/CQ-OS-Design-Book.pdf  the visual design book
//
// Uses your installed Chrome/Chromium through playwright-core (no browser download).
// Usage: node scripts/capture.mjs            (builds the demo first)
//        CHROME_PATH=/path/to/chrome node scripts/capture.mjs
import { spawn, execSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FRONTEND = join(ROOT, "frontend");
const DOCS = join(ROOT, "docs");
const SHOTS = join(DOCS, "screenshots");
const DIAG = join(DOCS, "diagrams");
const FLOWS = join(DOCS, "workflows");
const BOOK_DIR = join(DOCS, "design-book");
[SHOTS, DIAG, FLOWS, BOOK_DIR].forEach((d) => mkdirSync(d, { recursive: true }));

const PORT = 4179;
const BASE = `http://127.0.0.1:${PORT}/cqOS/`;
const VERSION = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
const DEMO_URL = "https://cjqu001.github.io/cqOS/";
const REPO_URL = "https://github.com/cjqu001/cqOS";

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error("Chrome/Chromium not found — set CHROME_PATH");
  return found;
}

const DESKTOP = [
  ["01-dashboard", "/today"], ["02-launcher", "/launcher"], ["03-launcher-edit", "/launcher?configure=jellyfin"],
  ["04-gtd-inbox", "/inbox"], ["05-tasks-engage", "/tasks?view=engage"], ["06-weekly-review", "/review"],
  ["07-projects", "/projects"], ["08-projects-kanban", "/projects?view=kanban"], ["09-projects-timeline", "/projects?view=timeline"],
  ["10-project-research", "/projects/p1"], ["11-project-collaboration", "/projects/p1?tab=team"], ["12-academic-writing", "/writing"],
  ["13-research-hub", "/research"], ["14-zotero", "/zotero"], ["15-files", "/files?area=suggestions"], ["16-email", "/email"],
  ["17-calendar", "/calendar"], ["18-knowledge", "/knowledge"], ["19-voice", "/voice"], ["20-ecosystem-map", "/map"],
  ["21-architecture", "/architecture"], ["23-settings", "/settings?tab=integrations"], ["24-media", "/media"],
  ["25-habits", "/habits"], ["27-infrastructure", "/infra"], ["30-system-map", "/system"],
];
const MOBILE = [["m01-dashboard", "/today"], ["m02-launcher", "/launcher"], ["m03-voice", "/voice"], ["m04-inbox", "/inbox"], ["m05-project", "/projects/p1"], ["m06-tasks", "/tasks"], ["m07-upcoming", "/tasks?view=upcoming"]];
const DIAGRAMS = [
  ["/architecture", "system-architecture"], ["/architecture?tab=layers", "layers"], ["/architecture?tab=collaboration", "collaboration"],
  ["/architecture?tab=sitemap", "sitemap"],
];

async function waitForServer(url, ms = 30000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`server did not start: ${url}`);
}

async function go(page, route) {
  await page.goto(`${BASE}#${route}`);
  await page.waitForSelector("main .page");
  await page.waitForTimeout(350);
}

/** Screenshot a whole page: the app scrolls inside .content, so let the shell grow to its content first. */
async function shotFull(page, path) {
  const style = await page.addStyleTag({ content: ".shell { grid-template-rows: auto !important; }" });
  await page.screenshot({ path, fullPage: true });
  await style.evaluate((el) => el.remove());
}

/** Serialize an on-page SVG into a standalone file with all CSS variables resolved. */
async function exportSvg(page, selector) {
  return page.evaluate((sel) => {
    const src = document.querySelector(sel);
    if (!src) return null;
    const clone = src.cloneNode(true);
    const a = src.querySelectorAll("*");
    const b = clone.querySelectorAll("*");
    const props = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "fill-opacity", "opacity", "font-size", "font-weight", "stop-color", "stop-opacity"];
    a.forEach((el, i) => {
      const cs = getComputedStyle(el);
      const out = b[i];
      props.forEach((p) => { const v = cs.getPropertyValue(p); if (v && v !== "normal") out.setAttribute(p, v); });
      out.removeAttribute("style");
      out.removeAttribute("class");
      out.removeAttribute("tabindex");
    });
    clone.removeAttribute("style");
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("font-family", "Segoe UI, system-ui, -apple-system, Roboto, Arial, sans-serif");
    return clone.outerHTML;
  }, selector);
}

async function main() {
  if (!process.argv.includes("--no-build")) {
    console.log("Building demo…");
    execSync("npx vite build --mode demo --outDir dist-demo", { cwd: FRONTEND, stdio: "inherit" });
  }
  const server = spawn("npx", ["vite", "preview", "--mode", "demo", "--outDir", "dist-demo", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: FRONTEND, shell: true, stdio: "ignore" });
  try {
    await waitForServer(BASE);
    const browser = await chromium.launch({ executablePath: chromePath(), headless: true });

    // --- Desktop screenshots (light theme) ---
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, colorScheme: "light" });
    const page = await ctx.newPage();
    await page.goto(BASE);
    await page.evaluate(() => localStorage.clear());
    for (const [name, route] of DESKTOP) {
      await go(page, route);
      if (route.includes("tab=team")) { await page.getByRole("tab", { name: /Collaboration/ }).click(); await page.waitForTimeout(150); await page.getByLabel("Preview as").selectOption({ index: 1 }); }
      await page.screenshot({ path: join(SHOTS, `${name}.png`) });
      console.log("shot", name);
    }
    // Voice HUD in action (typed command through the same pipeline)
    await go(page, "/voice");
    await page.getByLabel("Typed command").fill("add task call the lab about the results");
    await page.getByLabel("Typed command").press("Enter");
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS, "26-voice-command-result.png") });
    await go(page, "/voice");
    await page.getByRole("button", { name: /Run \d+ checks/ }).click();
    await page.waitForTimeout(200);
    await shotFull(page, join(SHOTS, "27-voice-self-test.png"));
    // Command palette
    await go(page, "/today");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("telehealth");
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SHOTS, "28-command-palette.png") });
    await page.keyboard.press("Escape");
    // Dark theme dashboard
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("cqos.v1.settings") || "{}"); localStorage.setItem("cqos.v1.settings", JSON.stringify({ ...s, theme: "dark" })); });
    await go(page, "/today"); await page.reload(); await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS, "29-dashboard-dark.png") });
    await page.evaluate(() => localStorage.clear());

    // Full-page dashboard for the book
    await go(page, "/today"); await page.reload(); await page.waitForTimeout(400);
    await shotFull(page, join(SHOTS, "00-dashboard-full.png"));

    // --- Diagrams ---
    for (const [route, id] of DIAGRAMS) {
      await go(page, route);
      const svg = await exportSvg(page, `svg[data-diagram="${id}"]`);
      if (svg) { writeFileSync(join(DIAG, `${id}.svg`), svg); console.log("svg", id); }
    }
    await go(page, "/map");
    writeFileSync(join(DIAG, "ecosystem-mindmap.svg"), await exportSvg(page, ".map-wrap svg"));
    console.log("svg ecosystem-mindmap");
    await go(page, "/architecture?tab=workflows");
    const flowIds = await page.$$eval("svg[data-diagram^='wf-']", (els) => els.map((e) => e.getAttribute("data-diagram")));
    for (const id of flowIds) {
      writeFileSync(join(FLOWS, `${id}.svg`), await exportSvg(page, `svg[data-diagram="${id}"]`));
    }
    console.log("workflows", flowIds.length);
    // Detailed branch submaps
    await go(page, "/architecture?tab=submaps");
    const subIds = await page.$$eval("svg[data-diagram^='submap-']", (els) => els.map((e) => e.getAttribute("data-diagram")));
    for (const id of subIds) writeFileSync(join(DIAG, `${id}.svg`), await exportSvg(page, `svg[data-diagram="${id}"]`));
    console.log("submaps", subIds.length);
    await ctx.close();

    // --- Mobile screenshots ---
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light" });
    const mpage = await mctx.newPage();
    for (const [name, route] of MOBILE) {
      await go(mpage, route);
      await mpage.screenshot({ path: join(SHOTS, `${name}.png`) });
      console.log("mobile", name);
    }
    await mctx.close();

    // --- Design book PDF ---
    const commit = (() => { try { return execSync("git rev-parse --short HEAD", { cwd: ROOT }).toString().trim(); } catch { return "uncommitted"; } })();
    const html = buildBook({ commit });
    const bookHtml = join(BOOK_DIR, "book.html");
    writeFileSync(bookHtml, html);
    const bctx = await browser.newContext();
    const bpage = await bctx.newPage();
    await bpage.goto(pathToFileURL(bookHtml).href);
    await bpage.waitForTimeout(800);
    await bpage.pdf({ path: join(DOCS, "CQ-OS-Design-Book.pdf"), format: "Letter", landscape: true, printBackground: true, margin: { top: "0", bottom: "0", left: "0", right: "0" } });
    console.log("pdf docs/CQ-OS-Design-Book.pdf");
    await browser.close();
  } finally {
    server.kill();
    if (process.platform === "win32") { try { execSync(`for /f "tokens=5" %a in ('netstat -ano ^| findstr :${PORT} ^| findstr LISTENING') do taskkill /F /PID %a`, { stdio: "ignore", shell: "cmd.exe" }); } catch { /* ignore */ } }
  }
}

// ---------------------------------------------------------------------------
const SUBMAPS = [
  ["productivity", "Productivity"], ["finance", "Finance"], ["media", "Media"], ["communication", "Communication"],
  ["research", "Academic research"], ["writing", "Academic writing"], ["projects", "Project management"], ["knowledge", "Knowledge"],
  ["files", "Files & NAS"], ["publishing", "Publishing"], ["dev", "Software development"], ["ai", "Local AI"],
  ["collab", "Collaboration"], ["infra", "Shared infrastructure"],
];
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

function buildBook({ commit }) {
  const today = new Date().toISOString().slice(0, 10);
  const img = (f, cap, cls = "") => `<figure class="${cls}"><img src="../screenshots/${f}.png" alt="${cap}"><figcaption>${cap}</figcaption></figure>`;
  const svg = (dir, f, cap) => `<figure><img src="../${dir}/${f}.svg" alt="${cap}"><figcaption>${cap}</figcaption></figure>`;
  const flows = readdirSync(FLOWS).filter((f) => f.endsWith(".svg")).map((f) => f.replace(".svg", ""));
  const flowTitles = {
    "wf-gtd": "GTD — capture through completion", "wf-morning": "Morning dashboard review", "wf-email": "Email-to-task conversion",
    "wf-voice": "Voice command processing", "wf-research": "Research project development", "wf-litreview": "Literature review",
    "wf-cowriting": "Collaborative academic writing", "wf-publish": "Manuscript publication", "wf-files": "File organization",
    "wf-register": "Application registration", "wf-demo": "GitHub demonstration publishing",
  };
  const page = (n, title, body, kicker = "") => `<section class="page"><header><span class="n">${String(n).padStart(2, "0")}</span><div><div class="kicker">${kicker}</div><h2>${title}</h2></div><span class="brand">CQ OS · Design Book v${VERSION}</span></header><div class="body">${body}</div><footer>${DEMO_URL} · commit ${commit} · ${today}</footer></section>`;
  const sections = [
    page(2, "Project vision", `<div class="two"><div class="big"><p class="lead">One calm command center for a busy clinical, academic and personal life — <b>self-hosted</b>, <b>voice-controlled</b>, and built to <b>integrate before rebuilding</b>.</p><ul class="pts"><li><b>Integrate, don’t replace.</b> Existing apps (habit tracker, financial dashboard, Jellyfin, readers, audiobook app, website, research DB) stay independent; CQ OS links, embeds or connects through adapters.</li><li><b>Own your runtime.</b> Free, open-source dependencies. No subscriptions, no paid APIs, no cloud AI at runtime. Speech recognition runs on your own hardware.</li><li><b>GTD at the core.</b> Capture → clarify → organize → reflect → engage, with habits kept separate.</li><li><b>Projects as containers.</b> Tasks, emails, Zotero references, manuscripts, files and repos referenced from one project dashboard — never duplicated.</li><li><b>Collaboration by project.</b> Co-authors see only the projects they’re invited to.</li></ul></div>${img("01-dashboard", "The Today dashboard: habits → work → important")}</div>${svg("diagrams", "layers", "Three layers: command center · application ecosystem · shared infrastructure")}`, "Why CQ OS exists"),
    page(3, "Complete ecosystem overview", svg("diagrams", "ecosystem-mindmap", "Ecosystem mind map — CQ OS at the center; colours = existing, Phase 1, future, external, infrastructure"), "Mind map"),
    page(4, "Dashboard", `<div class="two tall" style="grid-template-columns: 2.6fr 1fr">${img("01-dashboard", "Desktop dashboard at 1920 px — 1 Habits · 2 Work to do · 3 Important, then favorites, briefing, calendar, email, projects, waiting-for, deadlines, GTD inbox, documents, research, finance")}${img("m01-dashboard", "iPhone — same priorities, bottom tab bar with push-to-talk", "phone")}</div>`, "Mockup · implemented"),
    page(5, "Application launcher", `<div class="two tall">${img("02-launcher", "Launcher grouped by category; status dots, favorites, integration level")}${img("03-launcher-edit", "Add/edit dialog — name, URL, icon, category, aliases, integration level, open-in, embed, availability")}</div><p class="note">Every application in the registry automatically becomes a voice command (“open jellyfin”) and a palette entry — no code changes. Drag tiles (or Alt+←/→) to reorder; favorites appear on the dashboard and pinned apps in the top bar.</p>`, "Mandatory Phase 1 feature"),
    page(6, "Existing self-hosted applications", `${svg("diagrams", "submap-media", "Media submap")}<table><tr><th>Application</th><th>Status</th><th>How CQ OS connects</th></tr>${[["Habit tracker", "Existing", "Link/embed now · API adapter Phase 2 · dashboard priority 1"], ["Financial dashboard", "Existing", "Link only (by design) · optional summary"], ["Audiobook web app", "Existing", "Launcher + voice"], ["Jellyfin", "Existing", "Launcher + availability · ‘continue watching’ later"], ["Manga readers / ebook reader", "Existing", "Launcher + voice"], ["Personal website & blog", "Existing", "Launcher · draft workflow"], ["Anonymized research DB", "Existing", "Link only · aggregate counts later"]].map((r) => `<tr><td>${r[0]}</td><td><span class="pill ex">${r[1]}</span></td><td>${r[2]}</td></tr>`).join("")}</table>`, "Integrate before rebuilding"),
    page(7, "Project management", `<div class="two">${img("07-projects", "All projects — next action, progress, deadline, team, attention flags")}${img("08-projects-kanban", "Kanban by status")}</div><div class="two">${img("09-projects-timeline", "Timeline with milestones")}${img("10-project-research", "Individual research project dashboard")}</div>`, "Prototype · fictional data"),
    page(8, "Academic writing", `${img("12-academic-writing", "Manuscript editor — IMRaD outline, word target, comments, Zotero citations, versions, export")}<p class="note">Phase 1: structured sections, autosave, comments, versions, citation insertion and Markdown export. Phase 5: ProseMirror/Tiptap + Yjs real-time co-editing, track changes, citeproc-js/CSL and Pandoc DOCX/PDF/LaTeX export.</p>`, "Replacing Word for manuscripts"),
    page(9, "Research ecosystem", `<div class="two">${img("13-research-hub", "Research hub")}${img("14-zotero", "Zotero library — collections, cite keys, Vancouver/APA, cite in manuscript")}</div>${svg("workflows", "wf-research", "Research project development")}`, "Zotero · manuscripts · data"),
    page(10, "Collaboration model", `${svg("diagrams", "collaboration", "Personal dashboard vs shared project workspaces — the access boundary")}${img("11-project-collaboration", "Project-level access and ‘preview as collaborator’", "half")}`, "Shared workspaces"),
    page(11, "GTD workflow", `${svg("workflows", "wf-gtd", "Capture through completion")}<div class="two">${img("04-gtd-inbox", "Clarify one item at a time")}${img("05-tasks-engage", "Engage — context, time, energy; deadlines vs suggested priority")}</div>`, "Getting Things Done"),
    page(12, "Voice assistant workflow", `${svg("workflows", "wf-voice", "Voice command processing — all local")}<div class="two">${img("26-voice-command-result", "Microphone status, recognized speech, interpreted command, result")}${img("27-voice-self-test", "Self-test of every handoff command")}</div>`, "Functional in Phase 1"),
    page(13, "System architecture", `${svg("diagrams", "system-architecture", "Hosting vs access — what runs on the desktop, what stays on the NAS, which external services connect through adapters, and how the public demo is published")}`, "How it fits together"),
    page(14, "Infrastructure & device map", `<div class="two"><div><table><tr><th>Device</th><th>Role</th><th>Access</th></tr><tr><td>Desktop (RTX GPU)</td><td>Hosts CQ OS frontend + backend, SQLite, local Whisper, future Ollama/Piper</td><td>Browser on localhost / LAN</td></tr><tr><td>NAS</td><td>Hosts Jellyfin, readers, audiobook app, file shares; optional Docker host for CQ OS</td><td>LAN URLs in the launcher</td></tr><tr><td>Laptop</td><td>Client</td><td>LAN or tunnel/VPN</td></tr><tr><td>iPhone / iPad</td><td>Client · push-to-talk voice</td><td>Safari over HTTPS (tunnel for remote)</td></tr><tr><td>GitHub</td><td>Code + Actions + Pages demo</td><td>Public demo URL</td></tr><tr><td>Cloudflare (optional)</td><td>DNS / tunnel for your domain</td><td>Remote access later</td></tr></table><p class="note">CQ OS never depends on GitHub or Claude to run. Hosting (where software runs) is kept separate from access (how you reach it).</p></div>${img("m03-voice", "Voice on iPhone (push-to-talk)", "phone")}</div>`, "Desktop · NAS · laptop · iPhone · iPad"),
    ...chunk(SUBMAPS, 4).map((group, gi) => page(15, `Integration mind map — detailed submaps (${gi + 1}/${Math.ceil(SUBMAPS.length / 4)})`, `<div class="grid2 sub">${group.map(([id, name]) => svg("diagrams", `submap-${id}`, name)).join("")}</div>`, "Every existing and proposed application")),
    page(16, "Application sitemap", svg("diagrams", "sitemap", "Every CQ OS route and how the launcher reaches independent apps"), "Routes"),
    page(17, "Current implementation status", `<table><tr><th>Area</th><th>Status</th><th>Notes</th></tr>${[["Dashboard, launcher, navigation, palette", "Working", "Local persistence; backend write-through"], ["Voice navigation", "Working", "faster-whisper on device; 24/24 synthesized commands transcribed & routed; live mic to verify on your hardware"], ["GTD inbox, tasks, reviews", "Working", "Local data"], ["Projects + collaboration preview", "Working (prototype)", "Fictional data; accounts in Phase 4"], ["Academic writing", "Prototype", "Rich text/co-editing in Phase 5"], ["Email, calendar, Zotero, GitHub, files", "Mock integrations", "Clearly labelled ‘Mock’"], ["Backend", "Working", "FastAPI · SQLite · health checks · transcription"], ["Tests", "Passing", "99 frontend + 6 backend tests in CI"]].map((r) => `<tr><td>${r[0]}</td><td><span class="pill ${r[1].startsWith("Mock") ? "mock" : r[1].startsWith("Prototype") || r[1].includes("prototype") ? "proto" : "ok"}">${r[1]}</span></td><td>${r[2]}</td></tr>`).join("")}</table>${img("23-settings", "Integration adapters — mock vs live, by phase", "half")}`, `v${VERSION} · ${today}`),
    page(18, "GitHub & public demo", `<div class="two"><div><p class="lead">Open the live demo — no install, no account, synthetic data only:</p><p class="url">${DEMO_URL}</p><p>Standalone single-file version: <b>${DEMO_URL}CQ-OS-Preview.html</b></p><p>Repository: <b>${REPO_URL}</b> (About → Website links to the demo)</p>${svg("workflows", "wf-demo", "Every push to main is tested; only green builds deploy")}</div>${img("20-ecosystem-map", "Interactive ecosystem map in the demo")}</div>`, "Share with collaborators"),
    page(19, "Next development milestones", `<ol class="steps"><li><b>Tell CQ OS where your apps live.</b> Enter URLs for the habit tracker, financial dashboard, Jellyfin, readers, audiobook app, NAS, website, blog and research DB in the launcher.</li><li><b>Habit tracker adapter.</b> Embed or connect its API so dashboard priority 1 shows real data.</li><li><b>Calendars & mail.</b> Google OAuth client (your account) → Calendar + Gmail; Outlook via Microsoft Graph (institutional approval may be required).</li><li><b>GPU Whisper.</b> Install CUDA runtime wheels (cuBLAS/cuDNN) for faster, larger models.</li><li><b>Deploy on desktop/NAS.</b> Docker compose + HTTPS (Cloudflare Tunnel or Tailscale) for iPhone access.</li><li><b>Phase 3.</b> Obsidian vault + Zotero local API + NAS indexer → universal search.</li></ol>${svg("workflows", "wf-register", "Application registration — how to add an app")}`, "Recommended order"),
    page(20, "Appendix — workflows", `<div class="grid2">${flows.filter((f) => !["wf-gtd", "wf-voice", "wf-research", "wf-demo", "wf-register"].includes(f)).map((f) => svg("workflows", f, flowTitles[f] ?? f)).join("")}</div>`, "Morning review · email · literature · writing · publication · files"),
    page(21, "Appendix — more screens", `<div class="grid3">${["29-dashboard-dark", "06-weekly-review", "15-files", "16-email", "17-calendar", "18-knowledge", "24-media", "25-habits", "28-command-palette"].map((f) => img(f, f.replace(/^\d+-/, "").replace(/-/g, " "))).join("")}</div>`, "Screens"),
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>CQ OS Design Book</title><style>
  @page { size: 11in 8.5in; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif; color: #16191d; font-size: 11pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 11in; height: 8.5in; padding: 0.45in 0.5in 0.4in; page-break-after: always; display: flex; flex-direction: column; overflow: hidden; position: relative; }
  header { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #0f766e; padding-bottom: 8px; margin-bottom: 12px; }
  header .n { font-size: 26pt; font-weight: 750; color: #0f766e; width: 52px; }
  header h2 { margin: 0; font-size: 19pt; font-weight: 680; letter-spacing: -0.01em; }
  header .kicker { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .08em; color: #7a838e; font-weight: 600; }
  header .brand { margin-left: auto; font-size: 8.5pt; color: #7a838e; }
  .body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
  footer { font-size: 8pt; color: #7a838e; border-top: 1px solid #e2e5e9; padding-top: 6px; margin-top: 8px; }
  figure { margin: 0; display: flex; flex-direction: column; min-height: 0; }
  figure img { max-width: 100%; max-height: 100%; object-fit: contain; border: 1px solid #e2e5e9; border-radius: 6px; background: #fff; min-height: 0; }
  figcaption { font-size: 8.5pt; color: #4a525c; margin-top: 4px; }
  .body > figure { flex: 1; } .body > figure img { flex: 1; }
  .two { display: grid; grid-template-columns: 1.35fr 1fr; gap: 14px; min-height: 0; flex: 1; }
  .two > figure img { max-height: 3.0in; }
  .two.tall > figure img { max-height: 5.4in; }
  .grid2.sub figure img { max-height: 2.75in; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; flex: 1; min-height: 0; }
  .grid2 figure img { max-height: 2.7in; }
  .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .grid3 figure img { max-height: 1.95in; }
  .phone img { max-height: 3.6in !important; width: auto; align-self: center; }
  .half img { max-height: 2.4in !important; }
  .lead { font-size: 13.5pt; line-height: 1.45; margin: 0 0 10px; }
  .pts { padding-left: 18px; line-height: 1.5; font-size: 10pt; } .pts li { margin-bottom: 5px; }
  .note { font-size: 9.5pt; color: #4a525c; background: #f4f5f7; border-left: 3px solid #0f766e; padding: 6px 10px; margin: 0; }
  table { border-collapse: collapse; width: 100%; font-size: 9.5pt; } th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid #e2e5e9; vertical-align: top; } th { color: #7a838e; font-weight: 600; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .05em; }
  .pill { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 8.5pt; font-weight: 600; }
  .pill.ex { background: #e7eefd; color: #2563eb; } .pill.ok { background: #e5f4ea; color: #15803d; } .pill.mock { background: #fdf3e1; color: #b45309; } .pill.proto { background: #f0e9fd; color: #7c3aed; }
  .url { font-size: 18pt; font-weight: 700; color: #0f766e; margin: 4px 0 12px; }
  .steps { line-height: 1.5; font-size: 10.5pt; padding-left: 20px; } .steps li { margin-bottom: 6px; }
  .cover { background: linear-gradient(135deg, #0b3f3b 0%, #0f766e 55%, #14b8a6 100%); color: #fff; justify-content: space-between; padding: 0.8in; }
  .cover h1 { font-size: 54pt; margin: 0; letter-spacing: -0.02em; } .cover .sub { font-size: 18pt; opacity: .92; max-width: 7in; line-height: 1.35; }
  .cover .meta { font-size: 11pt; opacity: .9; line-height: 1.7; } .cover .mark { width: 84px; height: 84px; border-radius: 18px; background: #fff; color: #0f766e; display: grid; place-items: center; font-weight: 800; font-size: 28pt; }
  .toc { columns: 2; font-size: 10.5pt; line-height: 1.7; }
  </style></head><body>
  <section class="page cover"><div class="mark">CQ</div><div><h1>CQ OS</h1><p class="sub">Design Book — a self-hosted, voice-controlled personal operating system connecting productivity, finance, media, academic research, collaborative writing and local AI.</p></div><div class="meta">Version ${VERSION} · generated ${today} · commit ${commit}<br>Live demo: ${DEMO_URL}<br>Repository: ${REPO_URL}</div></section>
  <section class="page"><header><span class="n">00</span><div><div class="kicker">Contents</div><h2>What’s inside</h2></div><span class="brand">CQ OS · Design Book v${VERSION}</span></header><div class="body"><ol class="toc" start="1"><li>Cover</li><li>Project vision</li><li>Complete ecosystem overview</li><li>Dashboard mockup</li><li>Application launcher</li><li>Existing self-hosted applications</li><li>Project management interface</li><li>Academic writing interface</li><li>Research ecosystem</li><li>Collaboration model</li><li>GTD workflow</li><li>Voice assistant workflow</li><li>System architecture</li><li>Infrastructure and device map</li><li>Integration mind map</li><li>Application sitemap</li><li>Current implementation status</li><li>GitHub and public demo</li><li>Next development milestones</li><li>Appendix: workflows &amp; screens</li></ol><p class="note">Every screenshot in this book is the real Phase 1 application running with synthetic demonstration data. Diagrams are generated from the same source data as the app (<code>frontend/src/data</code>) so the book, demo, README and app stay consistent. Regenerate with <code>npm run docs</code>.</p><p class="note"><b>Legend used everywhere:</b> <span style="color:#2563eb">● Existing app</span> · <span style="color:#0f766e">● Phase 1 (built)</span> · <span style="color:#9333ea">● Future development (dashed)</span> · <span style="color:#c2410c">● External service</span> · <span style="color:#64748b">● Shared infrastructure</span></p></div><footer>${DEMO_URL} · commit ${commit} · ${today}</footer></section>
  ${sections.join("\n")}
  </body></html>`;
}

main().catch((e) => { console.error(e); process.exit(1); });
