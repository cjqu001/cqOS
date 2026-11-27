import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Empty, MockBanner, PageHead, Panel } from "../../components/ui";
import { agoLabel, uid } from "../../core/dates";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";
import type { Email } from "../../core/types";

/** Rule-based triage used until a local LLM is available (Phase 6). */
export function triageScore(e: Email): number {
  let s = e.priority === "high" ? 3 : e.priority === "normal" ? 1 : 0;
  if (e.unread) s += 1;
  if (e.projectId) s += 1;
  if (/deadline|due|reminder|urgent|asap|today/i.test(e.subject + e.snippet)) s += 1;
  return s;
}

export default function EmailView() {
  const [emails, setEmails] = useCollection("emails");
  const [projects] = useCollection("projects");
  const [params] = useSearchParams();
  const os = useOS();
  const [account, setAccount] = useState("all");
  const [sel, setSel] = useState<string | undefined>(params.get("id") ?? undefined);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"priority" | "date">("priority");
  const accounts = ["Outlook · Clinic", "Outlook · University", "Outlook · Residency", "Outlook · Department", "Outlook · Journal", "Gmail"];
  const list = emails
    .filter((e) => (account === "all" || e.account === account) && (!q || (e.subject + e.from + e.snippet).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (sort === "priority" ? triageScore(b) - triageScore(a) : 0) || b.received.localeCompare(a.received));
  const cur = emails.find((e) => e.id === sel) ?? list[0];

  const toTask = (e: Email) => {
    store.set("tasks", (ts) => [{ id: uid("t"), title: `Reply: ${e.subject}`, notes: `From ${e.from} — ${e.snippet}`, status: "inbox", kind: "email", projectId: e.projectId, createdAt: new Date().toISOString(), source: "user" }, ...ts]);
    os.toast("Converted to a GTD inbox item");
  };

  return (
    <div className="page">
      <PageHead title="Email" icon="Mail" sub="Unified overview of five Outlook accounts and Gmail, with prioritization and email-to-task." />
      <div style={{ marginBottom: 12 }}><MockBanner>Mock adapters (Microsoft Graph for Outlook, Gmail API). Messages are fictional. Institutional Outlook stays available via the launcher.</MockBanner></div>
      <div className="grid" style={{ gridTemplateColumns: "200px minmax(300px, 420px) minmax(0, 1fr)", alignItems: "start" }}>
        <Panel title="Accounts" icon="Inbox" flush>
          <ul className="list">
            {["all", ...accounts].map((a) => (
              <li key={a} className="list-row clickable small" onClick={() => setAccount(a)} style={account === a ? { background: "var(--accent-soft)", color: "var(--accent-text)" } : undefined}>
                <span className="grow truncate">{a === "all" ? "All inboxes" : a}</span>
                <span className="tiny num">{emails.filter((e) => (a === "all" || e.account === a) && e.unread).length || ""}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={<>{list.length} messages</>} icon="List" flush actions={<select className="select" style={{ width: 120, height: 26 }} value={sort} onChange={(e) => setSort(e.target.value as "priority" | "date")} aria-label="Sort"><option value="priority">Priority</option><option value="date">Newest</option></select>}>
          <div style={{ padding: "0 12px 8px" }}><input className="input" placeholder="Search mail…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search mail" /></div>
          <ul className="list">
            {list.map((e) => (
              <li key={e.id} className="list-row clickable" onClick={() => { setSel(e.id); setEmails((es) => es.map((x) => (x.id === e.id ? { ...x, unread: false } : x))); }}
                style={{ alignItems: "flex-start", background: cur?.id === e.id ? "var(--accent-soft)" : undefined }}>
                <i className="dot" style={{ background: e.unread ? "var(--accent)" : "transparent", marginTop: 6 }} />
                <div className="grow">
                  <div className="row"><span className="truncate small" style={{ fontWeight: e.unread ? 700 : 500 }}>{e.from}</span><span className="tiny muted" style={{ marginLeft: "auto" }}>{agoLabel(e.received)}</span></div>
                  <div className="truncate small">{e.subject}</div>
                  <div className="truncate tiny muted">{e.snippet}</div>
                  <div className="row" style={{ gap: 4, marginTop: 2 }}>
                    {e.priority === "high" && <span className="badge red">High</span>}
                    <span className="badge outline">{e.account.replace("Outlook · ", "")}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
        {cur ? (
          <Panel title={cur.subject} icon="Mail" actions={<span className="badge amber">Mock</span>}>
            <div className="col" style={{ gap: 12 }}>
              <div className="small"><b>{cur.from}</b> <span className="muted">→ {cur.account} · {new Date(cur.received).toLocaleString()}</span></div>
              <div className="panel" style={{ padding: 10, background: "var(--surface-2)" }}>
                <div className="tiny muted" style={{ fontWeight: 600, marginBottom: 4 }}><Icon name="Sparkles" size={11} /> Summary (rule-based; local LLM in Phase 6)</div>
                <div className="small">{cur.from} {cur.priority === "high" ? "needs a response soon" : "sent an update"}: {cur.snippet.split(/[.…]/)[0]}.</div>
              </div>
              <p style={{ lineHeight: 1.7 }}>{cur.snippet} Lorem ipsum placeholder body for the demonstration — the real message body would be fetched on demand from the provider and never stored permanently.</p>
              {cur.projectId && <div className="small">Linked project: <b>{projects.find((p) => p.id === cur.projectId)?.name}</b></div>}
              <div className="row wrap">
                <button className="btn btn-primary" onClick={() => toTask(cur)}><Icon name="ListChecks" size={14} />Convert to task</button>
                <button className="btn" onClick={() => { setEmails((es) => es.map((x) => (x.id === cur.id ? { ...x, unread: !x.unread } : x))); }}>{cur.unread ? "Mark read" : "Mark unread"}</button>
                <button className="btn" disabled title="Requires live adapter">Reply</button>
                <button className="btn btn-ghost" disabled title="Requires live adapter"><Icon name="Archive" size={14} />Archive</button>
              </div>
            </div>
          </Panel>
        ) : <Empty>No message selected</Empty>}
      </div>
    </div>
  );
}
