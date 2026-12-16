import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { Panel } from "../../components/ui";
import { mailApi, MailApiError, type MailAccount, type MailAccounts, type OutlookFlow } from "../../core/mail";

const errText = (e: unknown) => (e instanceof MailApiError ? e.message : "Something went wrong.");

/** Connect and remove live mail accounts. Passwords and tokens go straight to the backend and are never shown again. */
export function MailSetup({ info, onChange, onClose }: { info: MailAccounts; onChange: () => void; onClose?: () => void }) {
  const [which, setWhich] = useState<"gmail" | "outlook" | null>(info.accounts.length ? null : "gmail");
  const remove = async (a: MailAccount) => {
    if (!window.confirm(`Disconnect ${a.label} (${a.address})? Its mail stays in ${a.provider === "outlook" ? "Outlook" : "Gmail"}; CQ OS just stops reading it.`)) return;
    await mailApi.remove(a.id);
    onChange();
  };
  return (
    <Panel title="Mail accounts" icon="Inbox" actions={onClose && <button className="btn btn-sm btn-ghost" onClick={onClose}>Done</button>}>
      {info.accounts.length > 0 && (
        <ul className="list" style={{ marginBottom: 10 }}>
          {info.accounts.map((a) => (
            <li key={a.id} className="list-row small">
              <Icon name={a.provider === "outlook" ? "Mail" : "Inbox"} size={14} />
              <span className="grow"><b>{a.label}</b> <span className="muted">{a.address}</span></span>
              <span className="badge green">Live</span>
              <button className="btn btn-sm btn-ghost" onClick={() => void remove(a)} aria-label={`Disconnect ${a.label}`}>Disconnect</button>
            </li>
          ))}
        </ul>
      )}
      <div className="row" style={{ gap: 8, marginBottom: 10 }}>
        <button className={`btn btn-sm ${which === "gmail" ? "btn-primary" : ""}`} onClick={() => setWhich("gmail")}><Icon name="Plus" size={13} />Gmail</button>
        <button className={`btn btn-sm ${which === "outlook" ? "btn-primary" : ""}`} onClick={() => setWhich("outlook")}><Icon name="Plus" size={13} />Outlook</button>
      </div>
      {which === "gmail" && <GmailForm onDone={() => { setWhich(null); onChange(); }} />}
      {which === "outlook" && <OutlookForm ready={info.outlookReady} onDone={() => { setWhich(null); onChange(); }} />}
      <p className="tiny muted" style={{ marginTop: 10 }}>
        Mail stays in Gmail and Outlook. CQ OS reads the newest messages when you open this page and fetches a message only when you open it; nothing is stored.
        Passwords and sign-in tokens are kept by the CQ OS backend on this computer (never in the browser, never synced), and mail is only readable from this computer.
        Check your institution’s policy before connecting work accounts that may contain patient information.
      </p>
    </Panel>
  );
}

function GmailForm({ onDone }: { onDone: () => void }) {
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("Gmail");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true); setError("");
    try { await mailApi.addImap({ label, address, password }); setPassword(""); onDone(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <form className="col" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <ol className="small gcal-steps">
        <li>Turn on <a href="https://myaccount.google.com/signinoptions/two-step-verification" target="_blank" rel="noreferrer">2-Step Verification</a> for your Google account (needed for app passwords).</li>
        <li>Create an <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">app password</a> named “CQ OS” and copy the 16 letters.</li>
        <li>Paste it below with your Gmail address. You can revoke it from the same Google page any time.</li>
      </ol>
      <div className="row wrap" style={{ gap: 8 }}>
        <input className="input" style={{ flex: "1 1 200px" }} type="email" autoComplete="off" placeholder="you@gmail.com" aria-label="Gmail address" value={address} onChange={(e) => setAddress(e.target.value)} />
        <input className="input" style={{ flex: "1 1 180px" }} type="password" autoComplete="new-password" placeholder="App password" aria-label="Gmail app password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <input className="input" style={{ flex: "0 1 140px" }} placeholder="Name" aria-label="Account name" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button className="btn btn-primary" type="submit" disabled={busy || !address.trim() || !password.trim()}>{busy ? "Checking…" : "Connect Gmail"}</button>
      </div>
      {error && <p className="small" role="alert" style={{ color: "var(--red)" }}>{error}</p>}
    </form>
  );
}

function OutlookForm({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [clientId, setClientId] = useState("");
  const [label, setLabel] = useState("Outlook");
  const [flow, setFlow] = useState<OutlookFlow | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const poll = (f: OutlookFlow) => {
    timer.current = window.setTimeout(async () => {
      try {
        const r = await mailApi.pollOutlook(f.flowId);
        if (r.status === "ok") { setFlow(null); onDone(); } else poll(f);
      } catch (e) { setFlow(null); setError(errText(e)); }
    }, 5000);
  };
  const start = async () => {
    setBusy(true); setError("");
    try { const f = await mailApi.startOutlook({ label, clientId: ready ? undefined : clientId }); setFlow(f); poll(f); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };

  if (flow) {
    return (
      <div className="col" style={{ gap: 8 }}>
        <p className="small">Open <a href={flow.verificationUri} target="_blank" rel="noreferrer">{flow.verificationUri}</a>, enter this code and sign in with the Outlook account for <b>{label}</b>:</p>
        <p className="mail-code" aria-label="Sign-in code">{flow.userCode}</p>
        <p className="tiny muted">Waiting for you to finish signing in… (the code works for {Math.round(flow.expiresIn / 60)} minutes)</p>
        <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => { window.clearTimeout(timer.current); setFlow(null); }}>Cancel</button>
      </div>
    );
  }
  return (
    <form className="col" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void start(); }}>
      {!ready && (
        <ol className="small gcal-steps">
          <li>Sign in to the <a href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noreferrer">Microsoft Entra admin center</a> → <b>App registrations</b> → <b>New registration</b>. Name it “CQ OS”; for account types choose <b>Accounts in any organizational directory and personal Microsoft accounts</b>. No redirect URI.</li>
          <li>Under <b>Authentication</b>, set <b>Allow public client flows</b> to <b>Yes</b>.</li>
          <li>Under <b>API permissions</b>, add Microsoft Graph delegated permissions <b>Mail.ReadWrite</b> and <b>User.Read</b>.</li>
          <li>Copy the <b>Application (client) ID</b> from Overview and paste it here. You only do this once for all five accounts.</li>
        </ol>
      )}
      <div className="row wrap" style={{ gap: 8 }}>
        {!ready && <input className="input" style={{ flex: "1 1 260px" }} placeholder="Application (client) ID" aria-label="Microsoft application client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />}
        <input className="input" style={{ flex: "1 1 180px" }} placeholder="Name, e.g. Outlook · Clinic" aria-label="Account name" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button className="btn btn-primary" type="submit" disabled={busy || (!ready && !clientId.trim())}>{busy ? "Starting…" : "Get sign-in code"}</button>
      </div>
      <p className="tiny muted">Work and school accounts: if Microsoft says the app needs admin approval, your IT department has to allow it. Until then, open that account from the launcher.</p>
      {error && <p className="small" role="alert" style={{ color: "var(--red)" }}>{error}</p>}
    </form>
  );
}
