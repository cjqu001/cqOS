import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Empty, MockBanner, PageHead, Panel } from "../../components/ui";
import { useBackend } from "../../core/backend";
import { agoLabel, uid } from "../../core/dates";
import { mailApi, MailApiError, providerName, senderName, type LiveEmail, type MailAccounts, type MailList } from "../../core/mail";
import { useOS } from "../../core/os";
import { store, useCollection } from "../../core/store";
import type { Email } from "../../core/types";
import { MailSetup } from "./MailSetup";
import { openSideWindow, outlookUrl } from "../../core/sideWindow";

/** Rule-based triage used until a local LLM is available (Phase 6). */
export function triageScore(e: Email): number {
  let s = e.priority === "high" ? 3 : e.priority === "normal" ? 1 : 0;
  if (e.unread) s += 1;
  if (e.projectId) s += 1;
  if (/deadline|due|reminder|urgent|asap|today/i.test(e.subject + e.snippet)) s += 1;
  return s;
}

/** Email: live Gmail + Outlook through the backend once an account is connected; sample mail (labelled Mock) until then. */
export default function EmailView() {
  const backend = useBackend();
  const [info, setInfo] = useState<MailAccounts | null>(null);
  const [blocked, setBlocked] = useState("");
  const [managing, setManaging] = useState(false);
  const loadAccounts = useCallback(async () => {
    try { setInfo(await mailApi.accounts()); setBlocked(""); } catch (e) {
      setInfo(null);
      // 403: opened from another device; 404: a backend started before live mail existed.
      setBlocked(e instanceof MailApiError ? (e.status === 403 ? e.message : e.status === 404 ? "Restart the CQ OS backend to turn on live Gmail and Outlook." : "") : "");
    }
  }, []);
  useEffect(() => { if (backend.ok) void loadAccounts(); }, [backend.ok, loadAccounts]);
  const live = !!info?.accounts.length;

  return (
    <div className="page">
      <PageHead title="Email" icon="Mail"
        sub={live ? `Live · ${info!.accounts.map((a) => a.label).join(" · ")}` : "Gmail and your Outlook accounts in one inbox, with email-to-task."}
        actions={<>
          {/* Outlook refuses to load inside other sites, so it opens in its own window docked on the right. */}
          <button className="btn" onClick={() => openSideWindow(outlookUrl(), "cqos-outlook")} title="Open Outlook in a window beside CQ OS"><Icon name="PanelRightOpen" size={14} />Outlook</button>
          {info && live && <button className="btn btn-ghost" onClick={() => setManaging((v) => !v)} aria-pressed={managing}><Icon name="Settings" size={14} />Accounts</button>}
        </>} />
      {blocked && <div style={{ marginBottom: 12 }}><MockBanner>{blocked}</MockBanner></div>}
      {info && (managing || !live) && <div style={{ marginBottom: 12 }}><MailSetup info={info} onChange={() => void loadAccounts()} onClose={live ? () => setManaging(false) : undefined} /></div>}
      {live ? <LiveInbox info={info!} /> : <MockInbox hint={info ? "Connect Gmail or Outlook above to see your real inbox." : backend.ok ? "" : "Start the CQ OS backend to connect Gmail and Outlook."} />}
    </div>
  );
}

const ROW_GRID = { gridTemplateColumns: "200px minmax(300px, 420px) minmax(0, 1fr)", alignItems: "start" } as const;

function toTaskOf(e: Email & { webLink?: string }, toast: (t: string) => void) {
  const ref = e.webLink ? `\nOpen: ${e.webLink}` : "";
  store.set("tasks", (ts) => [{ id: uid("t"), title: `Reply: ${e.subject}`, notes: `From ${e.from} — ${e.snippet}${ref}`, status: "inbox", kind: "email", projectId: e.projectId, createdAt: new Date().toISOString(), source: "user" }, ...ts]);
  toast("Converted to a GTD inbox item");
}

/** Live inbox: messages are read from the providers on demand and never stored in CQ OS. */
function LiveInbox({ info }: { info: MailAccounts }) {
  const os = useOS();
  const [data, setData] = useState<MailList | null>(null);
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useState("all");
  const [sel, setSel] = useState<string | undefined>();
  const [body, setBody] = useState<{ id: string; text: string } | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"priority" | "date">("date");
  const [error, setError] = useState("");

  const load = useCallback(async (refresh = false) => {
    setBusy(true);
    try { setData(await mailApi.messages(refresh)); setError(""); } catch (e) { setError(e instanceof MailApiError ? e.message : "Couldn’t read mail."); } finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load, info]);

  const all = data?.messages ?? [];
  const list = all
    .filter((e) => (account === "all" || e.accountId === account) && (!q || (e.subject + e.from + e.snippet).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (sort === "priority" ? triageScore(b) - triageScore(a) : 0) || b.received.localeCompare(a.received));
  const cur = list.find((e) => e.id === sel) ?? list[0];
  const patch = (m: LiveEmail, p: Partial<LiveEmail> | null) => setData((d) => d && { ...d, messages: p ? d.messages.map((x) => (x.id === m.id && x.accountId === m.accountId ? { ...x, ...p } : x)) : d.messages.filter((x) => !(x.id === m.id && x.accountId === m.accountId)) });
  const act = async (run: () => Promise<unknown>, done: string) => { try { await run(); os.toast(done); } catch (e) { os.toast(e instanceof MailApiError ? e.message : "That didn’t work."); void load(true); } };

  useEffect(() => {
    if (!cur) return;
    let stale = false;
    setBody(null);
    mailApi.body(cur).then((r) => { if (!stale) setBody({ id: cur.id, text: r.body }); }).catch(() => { if (!stale) setBody({ id: cur.id, text: cur.snippet }); });
    if (cur.unread) { patch(cur, { unread: false }); void mailApi.setRead(cur, true).catch(() => undefined); }
    return () => { stale = true; };
  }, [cur?.id, cur?.accountId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {error && <div style={{ marginBottom: 12 }}><MockBanner>{error}</MockBanner></div>}
      {data?.errors.map((e) => <div key={e.accountId} style={{ marginBottom: 8 }}><MockBanner>{e.account}: {e.error}</MockBanner></div>)}
      <div className="grid" style={ROW_GRID}>
        <Panel title="Accounts" icon="Inbox" flush>
          <ul className="list">
            {[{ id: "all", label: "All inboxes" }, ...info.accounts].map((a) => (
              <li key={a.id} className="list-row clickable small" onClick={() => setAccount(a.id)} style={account === a.id ? { background: "var(--accent-soft)", color: "var(--accent-text)" } : undefined}>
                <span className="grow truncate">{a.label}</span>
                <span className="tiny num">{all.filter((e) => (a.id === "all" || e.accountId === a.id) && e.unread).length || ""}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={<>{data ? `${list.length} messages` : "Loading…"}</>} icon="List" flush
          actions={<>
            <button className="icon-btn sm" onClick={() => void load(true)} disabled={busy} aria-label="Refresh mail" title="Refresh"><Icon name="RefreshCw" size={13} /></button>
            <select className="select" style={{ width: 110, height: 26 }} value={sort} onChange={(e) => setSort(e.target.value as "priority" | "date")} aria-label="Sort"><option value="date">Newest</option><option value="priority">Priority</option></select>
          </>}>
          <div style={{ padding: "0 12px 8px" }}><input className="input" placeholder="Search mail…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search mail" /></div>
          <ul className="list">
            {list.map((e) => (
              <li key={`${e.accountId}:${e.id}`} className="list-row clickable" onClick={() => setSel(e.id)}
                style={{ alignItems: "flex-start", background: cur?.id === e.id ? "var(--accent-soft)" : undefined }}>
                <i className="dot" style={{ background: e.unread ? "var(--accent)" : "transparent", marginTop: 6 }} />
                <div className="grow">
                  <div className="row"><span className="truncate small" style={{ fontWeight: e.unread ? 700 : 500 }}>{senderName(e.from)}</span><span className="tiny muted" style={{ marginLeft: "auto" }}>{e.received ? agoLabel(e.received) : ""}</span></div>
                  <div className="truncate small">{e.subject}</div>
                  <div className="truncate tiny muted">{e.snippet}</div>
                  <div className="row" style={{ gap: 4, marginTop: 2 }}>
                    {e.priority === "high" && <span className="badge red">High</span>}
                    {info.accounts.length > 1 && <span className="badge outline">{e.account.replace("Outlook · ", "")}</span>}
                  </div>
                </div>
              </li>
            ))}
            {data && list.length === 0 && <li className="list-row small muted">No messages.</li>}
          </ul>
        </Panel>
        {cur ? (
          <Panel title={cur.subject} icon="Mail" actions={<span className="badge green">Live</span>}>
            <div className="col" style={{ gap: 12 }}>
              <div className="small"><b>{cur.from}</b> <span className="muted">→ {cur.account} · {cur.received ? new Date(cur.received).toLocaleString() : ""}</span></div>
              <div className="mail-body">{body?.id === cur.id ? body.text || cur.snippet : <span className="muted">Loading…</span>}</div>
              <div className="row wrap">
                <button className="btn btn-primary" onClick={() => toTaskOf(cur, os.toast)}><Icon name="ListChecks" size={14} />Convert to task</button>
                {cur.webLink && <a className="btn" href={cur.webLink} target="_blank" rel="noreferrer"><Icon name="ExternalLink" size={14} />Reply in {providerName(cur)}</a>}
                <button className="btn" onClick={() => { patch(cur, { unread: !cur.unread }); void act(() => mailApi.setRead(cur, cur.unread), cur.unread ? "Marked read" : "Marked unread"); }}>{cur.unread ? "Mark read" : "Mark unread"}</button>
                <button className="btn btn-ghost" onClick={() => { patch(cur, null); void act(() => mailApi.archive(cur), "Archived"); }}><Icon name="Archive" size={14} />Archive</button>
              </div>
            </div>
          </Panel>
        ) : <Empty>{data ? "Inbox is empty" : "Loading…"}</Empty>}
      </div>
    </>
  );
}

/** Sample mail shown until an account is connected (and in the public demo). */
function MockInbox({ hint }: { hint: string }) {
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

  const toTask = (e: Email) => toTaskOf(e, os.toast);

  return (
    <>
      <div style={{ marginBottom: 12 }}><MockBanner>Sample mail — these messages are fictional. {hint}</MockBanner></div>
      <div className="grid" style={ROW_GRID}>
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
                <button className="btn" disabled title="Connect an account for live mail">Reply</button>
                <button className="btn btn-ghost" disabled title="Connect an account for live mail"><Icon name="Archive" size={14} />Archive</button>
              </div>
            </div>
          </Panel>
        ) : <Empty>No message selected</Empty>}
      </div>
    </>
  );
}
