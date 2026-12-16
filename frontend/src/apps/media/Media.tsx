import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { LifecycleBadge, MockBanner, PageHead, Panel } from "../../components/ui";
import { agoLabel, relativeLabel } from "../../core/dates";
import { useOS } from "../../core/os";
import { apiBase } from "../../core/backend";
import { useCollection } from "../../core/store";

export function Media() {
  const [apps] = useCollection("apps");
  const os = useOS();
  const media = apps.filter((a) => a.category === "media").sort((a, b) => a.order - b.order);
  return (
    <div className="page">
      <PageHead title="Media" icon="Clapperboard" sub="Your NAS-hosted media apps. CQ OS launches them — it doesn’t replace them."
        actions={<Link className="btn" to="/launcher?manage=1"><Icon name="Plus" size={14} />Add a media app</Link>} />
      <div className="grid cols-4" style={{ marginBottom: 12 }}>
        {media.map((a) => (
          <div key={a.id} className="panel" style={{ padding: 14 }}>
            <div className="row" style={{ marginBottom: 10 }}>
              <div className="tile-icon" style={{ width: 44, height: 44 }}><Icon name={a.icon} size={22} /></div>
              <div className="grow"><b>{a.name}</b><div className="tiny muted">{a.url ? a.url : "URL not set"}</div></div>
            </div>
            <p className="small dim" style={{ minHeight: 36 }}>{a.description}</p>
            <div className="row" style={{ marginTop: 10 }}>
              <LifecycleBadge lc={a.lifecycle} />
              <span className="spacer" />
              {a.url ? <button className="btn btn-primary btn-sm" onClick={() => os.openApp(a)}><Icon name="Play" size={13} />Open</button>
                : <Link className="btn btn-sm" to={`/launcher?configure=${a.id}`}>Set URL</Link>}
            </div>
            <div className="tiny muted" style={{ marginTop: 8 }}>Say: “open {a.aliases[0] ?? a.name.toLowerCase()}”</div>
          </div>
        ))}
      </div>
      <div className="grid cols-2">
        <Panel title="Continue (concept)" icon="Play">
          <MockBanner>Concept: “continue my audiobook” resumes via each app’s API once adapters exist (Jellyfin has a documented REST API).</MockBanner>
          <ul className="list" style={{ marginTop: 8 }}>
            {[["Headphones", "Audiobook — chapter 12 of 31", "62%"], ["Clapperboard", "Documentary series — S1E4", "35%"], ["BookImage", "Manga volume 7", "80%"]].map(([i, t, p]) => (
              <li key={t} className="list-row small"><Icon name={i} size={14} className="muted" /><span className="grow">{t}</span><span className="muted num">{p}</span></li>
            ))}
          </ul>
        </Panel>
        <Panel title="Integration levels for media" icon="Layers">
          <ol className="small dim" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
            <li>Link + availability indicator (now)</li>
            <li>Embedded web UI where framing is allowed</li>
            <li>“Continue watching/reading” widgets via APIs</li>
            <li>Voice: “play the next episode”, “continue my audiobook”</li>
          </ol>
        </Panel>
      </div>
    </div>
  );
}

/** A repository as the backend's GitHub adapter returns it. */
export interface LiveRepo { name: string; description: string; language: string; private: boolean; archived: boolean; fork: boolean; pushedAt: string; url: string; stars: number }

/** GitHub: every repository on your account as a square tile (live from the backend; mock in the demo). */
export function GitHub() {
  const [mock] = useCollection("repos");
  const [live, setLive] = useState<{ repos: LiveRepo[]; owner: string } | null>(null);
  const [state, setState] = useState<"loading" | "live" | "mock">("loading");
  const [q, setQ] = useState("");
  const load = (refresh = false) => {
    setState("loading");
    fetch(`${apiBase()}/api/integrations/github/repos${refresh ? "?refresh=true" : ""}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { repos: LiveRepo[]; owner: string }) => { setLive(d); setState("live"); })
      .catch(() => setState("mock"));
  };
  useEffect(() => { if (__CQ_DEMO__ && !apiBase()) setState("mock"); else load(); }, []);

  const owner = live?.owner ?? "cjqu001";
  const all: LiveRepo[] = state === "live" && live ? live.repos
    : mock.map((r) => ({ name: r.name, description: r.description, language: r.language, private: false, archived: false, fork: false, pushedAt: r.lastPush, url: `https://github.com/${owner}/${r.name}`, stars: 0 }));
  const needle = q.trim().toLowerCase();
  const repos = needle ? all.filter((r) => `${r.name} ${r.description} ${r.language}`.toLowerCase().includes(needle)) : all;
  return (
    <div className="page">
      <PageHead title="GitHub" icon="Github" sub={state === "live" ? `${all.length} repositories on ${owner}` : "Repositories on your GitHub account"}
        actions={<>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter repositories" aria-label="Filter repositories" style={{ width: 200 }} />
          {state !== "mock" && <button className="btn" onClick={() => load(true)} disabled={state === "loading"} title="Fetch the list again from GitHub"><Icon name="RefreshCw" size={14} />Refresh</button>}
          <a className="btn" href={`https://github.com/${owner}`} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />github.com/{owner}</a>
        </>} />
      {state === "mock" && <div style={{ marginBottom: 12 }}><MockBanner>Mock repositories. With the backend running, this page lists every repository on your account (via the signed-in GitHub CLI, or the public API).</MockBanner></div>}
      {state === "loading" && !live && <p className="muted small">Loading repositories…</p>}
      <div className="repo-grid">
        {repos.map((r) => (
          <a key={r.name} className={`repo-tile${r.archived ? " archived" : ""}`} href={r.url} target="_blank" rel="noreferrer" title={r.description || r.name}>
            <div className="repo-tile-top">
              <Icon name="Github" size={16} className="muted" />
              {r.private && <Icon name="Lock" size={12} className="muted" aria-label="Private" />}
              {r.archived && <span className="badge outline tiny">archived</span>}
              {r.fork && <span className="badge outline tiny">fork</span>}
            </div>
            <b className="repo-tile-name">{r.name}</b>
            {r.description && <span className="repo-tile-desc">{r.description}</span>}
            <span className="repo-tile-foot tiny muted">{r.language && <span>{r.language}</span>}{r.pushedAt && <span>{agoLabel(r.pushedAt)}</span>}</span>
          </a>
        ))}
      </div>
      {!repos.length && state !== "loading" && <p className="muted small">{needle ? "No repositories match." : "No repositories found."}</p>}
    </div>
  );
}

export function Blog() {
  const [posts] = useCollection("posts");
  const [apps] = useCollection("apps");
  const os = useOS();
  const blog = apps.find((a) => a.id === "blog");
  const site = apps.find((a) => a.id === "website");
  const cols = ["idea", "draft", "review", "published"] as const;
  return (
    <div className="page">
      <PageHead title="Blog & Website" icon="Newspaper" sub="Drafts and publishing workflow. Your existing blog and website stay where they are."
        actions={<>{site && <button className="btn" onClick={() => os.openApp(site)}><Icon name="Globe" size={14} />Website</button>}{blog && <button className="btn" onClick={() => blog.url ? window.open(blog.url, "_blank") : os.openApp(blog)}><Icon name="ExternalLink" size={14} />Open blog</button>}</>} />
      <div className="kanban">
        {cols.map((c) => (
          <div key={c} className="kanban-col">
            <div className="small" style={{ fontWeight: 650, textTransform: "capitalize" }}>{c} <span className="muted">{posts.filter((p) => p.status === c).length}</span></div>
            {posts.filter((p) => p.status === c).map((p) => (
              <div key={p.id} className="kcard" style={{ cursor: "default" }}>
                <b className="small">{p.title}</b>
                <div className="row tiny muted"><span className="badge outline">{p.site}</span><span>{p.words} words</span><span className="spacer" />{relativeLabel(p.updated)}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="tiny muted" style={{ marginTop: 10 }}>Phase 8: publish from CQ OS through your blog’s API or a static-site Git push.</p>
    </div>
  );
}
