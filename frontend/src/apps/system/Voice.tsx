import { useState } from "react";
import { Icon } from "../../components/Icon";
import { PageHead, Panel } from "../../components/ui";
import { interpret } from "../../core/commands";
import { agoLabel } from "../../core/dates";
import { useOS } from "../../core/os";
import { useCollection } from "../../core/store";
import { useBackend } from "../../core/backend";

/** Utterances from the handoff, with the command each must resolve to. */
export const VOICE_SPEC: [string, string][] = [
  ["Open my email", "nav:/email"], ["Show my calendar", "nav:/calendar"], ["Open my habit tracker", "nav:/habits"],
  ["Show my tasks", "nav:/tasks"], ["Show my projects", "nav:/projects"], ["Open my financial dashboard", "nav:/finances"],
  ["Open Jellyfin", "app:jellyfin"], ["Open my audiobook app", "app:audiobooks"], ["Open my manga reader", "app:manga"],
  ["Open my book reader", "app:ebooks"], ["Open Zotero", "nav:/zotero"], ["Open my research", "nav:/research"],
  ["Open academic writing", "nav:/writing"], ["Show my files", "nav:/files"], ["Open GitHub", "app:github"],
  ["Open my blog", "app:blog"], ["Show my inbox", "nav:/inbox"], ["Open my knowledge base", "nav:/knowledge"],
  ["Start my weekly review", "nav:/review"], ["Start my monthly review", "act:monthly-review"], ["Show the ecosystem map", "nav:/map"], ["Go back", "act:back"], ["Go home", "nav:/launcher"],
  ["Hey CQ, could you please open jelly fin", "app:jellyfin"], ["take me to my schedule", "nav:/calendar"], ["what should I work on next", "act:engage"],
  ["add task call the lab about results", "act:capture"], ["remind me to renew the parking permit", "act:capture"], ["search for telehealth", "act:search"],
  ["what am I waiting on", "act:waiting"], ["start my day", "act:briefing"],
];

export default function VoicePage() {
  const os = useOS();
  const backend = useBackend();
  const [log] = useCollection("voiceLog");
  const [text, setText] = useState("");
  const [results, setResults] = useState<{ u: string; expected: string; got?: string; ok: boolean }[] | null>(null);
  const v = os.voice;

  const selfTest = () => {
    setResults(VOICE_SPEC.map(([u, expected]) => {
      const hit = interpret(u, os.commands);
      return { u, expected, got: hit?.command.id, ok: hit?.command.id === expected };
    }));
  };

  const groups = ["Navigate", "Actions", "Apps"] as const;
  return (
    <div className="page">
      <PageHead title="Voice Assistant" icon="Mic" sub="Push-to-talk navigation. Speech is transcribed on your own hardware; commands are matched locally — no LLM or cloud API needed." />
      <div className="grid main-side">
        <div className="col" style={{ gap: "var(--gap)" }}>
          <Panel title="Talk to CQ OS" icon="Mic">
            <div className="row wrap" style={{ gap: 18, alignItems: "center" }}>
              <button onClick={os.toggleVoice} aria-label={v.state === "listening" ? "Stop listening" : "Start listening"}
                style={{ width: 96, height: 96, borderRadius: "50%", border: "none", cursor: "pointer", display: "grid", placeItems: "center",
                  background: v.state === "listening" ? "var(--red)" : v.state === "processing" ? "var(--amber)" : "var(--accent)", color: "#fff", boxShadow: "var(--shadow-pop)" }}>
                <Icon name={v.state === "processing" ? "AudioLines" : v.state === "listening" ? "MicOff" : "Mic"} size={38} />
              </button>
              <dl className="grow" style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: "6px 12px", margin: 0 }}>
                <dt className="muted">Microphone</dt><dd style={{ margin: 0, fontWeight: 600 }}>{v.state === "listening" ? "Listening — pause to finish" : v.state === "processing" ? "Transcribing locally…" : "Idle (Alt+M)"}</dd>
                <dt className="muted">Engine</dt><dd style={{ margin: 0 }}>{v.engine.label} {v.engine.local ? <span className="badge green">On-device</span> : <span className="badge amber">May use vendor servers</span>}</dd>
                <dt className="muted">Recognized speech</dt><dd style={{ margin: 0 }}>{v.trace?.heard || v.trace?.interim ? `“${v.trace.heard || v.trace.interim}”` : "—"}</dd>
                <dt className="muted">Interpreted command</dt><dd style={{ margin: 0 }}>{v.trace?.command ?? "—"}</dd>
                <dt className="muted">Result</dt><dd style={{ margin: 0, color: v.trace?.ok === false ? "var(--red)" : "var(--green)" }}>{v.trace?.result ?? "—"}</dd>
              </dl>
            </div>
            <div className="row" style={{ marginTop: 14 }}>
              <input className="input" placeholder="Text fallback — type a command, e.g. “open jellyfin”" value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { const r = os.run(text, "text"); if (r.ok) os.toast(r.result); setText(""); } }} aria-label="Typed command" />
              <button className="btn btn-primary" onClick={() => { if (text.trim()) { os.run(text, "text"); setText(""); } }}>Run</button>
            </div>
          </Panel>

          <Panel title="Self-test: handoff voice commands" icon="CheckCircle2" actions={<button className="btn btn-sm" onClick={selfTest}><Icon name="Play" size={13} />Run {VOICE_SPEC.length} checks</button>} flush>
            {results ? (
              <>
                <div className="small" style={{ padding: "0 12px 8px", fontWeight: 600, color: results.every((r) => r.ok) ? "var(--green)" : "var(--red)" }}>{results.filter((r) => r.ok).length}/{results.length} utterances routed correctly</div>
                <ul className="list">{results.map((r) => (
                  <li key={r.u} className="list-row small"><Icon name={r.ok ? "CheckCircle2" : "X"} size={14} /><span className="grow">“{r.u}”</span><code className="tiny">{r.got ?? "no match"}</code></li>
                ))}</ul>
              </>
            ) : <p className="small muted" style={{ padding: "0 12px 12px" }}>Runs each phrase through the same interpreter that handles speech, without needing a microphone.</p>}
          </Panel>
        </div>

        <div className="col" style={{ gap: "var(--gap)" }}>
          <Panel title="Speech engines" icon="Cpu">
            <ul className="list col" style={{ gap: 8 }}>
              {v.engines.map((e) => (
                <li key={e.id} className="row small" style={{ alignItems: "flex-start" }}>
                  <i className="dot" style={{ marginTop: 5, background: e.available ? "var(--green)" : "var(--border-strong)" }} />
                  <div className="grow"><b style={{ fontWeight: 600 }}>{e.label}</b>{v.engine.id === e.id && <span className="badge accent" style={{ marginLeft: 6 }}>Active</span>}<div className="tiny muted">{e.note}</div></div>
                </li>
              ))}
            </ul>
            {backend.whisperModel && <p className="tiny muted" style={{ marginTop: 8 }}>Whisper model: {backend.whisperModel}</p>}
          </Panel>
          <Panel title="Recent commands" icon="List" flush>
            <ul className="list">{log.slice(0, 10).map((l) => (
              <li key={l.id} className="list-row small" style={{ alignItems: "flex-start" }}>
                <Icon name={l.ok ? "CheckCircle2" : "X"} size={13} />
                <div className="grow"><div>“{l.heard}”</div><div className="tiny muted">{l.result} · {l.engine}</div></div>
                <span className="tiny muted">{agoLabel(l.at)}</span>
              </li>))}
            </ul>
            {!log.length && <div className="empty small">No commands yet</div>}
          </Panel>
          <Panel title="iPhone & iPad notes" icon="Smartphone">
            <ul className="small dim" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
              <li>Safari allows the microphone only after a tap, over HTTPS (or localhost).</li>
              <li>No continuous background listening in a mobile browser — push-to-talk by design.</li>
              <li>Audio is sent to your desktop’s Whisper service; reaching it remotely needs a tunnel/VPN.</li>
            </ul>
          </Panel>
        </div>
      </div>

      <Panel title="Command reference (generated from the registry)" icon="Keyboard" style={{ marginTop: 12 }}>
        <div className="grid cols-3">
          {groups.map((g) => (
            <div key={g}>
              <h3 style={{ marginBottom: 6 }}>{g}</h3>
              <ul className="list">{os.commands.filter((c) => c.group === g).map((c) => (
                <li key={c.id} className="row small" style={{ padding: "3px 0", alignItems: "flex-start" }}>
                  <Icon name={c.icon ?? "Zap"} size={13} className="muted" />
                  <span className="grow"><b style={{ fontWeight: 600 }}>{c.title}</b> <span className="tiny muted">— “{c.phrases.slice(0, 3).join("”, “")}”</span></span>
                  {c.shortcut && <span className="tiny">{c.shortcut.split(" ").map((k, i) => <kbd key={i}>{k}</kbd>)}</span>}
                </li>
              ))}</ul>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
