// The link friends and coworkers get: a public page saying which days are off. The backend makes it
// from the New Innovations schedule (backend/app/share.py); this panel previews, turns on and shares it.
import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { Panel } from "../../components/ui";
import { apiBase } from "../../core/backend";
import { useOS } from "../../core/os";

export interface ShareState {
  on: boolean; url?: string; name: string; hours: boolean;
  lastPublished?: string; lastError?: string;
  days: { day: string; kind: "off" | "work" | "night" | "both" | "after" | "unknown"; text: string }[];
}

const PATH = "/api/share/schedule";

export function ShareDaysOff({ onClose }: { onClose: () => void }) {
  const os = useOS();
  const [s, setS] = useState<ShareState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const call = useCallback(async (change?: Partial<Pick<ShareState, "on" | "hours" | "name">>) => {
    setBusy(true); setError("");
    try {
      const r = await fetch(`${apiBase()}${PATH}`, change ? { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) } : undefined);
      const body = (await r.json()) as ShareState & { detail?: string };
      if (!r.ok) throw new Error(body.detail ?? `HTTP ${r.status}`);
      setS(body);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn’t reach CQ OS."); } finally { setBusy(false); }
  }, []);
  useEffect(() => { void call(); }, [call]);

  const send = async () => {
    if (!s?.url) return;
    if (typeof navigator.share === "function") { try { await navigator.share({ title: `${s.name}’s days off`, url: s.url }); } catch { /* closed the share sheet */ } return; }
    try { await navigator.clipboard.writeText(s.url); os.toast("Link copied"); } catch { os.toast("Select the link and copy it"); }
  };
  const gaps = s?.days.filter((d) => d.kind === "unknown").length ?? 0;

  return (
    <Panel title="Share your days off" icon="Share2" className="share-off" actions={<button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><Icon name="X" size={14} /></button>}>
      {s && <>
        <p>{s.on ? "Anyone with this link can see which days you’re off. It updates by itself while this computer is on. A new link takes about a minute to start working." : "Makes one web page you can text to friends. It shows which days you’re off, working or on nights, and nothing else."}</p>
        {s.on && s.url && <p className="row share-link"><a href={s.url} target="_blank" rel="noreferrer">{s.url.replace(/^https:\/\//, "")}</a><button className="btn btn-primary" onClick={() => void send()}><Icon name="Send" size={14} />Send link</button></p>}
        <label className="row small"><input type="checkbox" checked={s.hours} disabled={busy} onChange={(e) => void call({ hours: e.target.checked })} />Show shift hours</label>
        <p className="small muted">Shift names, workplaces, rotations and PTO are never on the page.{gaps > 0 && ` ${gaps} days with nothing in New Innovations say “Not posted yet”.`}</p>
        <div className="row">
          <a className="btn" href={`${apiBase()}${PATH}/page`} target="_blank" rel="noreferrer"><Icon name="Eye" size={14} />Preview</a>
          {s.on
            ? <button className="btn btn-ghost btn-danger" disabled={busy} onClick={() => void call({ on: false })}>Take the page down</button>
            : <button className="btn btn-primary" disabled={busy} onClick={() => void call({ on: true })}>{busy ? "Working…" : "Create public link"}</button>}
        </div>
        {s.lastError && <p className="small" role="alert" style={{ color: "var(--red)" }}>Last update failed: {s.lastError}</p>}
      </>}
      {error && <p className="small" role="alert" style={{ color: "var(--red)" }}>{error}</p>}
    </Panel>
  );
}
