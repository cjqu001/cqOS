import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { LifecycleBadge, MockBanner, PageHead, Panel } from "../../components/ui";
import { agoLabel, relativeLabel } from "../../core/dates";
import { useOS } from "../../core/os";
import { useCollection } from "../../core/store";

export function Media() {
  const [apps] = useCollection("apps");
  const os = useOS();
  const media = apps.filter((a) => a.category === "media").sort((a, b) => a.order - b.order);
  return (
    <div className="page">
      <PageHead title="Media" icon="Clapperboard" sub="Your NAS-hosted media apps. CQ OS launches them — it doesn’t replace them."
        actions={<Link className="btn" to="/launcher?view=category"><Icon name="Plus" size={14} />Add a media app</Link>} />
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

export function GitHub() {
  const [repos] = useCollection("repos");
  const [projects] = useCollection("projects");
  return (
    <div className="page">
      <PageHead title="GitHub" icon="Github" sub="Repositories, issues and activity across your coding projects."
        actions={<a className="btn" href="https://github.com/cjqu001" target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />github.com/cjqu001</a>} />
      <div style={{ marginBottom: 12 }}><MockBanner>Mock data except the CQ OS repo name. Planned adapter: GitHub REST API with a fine-grained read-only token stored in the backend.</MockBanner></div>
      <Panel title="Repositories" icon="Code2" flush>
        <ul className="list">
          {repos.map((r) => (
            <li key={r.name} className="list-row">
              <Icon name="Github" size={15} className="muted" />
              <div className="grow"><b className="small">{r.name}</b><div className="tiny muted">{r.description}</div></div>
              {r.projectId && <Link className="badge accent" to={`/projects/${r.projectId}`}>{projects.find((p) => p.id === r.projectId)?.name}</Link>}
              <span className="badge outline">{r.language}</span>
              <span className="tiny muted num">{r.openIssues} issues · {r.openPrs} PRs</span>
              <span className="tiny muted" style={{ width: 70, textAlign: "right" }}>{agoLabel(r.lastPush)}</span>
            </li>
          ))}
        </ul>
      </Panel>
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
