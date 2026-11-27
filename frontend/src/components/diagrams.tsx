// Data-driven SVG diagrams in the CQ OS visual language. Rendered in the app,
// exported to docs/diagrams/*.svg by scripts/capture.mjs, and placed in the PDF.
import type { ReactNode } from "react";
import { ROUTES } from "../core/commands";

type Tone = "accent" | "blue" | "violet" | "amber" | "red" | "slate" | "green";
const TONE: Record<Tone, string> = {
  accent: "var(--accent)", blue: "var(--blue)", violet: "var(--violet)", amber: "var(--amber)", red: "var(--red)", slate: "var(--slate)", green: "var(--green)",
};

function Box({ x, y, w, h, title, sub, tone = "slate", dashed, fill, fs = 13 }: { x: number; y: number; w: number; h: number; title: string; sub?: string; tone?: Tone; dashed?: boolean; fill?: boolean; fs?: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={8} fill={fill ? `color-mix(in srgb, ${TONE[tone]} 12%, var(--surface))` : "var(--surface)"} stroke={TONE[tone]} strokeWidth={1.6} strokeDasharray={dashed ? "5 4" : undefined} />
      <text x={x + w / 2} y={y + (sub ? h / 2 - 3 : h / 2 + 4.5)} textAnchor="middle" fontSize={fs} fontWeight={640} fill="var(--text)">{title}</text>
      {sub && <text x={x + w / 2} y={y + h / 2 + 13} textAnchor="middle" fontSize={fs - 2.5} fill="var(--text-3)">{sub}</text>}
    </g>
  );
}

function Group({ x, y, w, h, label, tone = "slate", children }: { x: number; y: number; w: number; h: number; label: string; tone?: Tone; children?: ReactNode }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={12} fill={`color-mix(in srgb, ${TONE[tone]} 5%, transparent)`} stroke={TONE[tone]} strokeOpacity={0.5} strokeWidth={1.4} />
      <text x={x + 14} y={y + 22} fontSize={12.5} fontWeight={700} fill={TONE[tone]} style={{ textTransform: "uppercase", letterSpacing: ".06em" }}>{label}</text>
      {children}
    </g>
  );
}

function Arrow({ d, tone = "slate", dashed, label, lx, ly }: { d: string; tone?: Tone; dashed?: boolean; label?: string; lx?: number; ly?: number }) {
  return (
    <g>
      <path d={d} fill="none" stroke={TONE[tone]} strokeWidth={1.6} strokeDasharray={dashed ? "5 4" : undefined} markerEnd={`url(#arrow-${tone})`} />
      {label && <text x={lx} y={ly} fontSize={11} fill="var(--text-3)" textAnchor="middle">{label}</text>}
    </g>
  );
}

function Defs() {
  return (
    <defs>
      {(Object.keys(TONE) as Tone[]).map((t) => (
        <marker key={t} id={`arrow-${t}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={TONE[t]} />
        </marker>
      ))}
    </defs>
  );
}

function Svg({ w, h, label, children, id }: { w: number; h: number; label: string; children: ReactNode; id: string }) {
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} data-diagram={id} style={{ width: "100%", height: "auto", display: "block", fontFamily: "var(--font)" }}>
      <rect width={w} height={h} fill="var(--surface)" />
      <Defs />
      {children}
    </svg>
  );
}

/** Devices, hosting and access. */
export function SystemDiagram() {
  return (
    <Svg w={1400} h={820} label="CQ OS system architecture" id="system-architecture">
      {/* Access devices */}
      <Group x={20} y={20} w={1360} h={110} label="Access — any browser (desktop-first, works on iPhone/iPad)" tone="blue">
        <Box x={60} y={52} w={220} h={56} title="Desktop" sub="primary workstation" tone="blue" />
        <Box x={330} y={52} w={220} h={56} title="Laptop" sub="LAN / remote" tone="blue" />
        <Box x={600} y={52} w={220} h={56} title="iPhone" sub="Safari · voice on the go" tone="blue" />
        <Box x={870} y={52} w={220} h={56} title="iPad" sub="Safari" tone="blue" />
        <Box x={1140} y={52} w={210} h={56} title="Collaborators" sub="shared projects only" tone="violet" dashed />
      </Group>

      {/* Desktop host */}
      <Group x={20} y={170} w={760} h={460} label="Hosted on your desktop (or NAS via Docker)" tone="accent">
        <Box x={50} y={210} w={330} h={60} title="CQ OS frontend" sub="React + Vite + TypeScript (static files)" tone="accent" fill />
        <Box x={420} y={210} w={330} h={60} title="CQ OS backend" sub="Python FastAPI · REST" tone="accent" fill />
        <Box x={50} y={300} w={210} h={56} title="App registry" sub="launcher config" tone="accent" />
        <Box x={285} y={300} w={210} h={56} title="Command registry" sub="UI · keys · voice · agents" tone="accent" />
        <Box x={520} y={300} w={230} h={56} title="Integration adapters" sub="mock ↔ live, replaceable" tone="accent" />
        <Box x={50} y={386} w={210} h={56} title="SQLite" sub="→ PostgreSQL + pgvector" tone="slate" />
        <Box x={285} y={386} w={210} h={56} title="Local file storage" sub="exports · uploads" tone="slate" />
        <Box x={520} y={386} w={230} h={56} title="Project workspaces" sub="shared data model" tone="violet" />
        <Group x={40} y={470} w={720} h={146} label="Local AI (your GPU)" tone="violet">
          <Box x={60} y={510} w={210} h={56} title="Speech → text" sub="faster-whisper (MIT) ✓" tone="violet" fill />
          <Box x={290} y={510} w={210} h={56} title="Local LLM" sub="Ollama / llama.cpp — planned" tone="violet" dashed />
          <Box x={520} y={510} w={220} h={56} title="Text → speech" sub="Piper — planned" tone="violet" dashed />
          <text x={400} y={598} textAnchor="middle" fontSize={11.5} fill="var(--text-3)">No commercial AI service at runtime. Claude Code is a development tool only.</text>
        </Group>
      </Group>

      {/* NAS */}
      <Group x={810} y={170} w={570} h={250} label="Hosted on your NAS — independent apps (unchanged)" tone="blue">
        <Box x={840} y={210} w={160} h={52} title="Jellyfin" tone="blue" />
        <Box x={1020} y={210} w={160} h={52} title="Manga readers" tone="blue" />
        <Box x={1200} y={210} w={160} h={52} title="Ebook reader" tone="blue" />
        <Box x={840} y={280} w={160} h={52} title="Audiobook app" tone="blue" />
        <Box x={1020} y={280} w={160} h={52} title="Habit tracker" tone="blue" />
        <Box x={1200} y={280} w={160} h={52} title="Finance dashboard" tone="blue" />
        <Box x={840} y={350} w={160} h={52} title="Research DB" tone="blue" />
        <Box x={1020} y={350} w={160} h={52} title="Website / blog" tone="blue" />
        <Box x={1200} y={350} w={160} h={52} title="File shares" tone="blue" />
      </Group>

      {/* External */}
      <Group x={810} y={450} w={570} h={180} label="External services (optional, via adapters)" tone="red">
        <Box x={840} y={490} w={160} h={52} title="Outlook × 5" sub="Microsoft Graph" tone="red" />
        <Box x={1020} y={490} w={160} h={52} title="Gmail / Calendar" sub="Google APIs" tone="red" />
        <Box x={1200} y={490} w={160} h={52} title="Zotero" sub="local / web API" tone="red" />
        <Box x={840} y={560} w={160} h={52} title="GitHub" sub="REST API" tone="red" />
        <Box x={1020} y={560} w={160} h={52} title="WhatsApp Web" sub="link only" tone="red" />
        <Box x={1200} y={560} w={160} h={52} title="Cloudflare" sub="tunnel / DNS" tone="red" />
      </Group>

      {/* Public demo */}
      <Group x={20} y={660} w={1360} h={140} label="Development & public demonstration" tone="slate">
        <Box x={60} y={700} w={260} h={60} title="GitHub repo cjqu001/cqOS" sub="source of truth for code" tone="slate" />
        <Box x={400} y={700} w={260} h={60} title="GitHub Actions" sub="build · test · deploy" tone="slate" />
        <Box x={740} y={700} w={300} h={60} title="GitHub Pages demo" sub="cjqu001.github.io/cqOS — synthetic data" tone="green" fill />
        <Box x={1110} y={700} w={240} h={60} title="Claude Code" sub="dev tool, not runtime" tone="slate" dashed />
        <Arrow d="M320,730 L398,730" />
        <Arrow d="M660,730 L738,730" />
      </Group>

      {/* Access arrows */}
      <Arrow d="M400,130 L300,208" tone="blue" label="HTTPS (LAN / tunnel)" lx={300} ly={162} />
      <Arrow d="M940,130 L1000,208" tone="blue" dashed label="launcher links" lx={1040} ly={162} />
      <Arrow d="M380,240 L418,240" tone="accent" />
      <Arrow d="M750,240 L838,236" tone="blue" dashed label="health · embeds" lx={795} ly={228} />
      <Arrow d="M750,330 L838,510" tone="red" dashed label="adapters" lx={800} ly={430} />
      <Arrow d="M585,270 L585,298" tone="accent" />
      <Arrow d="M585,356 L400,508" tone="violet" label="audio" lx={510} ly={440} />
    </Svg>
  );
}

/** Three architectural layers. */
export function LayersDiagram() {
  const row = (y: number, label: string, tone: Tone, items: string[], sub: string) => (
    <g>
      <rect x={20} y={y} width={1160} height={130} rx={12} fill={`color-mix(in srgb, ${TONE[tone]} 7%, var(--surface))`} stroke={TONE[tone]} strokeWidth={1.5} />
      <text x={40} y={y + 30} fontSize={16} fontWeight={700} fill={TONE[tone]}>{label}</text>
      <text x={40} y={y + 50} fontSize={11.5} fill="var(--text-3)">{sub}</text>
      {items.map((it, i) => {
        const per = Math.ceil(items.length / 2);
        const col = i % per, r = Math.floor(i / per);
        const w = (1120 - (per - 1) * 10) / per;
        return <Box key={it} x={40 + col * (w + 10)} y={y + 62 + r * 32} w={w} h={26} title={it} tone={tone} fs={11.5} />;
      })}
    </g>
  );
  return (
    <Svg w={1200} h={470} label="CQ OS three-layer architecture" id="layers">
      {row(20, "Layer 1 — Command center", "accent", ["Dashboard", "App launcher", "Universal search", "Voice navigation", "Daily briefing", "Notifications", "Quick capture", "Task overview", "Project overview", "Unified calendar", "Settings", "Command palette"], "What you see and touch: one consistent interface")}
      {row(170, "Layer 2 — Application ecosystem", "blue", ["Habit tracker", "Finance dashboard", "Media apps", "Email & calendar", "Projects", "Academic writing", "Research hub", "Zotero", "Obsidian", "Files / NAS", "GitHub", "Blog / website"], "Internal modules, independent web apps, embeds and external services — integration levels 1–6")}
      {row(320, "Layer 3 — Shared infrastructure", "slate", ["App registry", "Command registry", "Integration adapters", "Search services", "Accounts & access", "Shared data models", "SQLite / PostgreSQL", "File storage", "Local speech (Whisper)", "Local AI (Ollama)", "Events & automation", "Backend API"], "Replaceable services that every app can use without being coupled to each other")}
    </Svg>
  );
}

/** Personal dashboard vs shared project workspaces. */
export function CollaborationDiagram() {
  return (
    <Svg w={1300} h={620} label="Collaboration architecture" id="collaboration">
      <Group x={20} y={20} w={420} h={580} label="Private — only you" tone="accent">
        <Box x={50} y={60} w={360} h={56} title="Personal CQ OS dashboard" sub="Today · habits · email · finances" tone="accent" fill />
        <Box x={50} y={136} w={170} h={48} title="Personal tasks" tone="accent" />
        <Box x={240} y={136} w={170} h={48} title="Calendar & email" tone="accent" />
        <Box x={50} y={204} w={170} h={48} title="Habits" tone="accent" />
        <Box x={240} y={204} w={170} h={48} title="Finances" tone="accent" />
        <Box x={50} y={272} w={360} h={48} title="Private projects" sub="household, financial, personal" tone="accent" />
        <text x={230} y={360} textAnchor="middle" fontSize={12} fill="var(--text-3)">Never exposed to collaborators</text>
        <Box x={50} y={400} w={360} h={56} title="Project management module" sub="owner view of all projects" tone="violet" fill />
      </Group>
      <Group x={480} y={20} w={500} h={580} label="Shared project workspaces" tone="violet">
        {[
          { y: 60, t: "Telehealth Adherence Study", s: "manuscript · Zotero refs · data files · tasks" },
          { y: 230, t: "Grant Renewal", s: "budget docs · letters · tasks" },
          { y: 400, t: "AI in Primary Care review", s: "screening · references · protocol" },
        ].map((p) => (
          <g key={p.t}>
            <rect x={510} y={p.y} width={440} height={150} rx={10} fill="color-mix(in srgb, var(--violet) 6%, var(--surface))" stroke="var(--violet)" strokeWidth={1.5} />
            <text x={530} y={p.y + 26} fontSize={14} fontWeight={650} fill="var(--text)">{p.t}</text>
            <text x={530} y={p.y + 44} fontSize={11} fill="var(--text-3)">{p.s}</text>
            {["Manuscript", "Research files", "Zotero refs", "Comments", "Tasks"].map((x, i) => (
              <Box key={x} x={530 + (i % 3) * 140} y={p.y + 58 + Math.floor(i / 3) * 42} w={130} h={34} title={x} tone="violet" fs={11.5} />
            ))}
          </g>
        ))}
      </Group>
      <Group x={1020} y={20} w={260} h={580} label="Collaborators" tone="blue">
        {[["Co-investigator", "editor · 2 projects", 70], ["Biostatistician", "editor / commenter", 190], ["Coordinator", "editor / viewer", 310], ["Co-author", "editor · 1 project", 430]].map(([t, s, y]) => (
          <Box key={t as string} x={1045} y={y as number} w={210} h={60} title={t as string} sub={s as string} tone="blue" />
        ))}
      </Group>
      <Arrow d="M410,428 L508,135" tone="violet" label="owner" lx={470} ly={260} />
      <Arrow d="M1043,100 L952,120" tone="blue" label="project-level access" lx={1000} ly={92} />
      <Arrow d="M1043,220 L952,150" tone="blue" />
      <Arrow d="M1043,340 L952,300" tone="blue" />
      <Arrow d="M1043,460 L952,470" tone="blue" />
      <path d="M455,40 L455,590" stroke="var(--red)" strokeWidth={2} strokeDasharray="6 5" />
      <text x={455} y={612} textAnchor="middle" fontSize={11.5} fill="var(--red)">access boundary</text>
    </Svg>
  );
}

export interface FlowStep { t: string; s?: string; tone?: Tone; dashed?: boolean }

/** Generic left-to-right workflow, wrapping to rows. */
export function Flow({ steps, id, label, perRow = 6 }: { steps: FlowStep[]; id: string; label: string; perRow?: number }) {
  const bw = 180, bh = 62, gx = 40, gy = 54, pad = 20;
  const rows = Math.ceil(steps.length / perRow);
  const w = pad * 2 + perRow * bw + (perRow - 1) * gx;
  const h = pad * 2 + rows * bh + (rows - 1) * gy;
  const pos = steps.map((_, i) => {
    const r = Math.floor(i / perRow);
    const c = i % perRow;
    const col = r % 2 === 0 ? c : perRow - 1 - c; // snake layout keeps arrows short
    return { x: pad + col * (bw + gx), y: pad + r * (bh + gy) };
  });
  return (
    <Svg w={w} h={h} label={label} id={id}>
      {steps.map((s, i) => {
        if (i === 0) return null;
        const a = pos[i - 1], b = pos[i];
        if (a.y === b.y) {
          const ltr = b.x > a.x;
          return <Arrow key={i} d={ltr ? `M${a.x + bw},${a.y + bh / 2} L${b.x - 2},${b.y + bh / 2}` : `M${a.x},${a.y + bh / 2} L${b.x + bw + 2},${b.y + bh / 2}`} tone={s.tone ?? "slate"} />;
        }
        return <Arrow key={i} d={`M${a.x + bw / 2},${a.y + bh} L${b.x + bw / 2},${b.y - 2}`} tone={s.tone ?? "slate"} />;
      })}
      {steps.map((s, i) => (
        <g key={i}>
          <Box x={pos[i].x} y={pos[i].y} w={bw} h={bh} title={s.t} sub={s.s} tone={s.tone ?? "accent"} dashed={s.dashed} fill={i === 0 || i === steps.length - 1} fs={13} />
          <circle cx={pos[i].x + 12} cy={pos[i].y + 12} r={9} fill={TONE[s.tone ?? "accent"]} />
          <text x={pos[i].x + 12} y={pos[i].y + 16} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="var(--surface)">{i + 1}</text>
        </g>
      ))}
    </Svg>
  );
}

/** Every route plus how the launcher reaches independent apps. */
export function Sitemap({ apps }: { apps: { name: string; lifecycle: string; url: string }[] }) {
  const sections = Array.from(new Set(ROUTES.map((r) => r.section)));
  const colW = 230;
  const appsX = 20 + sections.length * (colW + 20) + 40;
  const w = appsX + 260;
  const maxRows = Math.max(...sections.map((s) => ROUTES.filter((r) => r.section === s).length));
  const ext = apps.filter((a) => a.lifecycle !== "phase1");
  const bottom = 134 + maxRows * 40 + 16;
  const h = Math.max(bottom + 40, 134 + ext.length * 28 + 20);
  const launcherIdx = ROUTES.filter((r) => r.section === "Command center").findIndex((r) => r.path === "/launcher");
  const lx = 20 + colW / 2, ly = 134 + launcherIdx * 40 + 32;
  return (
    <Svg w={w} h={h} label="CQ OS sitemap" id="sitemap">
      <Box x={(appsX - 40) / 2 - 160} y={16} w={320} h={50} title="CQ OS (HashRouter /#/…)" sub="sidebar · Ctrl+K · voice · g-shortcuts" tone="accent" fill />
      {sections.map((sec, i) => {
        const x = 20 + i * (colW + 20);
        const items = ROUTES.filter((r) => r.section === sec);
        return (
          <g key={sec}>
            <path d={`M${(appsX - 40) / 2},66 C${(appsX - 40) / 2},90 ${x + colW / 2},84 ${x + colW / 2},104`} fill="none" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={x + colW / 2} y={120} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--accent-text)">{sec}</text>
            {items.map((r, k) => (
              <g key={r.path}>
                <rect x={x} y={134 + k * 40} width={colW} height={32} rx={7} fill={r.path === "/launcher" ? "color-mix(in srgb, var(--blue) 12%, var(--surface))" : "var(--surface)"} stroke={r.path === "/launcher" ? "var(--blue)" : "var(--accent)"} strokeWidth={1.5} />
                <text x={x + 10} y={155 + k * 40} fontSize={12.5} fontWeight={620} fill="var(--text)">{r.title}</text>
                <text x={x + colW - 8} y={155 + k * 40} textAnchor="end" fontSize={10.5} fill="var(--text-3)">{r.path}</text>
              </g>
            ))}
          </g>
        );
      })}
      <text x={appsX + 120} y={120} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--blue)">Independent apps (via launcher)</text>
      {ext.map((a, k) => <Box key={a.name} x={appsX} y={134 + k * 28} w={240} h={22} title={a.name} tone={a.lifecycle === "external" ? "red" : a.lifecycle === "future" ? "violet" : "blue"} fs={11.5} dashed={!a.url} />)}
      <Arrow d={`M${lx},${ly} L${lx},${bottom} L${appsX - 20},${bottom} L${appsX - 20},${145} L${appsX - 3},${145}`} tone="blue" dashed label="tiles · voice “open …”" lx={(lx + appsX) / 2} ly={bottom - 6} />
      <text x={appsX} y={h - 6} fontSize={10.5} fill="var(--text-3)">Dashed outline = URL not configured yet</text>
    </Svg>
  );
}

/** One ecosystem branch with every node and its description. */
export function SubmapDiagram({ branch }: { branch: { id: string; name: string; nodes: { name: string; lc: string; desc: string }[] } }) {
  const LC: Record<string, string> = { existing: "var(--lc-existing)", phase1: "var(--lc-phase1)", future: "var(--lc-future)", external: "var(--lc-external)", infrastructure: "var(--lc-infrastructure)" };
  const LABEL: Record<string, string> = { existing: "Existing", phase1: "Phase 1", future: "Future", external: "External", infrastructure: "Infrastructure" };
  const rowH = 54, w = 1000, top = 20;
  const h = top * 2 + branch.nodes.length * rowH;
  const cx = 150, cy = h / 2;
  return (
    <Svg w={w} h={h} label={`${branch.name} submap`} id={`submap-${branch.id}`}>
      <rect x={30} y={cy - 34} width={240} height={68} rx={12} fill="color-mix(in srgb, var(--accent) 12%, var(--surface))" stroke="var(--accent)" strokeWidth={2} />
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize={18} fontWeight={700} fill="var(--text)">{branch.name}</text>
      <text x={cx} y={cy + 18} textAnchor="middle" fontSize={11.5} fill="var(--text-3)">{branch.nodes.length} applications / services</text>
      {branch.nodes.map((n, i) => {
        const y = top + i * rowH;
        const c = LC[n.lc];
        return (
          <g key={n.name}>
            <path d={`M270,${cy} C330,${cy} 330,${y + rowH / 2 - 3} 380,${y + rowH / 2 - 3}`} fill="none" stroke={c} strokeWidth={1.6} strokeOpacity={0.6} />
            <rect x={380} y={y + 4} width={600} height={rowH - 14} rx={9} fill="var(--surface)" stroke={c} strokeWidth={1.6} strokeDasharray={n.lc === "future" ? "5 4" : undefined} />
            <circle cx={398} cy={y + rowH / 2 - 3} r={6} fill={c} />
            <text x={414} y={y + 22} fontSize={14} fontWeight={650} fill="var(--text)">{n.name}</text>
            <text x={414} y={y + 38} fontSize={11.5} fill="var(--text-2)">{n.desc.length > 92 ? n.desc.slice(0, 91) + "…" : n.desc}</text>
            <text x={968} y={y + 22} textAnchor="end" fontSize={10.5} fontWeight={700} fill={c}>{LABEL[n.lc]}</text>
          </g>
        );
      })}
    </Svg>
  );
}
