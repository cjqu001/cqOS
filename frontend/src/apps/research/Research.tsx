import { Link, useSearchParams } from "react-router-dom";
import { RESEARCH_TABS, RouteTabs } from "../../components/RouteTabs";
import { Icon } from "../../components/Icon";
import { Avatars, Bar, DueBadge, MockBanner, PageHead, Panel, Tabs } from "../../components/ui";
import { useCollection } from "../../core/store";
import { projectProgress } from "../projects/util";

type Tab = "overview" | "articles" | "review" | "data";

export default function Research() {
  const [projects] = useCollection("projects");
  const [tasks] = useCollection("tasks");
  const [refs] = useCollection("references");
  const [manuscripts] = useCollection("manuscripts");
  const [files] = useCollection("files");
  const [apps] = useCollection("apps");
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "overview";
  const research = projects.filter((p) => ["Research", "Academic"].includes(p.category) && p.status !== "completed" && p.status !== "archived");
  const articles = files.filter((f) => f.area === "articles");
  const db = apps.find((a) => a.id === "research-db");

  return (
    <div className="page">
      <RouteTabs tabs={RESEARCH_TABS} />
      <PageHead title="Research" icon="Microscope" sub="Research projects, literature, datasets and manuscripts — connected, not duplicated." />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} items={[
        { id: "overview", label: "Projects" }, { id: "articles", label: "Articles & PDFs", count: articles.length + refs.filter((r) => r.hasPdf).length },
        { id: "review", label: "Literature review" }, { id: "data", label: "Datasets & analysis" },
      ]} />

      {tab === "overview" && (
        <>
          <div className="grid cols-2" style={{ marginBottom: 12 }}>
            {research.map((p) => {
              const ms = manuscripts.find((m) => m.id === p.manuscriptId);
              const pr = refs.filter((r) => r.projectId === p.id);
              return (
                <Panel key={p.id} title={<Link to={`/projects/${p.id}`} style={{ color: "var(--text)" }}>{p.name}</Link>} icon="Microscope" actions={<>{p.deadline && <DueBadge due={p.deadline} />}<Avatars ids={p.collaborators} max={3} /></>}>
                  <p className="small dim" style={{ marginBottom: 10 }}>{p.description}</p>
                  <div className="row small" style={{ marginBottom: 10 }}><span className="muted" style={{ width: 70 }}>Progress</span><div className="grow"><Bar value={projectProgress(p, tasks)} color={p.color} /></div></div>
                  <div className="grid cols-4" style={{ gap: 6 }}>
                    <Chip icon="Library" label="References" value={pr.length} to={`/zotero?collection=${encodeURIComponent(p.zoteroCollection ?? "")}`} />
                    <Chip icon="PenLine" label="Manuscript" value={ms ? ms.status : "—"} to={ms ? `/writing/${ms.id}` : undefined} />
                    <Chip icon="FileText" label="Files" value={files.filter((f) => f.projectId === p.id).length} to={`/files?project=${p.id}`} />
                    <Chip icon="Github" label="Code" value={p.repo ? "linked" : "—"} to={p.repo ? "/github" : undefined} />
                  </div>
                </Panel>
              );
            })}
          </div>
          <Panel title="How a research project connects" icon="Network">
            <ResearchFlow />
          </Panel>
        </>
      )}

      {tab === "articles" && (
        <Panel title="Article library" icon="FileText" flush footer={<>PDFs stay in Zotero storage / NAS. CQ OS indexes metadata and (Phase 6) full text for semantic search.</>}>
          <ul className="list">
            {refs.map((r) => (
              <li key={r.id} className="list-row small">
                <Icon name={r.hasPdf ? "FileText" : "Link2"} size={14} className="muted" />
                <div className="grow"><div className="truncate" style={{ fontWeight: 550 }}>{r.title}</div><div className="tiny muted">{r.authors} · <i>{r.journal}</i> {r.year}{r.doi ? ` · doi:${r.doi}` : ""}{r.pmid ? ` · PMID ${r.pmid}` : ""}</div></div>
                {!r.read && <span className="badge blue">Unread</span>}
                <span className="badge outline">{r.collection}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {tab === "review" && (
        <div className="grid main-side">
          <Panel title="Scoping review: AI in Primary Care — PRISMA flow (sample)" icon="Filter">
            <Prisma />
          </Panel>
          <Panel title="Screening status" icon="ListChecks">
            <div className="col">
              {[{ l: "Title/abstract screened", v: 186, of: 412 }, { l: "Conflicts resolved", v: 0, of: 24 }, { l: "Full texts retrieved", v: 0, of: 60 }].map((x) => (
                <div key={x.l}><div className="row small"><span className="grow">{x.l}</span><span className="num muted">{x.v}/{x.of}</span></div><Bar value={x.v / x.of} /></div>
              ))}
              <MockBanner>Synthetic numbers. Screening could integrate with an open-source tool (e.g. ASReview) later.</MockBanner>
            </div>
          </Panel>
        </div>
      )}

      {tab === "data" && (
        <div className="grid cols-2">
          <Panel title="Anonymized patient research database" icon="Database">
            <p className="small dim">Your existing research database stays independent. CQ OS links to it and, later, can show aggregate counts via a read-only adapter — never patient-level data on the dashboard.</p>
            <div className="row" style={{ marginTop: 10 }}>
              <Link className="btn" to="/launcher?configure=research-db"><Icon name="Settings" size={14} />{db?.url ? "Edit link" : "Set database URL"}</Link>
              {db?.url && <a className="btn btn-primary" href={db.url} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />Open</a>}
            </div>
          </Panel>
          <Panel title="Analysis pipeline (Telehealth study)" icon="BarChart3">
            <ol className="small dim" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
              <li>Extract & de-identify → <code>/projects/telehealth-study/data</code></li>
              <li>Analysis code → GitHub <code>telehealth-adherence-analysis</code> (R)</li>
              <li>Outputs (Table 2) → shared project files</li>
              <li>Results section ← linked tables & figures in the manuscript</li>
            </ol>
          </Panel>
        </div>
      )}
    </div>
  );
}

function Chip({ icon, label, value, to }: { icon: string; label: string; value: string | number; to?: string }) {
  const inner = <><div className="row tiny muted"><Icon name={icon} size={12} />{label}</div><div className="small" style={{ fontWeight: 600 }}>{value}</div></>;
  return to ? <Link to={to} className="tile" style={{ minHeight: 0, padding: 8, gap: 2 }}>{inner}</Link> : <div className="tile" style={{ minHeight: 0, padding: 8, gap: 2 }}>{inner}</div>;
}

export function ResearchFlow() {
  const steps = [
    { i: "Lightbulb", t: "Question", s: "Project + outcome" },
    { i: "Library", t: "Literature", s: "Zotero collection" },
    { i: "Database", t: "Data", s: "Research DB / NAS" },
    { i: "BarChart3", t: "Analysis", s: "GitHub repo" },
    { i: "PenLine", t: "Manuscript", s: "Academic Writing" },
    { i: "Users", t: "Co-authors", s: "Shared workspace" },
    { i: "Send", t: "Submission", s: "Journal deadline" },
  ];
  return (
    <div className="row wrap" style={{ gap: 6 }}>
      {steps.map((s, i) => (
        <div key={s.t} className="row" style={{ gap: 6 }}>
          <div className="tile" style={{ minHeight: 0, width: 132, padding: 8, cursor: "default" }}>
            <div className="row"><Icon name={s.i} size={15} /><b className="small">{s.t}</b></div>
            <span className="tiny muted">{s.s}</span>
          </div>
          {i < steps.length - 1 && <Icon name="ArrowRight" size={14} className="muted" />}
        </div>
      ))}
    </div>
  );
}

function Prisma() {
  const box = (label: string, n: number, w = 220) => (
    <div className="panel" style={{ padding: "8px 10px", width: w, textAlign: "center" }}><div className="small">{label}</div><b className="num" style={{ fontSize: 16 }}>n = {n}</b></div>
  );
  const arrow = <div style={{ height: 18, width: 2, background: "var(--border-strong)", margin: "0 auto" }} />;
  return (
    <div className="col" style={{ alignItems: "center", gap: 0 }}>
      {box("Records identified (databases)", 538)}{arrow}
      <div className="row" style={{ gap: 16, alignItems: "center" }}>{box("After de-duplication", 412)}<span className="small muted">126 duplicates removed</span></div>{arrow}
      <div className="row" style={{ gap: 16, alignItems: "center" }}>{box("Title/abstract screened", 186)}<span className="small muted">226 remaining · 24 conflicts</span></div>{arrow}
      {box("Full-text assessed", 0)}{arrow}{box("Included", 0)}
    </div>
  );
}
