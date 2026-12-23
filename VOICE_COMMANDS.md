# Voice commands

Voice is **functional in Phase 1** and runs on your own hardware.

![Voice pipeline](docs/workflows/wf-voice.svg)

## How it works
1. Press **Voice** in the top bar (or `Alt M`, or the mic button on mobile). Speak; pause ~1 s to finish (or press again). `Esc` cancels.
2. Audio is recorded in the browser (MediaRecorder) and sent to the CQ OS backend.
3. **faster-whisper** transcribes it locally (default model `base.en`; MIT-licensed code and weights). No cloud service.
4. The text goes through the **command interpreter** — the same one the `Ctrl K` palette uses — which needs no LLM.
5. The command runs; the HUD shows **microphone status → recognized speech → interpreted command → result**.

## Engines
| Engine | Local? | When |
|---|---|---|
| Local Whisper (backend) | ✅ on-device | Default when the backend is running |
| Browser Web Speech API | ⚠️ Chrome/Safari may send audio to the vendor | Fallback (e.g. on the public demo); labelled in the UI |
| Typed commands | ✅ | Always available (`Ctrl K`, Voice page text box) |

Choose in **Settings → Voice**.

## Commands
Navigation (any of the verbs *open, show, show me, go to, take me to, launch, start, bring up, pull up, display, view, switch to*):

| Phrase | Goes to |
|---|---|
| “open my email” | Email |
| “show my calendar” / “my schedule” / “agenda” | Calendar |
| “open my habit tracker” / “habits” | Habits |
| “show my tasks” / “to do list” / “next actions” | Tasks |
| “what’s coming up” | Tasks → Upcoming |
| “share my days off” | Calendar → Share days off |
| “show my projects” | Projects |
| “open my financial dashboard” / “finances” / “budget” | Finances |
| “open Zotero” / “references” | Zotero |
| “open my research” | Research hub |
| “open academic writing” / “manuscript” | Academic writing |
| “show my files” / “documents” | Files & NAS |
| “open my blog” | Blog & website |
| “show my inbox” / “GTD” | GTD inbox |
| “open my knowledge base” / “notes” | Knowledge base |
| “start my weekly review” / “daily review” | Review |
| “show the ecosystem map” | Ecosystem map |
| “architecture”, “roadmap”, “settings”, “launcher”, “media”, “voice assistant” | … |
| “go home” / “go back” | Today / previous page |

Applications (generated from the launcher — every registered app, by name or alias): “open Jellyfin”, “open my audiobook app”, “open my manga reader”, “open my book reader”, “open GitHub”, “launch WhatsApp”, “open Outlook”, …

Actions:
| Phrase | Does |
|---|---|
| “add task …”, “add a task to …”, “capture …”, “new idea …”, “remind me to …”, “note that …” | Captures to the GTD inbox |
| “open monthly motivation”, “monthly reading” | Opens your monthly reading (set in Settings → General) and marks it read for this month. |
| “edit sidebar”, “customize the sidebar” | Opens the sidebar's edit mode: pin, hide and reorder pages, or restore defaults. |
| “ideas”, “new idea” · “idea: …”, “new idea about …” | Opens the Ideas panel, or saves the idea straight away, tagged with the page you're on. (“add a task …” still goes to the GTD inbox.) |
| “log pushups 10”, “log 5 pullups”, “mark multivitamins done”, “I did twenty glute squeezes yesterday”, “mark sprints missed”, “clear pushups” | Logs, marks missed or clears a day in your Habit Tracker: today by default, or “yesterday”, “the day before yesterday”, “3 days ago”, “on Monday” (up to 6 days back). Names match loosely (plurals, abbreviations like “glute sqz”). Counted habits need a number; checkbox habits don’t. Needs the backend + tracker URL. |
| “log 10 more pushups”, “I did another 5 pullups” | Adds to the day’s total instead of replacing it (counted habits only). |
| “search for …”, “find …”, “look up …” | Universal search |
| “what should I work on next?” | Engage view |
| “what am I waiting on?” | Waiting-for list |
| “nas books” | Books page showing only your NAS books |
| “someday list” · “reference list” | Someday/maybe or reference items |
| “start my day”, “morning briefing”, “read my schedule” | Today with briefing |

Natural variations are handled: wake words (“hey CQ”), politeness (“could you please”), punctuation from Whisper (“Go back!”), split words (“jelly fin”) and small mis-hearings (“zotaro”).

## Keyboard equivalents
`Ctrl K` palette · `Alt M` voice · `Alt N` capture · `Alt I` ideas · `/` search · `g` then `h` Today, `l` Launcher, `i` Inbox, `t` Tasks, `p` Projects, `c` Calendar, `e` Email, `k` Knowledge, `r` Research, `f` Files, `m` Media, `w` Review, `s` Settings, `v` Voice.

## Verification (Phase 1)
- **Unit tests:** all 30 handoff/variation utterances route correctly (`frontend/src/__tests__/commands.test.ts`).
- **End-to-end speech:** `scripts/voice_e2e.py` speaks 24 commands with Windows’ built-in TTS, transcribes them with faster-whisper through the real `/api/voice/transcribe` endpoint and stores the transcripts in `tests/fixtures/voice_transcripts.json`; the test suite checks every transcript routes to the right command. Result on this machine: **24/24 correct, ~0.45 s per command on CPU** after the one-time model download.
- **Self-test button:** Voice page → *Run checks*.
- **Still to verify:** a live microphone in your browser (needs you at the desk) — open the app, allow the mic, say “open Jellyfin”.

## Performance & GPU
The model runs on CPU by default here because the CUDA runtime libraries (cuBLAS/cuDNN for CUDA 12) aren’t installed. To use the RTX GPU: `pip install nvidia-cublas-cu12 nvidia-cudnn-cu12==9.*` and restart the backend; `CQOS_WHISPER_MODEL=small.en` improves accuracy.

## iPhone / iPad limitations
- Safari grants the microphone only after a user tap and only on **HTTPS** (or localhost) — remote use needs HTTPS (e.g. Cloudflare Tunnel or Tailscale).
- Mobile browsers do **not** allow continuous background listening; a locked phone stops audio capture. CQ OS is push-to-talk by design. A native wrapper or Shortcuts integration could improve hands-free use later (Phase 7).
- Audio goes from the phone to the desktop’s backend for transcription; the phone does no heavy work.
- Web Speech API on iOS uses Apple’s servers — prefer local Whisper.

## Future conversational assistant (Phase 6–7)
Whisper (streaming) → local LLM via Ollama/llama.cpp with tool calls into the **same command registry** → confirmation for destructive/irreversible actions (“move that email to trash?”) → Piper speech output with interruption handling and conversational memory.
