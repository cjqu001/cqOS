import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { kindIcon, updateTask } from "../../components/TaskRow";
import { PageHead, Panel } from "../../components/ui";
import { agoLabel, rel, uid } from "../../core/dates";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";
import { usePhone } from "../../core/usePhone";
import type { Energy, Project, Task } from "../../core/types";

import { CONTEXTS } from "../../core/contexts";

export { CONTEXTS };

type Step = "what" | "actionable" | "non" | "twomin" | "how" | "details";

export default function Inbox() {
  const [tasks] = useCollection("tasks");
  const [projects] = useCollection("projects");
  const os = useOS();
  const phone = usePhone(); // the steps sit under the list there, so picking an item scrolls to them
  const inbox = tasks.filter((t) => t.status === "inbox").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [selId, setSelId] = useState<string | undefined>(inbox[0]?.id);
  const sel = inbox.find((t) => t.id === selId) ?? inbox[0];
  const [step, setStep] = useState<Step>("what");
  const [draft, setDraft] = useState({ title: "", context: "@computer", energy: "medium" as Energy, minutes: 15, due: "", projectId: "", newProject: "", outcome: "", waitingOn: "", deferUntil: "" });
  const [newText, setNewText] = useState("");

  useEffect(() => {
    if (sel) { setDraft((d) => ({ ...d, title: sel.title.replace(/^"|"$/g, "").replace(/^“|”$/g, ""), projectId: sel.projectId ?? "", due: sel.due ?? "" })); setStep("what"); }
  }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (patch: Partial<Task>, msg: string) => {
    if (!sel) return;
    let projectId = patch.projectId;
    if (draft.newProject.trim()) {
      const p: Project = {
        id: uid("p"), name: draft.newProject.trim(), description: "", outcome: draft.outcome || "Define the desired outcome", category: "Personal",
        status: "active", priority: 2, start: rel(0), color: "#0f766e", milestones: [], collaborators: [], emailIds: [], fileIds: [], notes: "",
        activity: [{ at: new Date().toISOString(), who: "You", text: "Project created from GTD inbox" }], summary: "", shared: false,
      };
      store.set("projects", (ps) => [...ps, p]);
      projectId = p.id;
    }
    updateTask(sel.id, { title: draft.title.trim() || sel.title, ...patch, ...(projectId ? { projectId } : {}) });
    os.toast(msg, { label: "Undo", run: () => updateTask(sel.id, { status: "inbox" }) });
    setDraft((d) => ({ ...d, newProject: "", outcome: "", waitingOn: "", deferUntil: "" }));
    const idx = inbox.findIndex((t) => t.id === sel.id);
    setSelId(inbox[idx + 1]?.id ?? inbox[idx - 1]?.id);
  };

  const add = () => {
    if (!newText.trim()) return;
    os.capture(newText.trim());
    setNewText("");
  };

  return (
    <div className="page">
      <PageHead title="GTD Inbox" icon="Inbox" sub="Capture everything here, then clarify one item at a time: what is it, is it actionable, what’s the next action?" />
      <div className="grid" style={{ gridTemplateColumns: "minmax(280px, 380px) minmax(0, 1fr)", alignItems: "start" }}>
        <Panel title={<>Unprocessed <span className="muted small">{inbox.length}</span></>} icon="Inbox" flush>
          <div className="row" style={{ padding: "0 12px 10px" }}>
            <input className="input" placeholder="Capture a thought, task, link…" value={newText} onChange={(e) => setNewText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} aria-label="Capture to inbox" />
            <button className="btn" onClick={add} aria-label="Add"><Icon name="Plus" size={14} /></button>
          </div>
          <ul className="list" role="listbox" aria-label="Inbox items">
            {inbox.map((t) => (
              <li key={t.id} className="list-row clickable" role="option" aria-selected={sel?.id === t.id}
                onClick={(e) => { setSelId(t.id); if (phone) e.currentTarget.closest(".panel")?.nextElementSibling?.scrollIntoView({ behavior: "smooth" }); }}
                style={sel?.id === t.id ? { background: "var(--accent-soft)" } : undefined}>
                <Icon name={kindIcon(t.kind)} size={14} className="muted" />
                <span className="grow truncate">{t.title}</span>
                <span className="meta tiny">{agoLabel(t.createdAt)}</span>
              </li>
            ))}
          </ul>
          {inbox.length === 0 && <div className="empty"><Icon name="CheckCircle2" size={28} /><p style={{ marginTop: 6 }}>Inbox zero. Nice.</p></div>}
          <div className="panel-foot">Sources: quick capture, voice, email, notebook photos, links. <Icon name="Camera" size={12} /> Notebook OCR is planned (Phase 3).</div>
        </Panel>

        {sel ? (
          <Panel title="Clarify" icon="Filter" actions={<span className="badge">{sel.kind ?? "thought"} · {sel.source}</span>}>
            <div className="col" style={{ gap: 14, maxWidth: 760 }}>
              <Stepper step={step} />
              <label className="field"><span>1 · What is it?</span>
                <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} style={{ fontSize: 15, height: 36 }} />
              </label>

              {step === "what" && <div className="row"><button className="btn btn-primary" onClick={() => setStep("actionable")}>Continue<Icon name="ArrowRight" size={14} /></button></div>}

              {step === "actionable" && (
                <div className="col">
                  <b>2 · Is it actionable?</b>
                  <div className="row wrap">
                    <button className="btn btn-primary" onClick={() => setStep("twomin")}><Icon name="Check" size={14} />Yes, something needs doing</button>
                    <button className="btn" onClick={() => setStep("non")}>No</button>
                  </div>
                </div>
              )}

              {step === "non" && (
                <div className="col">
                  <b>Not actionable — where does it go?</b>
                  <div className="grid cols-3">
                    <Choice icon="Trash2" title="Discard" text="Not needed" onClick={() => finish({ status: "trash" }, "Discarded")} />
                    <Choice icon="Sparkles" title="Someday / maybe" text="Revisit in weekly review" onClick={() => finish({ status: "someday" }, "Moved to Someday/Maybe")} />
                    <Choice icon="Archive" title="Reference" text="Keep for lookup" onClick={() => finish({ status: "reference" }, "Filed as reference")} />
                  </div>
                </div>
              )}

              {step === "twomin" && (
                <div className="col">
                  <b>3 · Will it take less than two minutes?</b>
                  <div className="row wrap">
                    <button className="btn btn-primary" onClick={() => finish({ status: "done", completedAt: new Date().toISOString() }, "Done — two-minute rule")}><Icon name="Zap" size={14} />Do it now (mark done)</button>
                    <button className="btn" onClick={() => setStep("how")}>No, it takes longer</button>
                  </div>
                </div>
              )}

              {step === "how" && (
                <div className="col">
                  <b>4 · Who and when?</b>
                  <div className="grid cols-3">
                    <Choice icon="ListChecks" title="I’ll do it" text="Next action list" onClick={() => setStep("details")} />
                    <Choice icon="Users" title="Delegate" text="Track as waiting-for" onClick={() => setStep("details")} data="delegate" />
                    <Choice icon="CalendarDays" title="Defer / schedule" text="Hide until a date" onClick={() => setStep("details")} data="defer" />
                  </div>
                </div>
              )}

              {step === "details" && (
                <div className="col" style={{ gap: 12 }}>
                  <b>5 · Organize</b>
                  <div className="grid cols-3">
                    <label className="field"><span>Context</span><select className="select" value={draft.context} onChange={(e) => setDraft({ ...draft, context: e.target.value })}>{CONTEXTS.map((c) => <option key={c}>{c}</option>)}</select></label>
                    <label className="field"><span>Energy</span><select className="select" value={draft.energy} onChange={(e) => setDraft({ ...draft, energy: e.target.value as Energy })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
                    <label className="field"><span>Time (min)</span><input className="input" type="number" min={1} value={draft.minutes} onChange={(e) => setDraft({ ...draft, minutes: Number(e.target.value) })} /></label>
                    <label className="field"><span>Hard deadline (optional)</span><input className="input" type="date" value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} /></label>
                    <label className="field"><span>Project</span><select className="select" value={draft.projectId} onChange={(e) => setDraft({ ...draft, projectId: e.target.value })}><option value="">— None —</option>{projects.filter((p) => p.status !== "completed" && p.status !== "archived").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                    <label className="field"><span>…or new project (multi-step outcome)</span><input className="input" value={draft.newProject} onChange={(e) => setDraft({ ...draft, newProject: e.target.value })} placeholder="Project name" /></label>
                    {draft.newProject && <label className="field" style={{ gridColumn: "1 / -1" }}><span>Desired outcome</span><input className="input" value={draft.outcome} onChange={(e) => setDraft({ ...draft, outcome: e.target.value })} placeholder="What does done look like?" /></label>}
                    <label className="field"><span>Delegate to (waiting for)</span><input className="input" value={draft.waitingOn} onChange={(e) => setDraft({ ...draft, waitingOn: e.target.value })} placeholder="Person or team" /></label>
                    <label className="field"><span>Defer until</span><input className="input" type="date" value={draft.deferUntil} onChange={(e) => setDraft({ ...draft, deferUntil: e.target.value })} /></label>
                  </div>
                  <div className="row">
                    <button className="btn btn-primary" onClick={() => finish({
                      status: draft.waitingOn ? "waiting" : draft.deferUntil ? "scheduled" : "next",
                      context: draft.context, energy: draft.energy, minutes: draft.minutes, due: draft.due || undefined,
                      projectId: draft.projectId || undefined, waitingOn: draft.waitingOn || undefined, deferUntil: draft.deferUntil || undefined,
                    }, draft.waitingOn ? `Delegated to ${draft.waitingOn}` : draft.deferUntil ? "Scheduled" : "Added to next actions")}>
                      <Icon name="Check" size={14} />Organize
                    </button>
                    <button className="btn btn-ghost" onClick={() => setStep("how")}>Back</button>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        ) : (
          <Panel title="Clarify" icon="Filter"><div className="empty">Nothing to clarify. Capture with <kbd>Alt</kbd> <kbd>N</kbd> or say “add task …”.</div></Panel>
        )}
      </div>
    </div>
  );
}

function Stepper({ step }: { step: Step }) {
  const order: Step[] = ["what", "actionable", "twomin", "how", "details"];
  const idx = step === "non" ? 1 : order.indexOf(step);
  const labels = ["What", "Actionable?", "2-minute", "Who/when", "Organize"];
  return (
    <ol className="row" style={{ listStyle: "none", padding: 0, margin: 0, gap: 6 }} aria-label="Clarify steps">
      {labels.map((l, i) => (
        <li key={l} className="row tiny" style={{ gap: 6, color: i <= idx ? "var(--accent-text)" : "var(--text-3)", fontWeight: i === idx ? 700 : 500 }}>
          <span className="prio-tag" style={{ background: i <= idx ? "var(--accent)" : "var(--border-strong)" }}>{i + 1}</span>{l}
          {i < labels.length - 1 && <span style={{ width: 18, height: 1, background: "var(--border-strong)" }} />}
        </li>
      ))}
    </ol>
  );
}

function Choice({ icon, title, text, onClick }: { icon: string; title: string; text: string; onClick: () => void; data?: string }) {
  return (
    <button className="tile" style={{ minHeight: 76 }} onClick={onClick}>
      <div className="row"><Icon name={icon} size={16} /><span className="tile-name">{title}</span></div>
      <span className="tile-desc">{text}</span>
    </button>
  );
}
