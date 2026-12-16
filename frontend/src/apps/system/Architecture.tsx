import { useSearchParams } from "react-router-dom";
import { SystemTabs } from "./SystemMap";
import { CollaborationDiagram, Flow, LayersDiagram, Sitemap, SubmapDiagram, SystemDiagram } from "../../components/diagrams";
import { ECOSYSTEM } from "../../data/ecosystem";
import { PageHead, Panel, Tabs } from "../../components/ui";
import { useCollection } from "../../core/store";
import { INTEGRATION_LABELS, type IntegrationLevel } from "../../core/types";
import { WORKFLOWS } from "../../data/workflows";

type Tab = "system" | "layers" | "collaboration" | "workflows" | "submaps" | "sitemap" | "integration";

export default function Architecture() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "system";
  const [apps] = useCollection("apps");
  return (
    <div className="page">
      <SystemTabs />
      <PageHead title="Architecture" icon="Boxes" sub="How CQ OS fits together — hosting vs access, layers, collaboration boundaries and key workflows." />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} items={[
        { id: "system", label: "System & devices" }, { id: "layers", label: "Layers" }, { id: "collaboration", label: "Collaboration" },
        { id: "workflows", label: "Workflows", count: WORKFLOWS.length }, { id: "submaps", label: "Ecosystem submaps", count: ECOSYSTEM.length }, { id: "sitemap", label: "Sitemap" }, { id: "integration", label: "Integration levels" },
      ]} />
      {tab === "system" && (
        <Panel title="System architecture — hosting vs access" icon="Boxes">
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 900 }}><SystemDiagram /></div></div>
          <p className="small dim" style={{ marginTop: 8 }}><b>Hosting</b> is where software runs (desktop, NAS, GitHub Pages). <b>Access</b> is how you reach it (any browser). Independent apps keep their own hosting; CQ OS only links, embeds or talks to them through adapters.</p>
        </Panel>
      )}
      {tab === "layers" && <Panel title="Three layers" icon="Layers"><div style={{ overflowX: "auto" }}><div style={{ minWidth: 800 }}><LayersDiagram /></div></div></Panel>}
      {tab === "collaboration" && <Panel title="Collaboration model" icon="Users"><div style={{ overflowX: "auto" }}><div style={{ minWidth: 800 }}><CollaborationDiagram /></div></div></Panel>}
      {tab === "workflows" && (
        <div className="col" style={{ gap: "var(--gap)" }}>
          {WORKFLOWS.map((w) => (
            <Panel key={w.id} title={w.title} icon="ArrowRight"><div style={{ overflowX: "auto" }}><div style={{ minWidth: 900 }}><Flow id={w.id} label={w.title} steps={w.steps} perRow={w.steps.length > 8 ? 5 : w.steps.length > 6 ? 4 : w.steps.length} /></div></div></Panel>
          ))}
        </div>
      )}
      {tab === "submaps" && (
        <div className="grid cols-2">
          {ECOSYSTEM.map((b) => <Panel key={b.id} title={b.name} icon={b.icon}><SubmapDiagram branch={b} /></Panel>)}
        </div>
      )}
      {tab === "sitemap" && <Panel title="Application sitemap" icon="Map"><div style={{ overflowX: "auto" }}><div style={{ minWidth: 1100 }}><Sitemap apps={apps} /></div></div></Panel>}
      {tab === "integration" && (
        <Panel title="Integration levels (an app doesn’t need every level)" icon="Layers" flush>
          <div style={{ overflowX: "auto" }}>
            <table className="small" style={{ width: "100%", borderCollapse: "collapse", minWidth: 800 }}>
              <thead><tr className="tiny muted" style={{ textAlign: "left" }}><th style={{ padding: "6px 12px" }}>Application</th>{([1, 2, 3, 4, 5, 6] as IntegrationLevel[]).map((l) => <th key={l} style={{ padding: "6px 8px", textAlign: "center" }}>{l}. {INTEGRATION_LABELS[l]}</th>)}</tr></thead>
              <tbody>
                {[...apps].sort((a, b) => a.order - b.order).map((a) => (
                  <tr key={a.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "6px 12px" }}><i className={`lc-dot lc-${a.lifecycle}`} style={{ display: "inline-block", marginRight: 6 }} />{a.name}</td>
                    {([1, 2, 3, 4, 5, 6] as IntegrationLevel[]).map((l) => (
                      <td key={l} style={{ textAlign: "center", padding: 6 }}>
                        {l <= a.integration ? <span className="dot" style={{ background: "var(--accent)", width: 10, height: 10 }} title="Current level" /> : l === 5 ? <span className="dot" style={{ background: "var(--accent)", opacity: 0.35, width: 10, height: 10 }} title="Voice ‘open’ works for every app" /> : <span className="dot" style={{ background: "var(--border-strong)", width: 6, height: 6 }} />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">Faded dot under “Voice actions”: every registered app already supports the voice command “open …”, even at level 1.</div>
        </Panel>
      )}
    </div>
  );
}
