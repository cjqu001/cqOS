// Speech input engines. All of them just produce text for `interpret()`.
//
//  local-whisper : records with MediaRecorder and posts audio to the CQ OS backend,
//                  which runs faster-whisper (MIT, CTranslate2) on your own machine.
//  browser       : the Web Speech API. Convenient fallback for the static demo, but
//                  Chrome and Safari may send audio to the vendor's servers — it is
//                  labelled as such in the UI and never the default when local works.
//  text          : typed commands (always available).
import { apiBase } from "./backend";

export type EngineId = "local-whisper" | "browser" | "text";

export interface EngineInfo {
  id: EngineId;
  label: string;
  local: boolean;
  available: boolean;
  note: string;
}

type SR = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};

function SpeechRecognitionCtor(): (new () => SR) | null {
  const w = globalThis as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function hasMicrophoneApi(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

export function engines(backendOk: boolean, whisperOk: boolean): EngineInfo[] {
  return [
    {
      id: "local-whisper", label: "Local Whisper (on your hardware)", local: true,
      available: backendOk && whisperOk && hasMicrophoneApi(),
      note: backendOk ? (whisperOk ? "faster-whisper running in the CQ OS backend" : "Backend running but faster-whisper is not installed") : "Start the CQ OS backend to enable",
    },
    {
      id: "browser", label: "Browser speech (fallback)", local: false,
      available: !!SpeechRecognitionCtor(),
      note: "Web Speech API — Chrome/Safari may process audio on vendor servers",
    },
    { id: "text", label: "Typed commands", local: true, available: true, note: "Always available" },
  ];
}

export function pickEngine(pref: string, list: EngineInfo[]): EngineInfo {
  const byId = (id: string) => list.find((e) => e.id === id && e.available);
  if (pref !== "auto") return byId(pref) ?? list.find((e) => e.id === "text")!;
  return byId("local-whisper") ?? byId("browser") ?? list.find((e) => e.id === "text")!;
}

export interface Listening {
  stop: () => void; // finish and transcribe
  cancel: () => void;
}

export interface ListenHandlers {
  onInterim?: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (msg: string) => void;
  onState?: (s: "listening" | "processing" | "idle") => void;
  hints?: string[]; // vocabulary hints (app names) for Whisper
}

export async function listen(engine: EngineId, h: ListenHandlers): Promise<Listening | null> {
  if (engine === "browser") return listenBrowser(h);
  if (engine === "local-whisper") return listenWhisper(h);
  h.onError("Voice input unavailable — type a command instead.");
  return null;
}

function listenBrowser(h: ListenHandlers): Listening | null {
  const Ctor = SpeechRecognitionCtor();
  if (!Ctor) { h.onError("This browser has no speech recognition. Use typed commands."); return null; }
  const rec = new Ctor();
  rec.lang = "en-US";
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = "";
  let done = false;
  rec.onresult = (e) => {
    let interim = "";
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    h.onInterim?.(finalText + interim);
  };
  rec.onerror = (e) => { if (!done) { done = true; h.onState?.("idle"); h.onError(e.error === "not-allowed" ? "Microphone permission denied." : `Speech error: ${e.error}`); } };
  rec.onend = () => {
    if (done) return;
    done = true;
    h.onState?.("idle");
    if (finalText.trim()) h.onFinal(finalText.trim());
    else h.onError("Didn't catch that — try again or type the command.");
  };
  rec.start();
  h.onState?.("listening");
  return { stop: () => rec.stop(), cancel: () => { done = true; rec.abort(); h.onState?.("idle"); } };
}

async function listenWhisper(h: ListenHandlers): Promise<Listening | null> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  } catch {
    h.onError("Microphone unavailable or permission denied.");
    return null;
  }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  let cancelled = false;
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  // Auto-stop after a short silence (simple RMS voice-activity detection).
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let heard = false;
  let silentSince = performance.now();
  const started = performance.now();
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
    const now = performance.now();
    if (rms > 0.02) { heard = true; silentSince = now; }
    if ((heard && now - silentSince > 1200) || now - started > 10000) stop();
  }, 100);

  const cleanup = () => {
    window.clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => undefined);
  };

  rec.onstop = async () => {
    cleanup();
    if (cancelled) { h.onState?.("idle"); return; }
    h.onState?.("processing");
    try {
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      const form = new FormData();
      form.append("audio", blob, "speech.webm");
      if (h.hints?.length) form.append("hints", h.hints.join(", "));
      const res = await fetch(`${apiBase()}/api/voice/transcribe`, { method: "POST", body: form });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { text: string };
      h.onState?.("idle");
      if (data.text?.trim()) h.onFinal(data.text.trim());
      else h.onError("Didn't catch that — try again or type the command.");
    } catch (err) {
      h.onState?.("idle");
      h.onError(`Local transcription failed (${(err as Error).message}).`);
    }
  };

  function stop() { if (rec.state === "recording") rec.stop(); }
  rec.start(250);
  h.onState?.("listening");
  return { stop, cancel: () => { cancelled = true; stop(); } };
}

/** Optional spoken feedback using the OS's local voices via speechSynthesis. */
export function speak(text: string) {
  try {
    const s = globalThis.speechSynthesis;
    if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const local = s.getVoices().find((v) => v.localService && v.lang.startsWith("en"));
    if (local) u.voice = local;
    u.rate = 1.05;
    s.speak(u);
  } catch { /* ignore */ }
}
