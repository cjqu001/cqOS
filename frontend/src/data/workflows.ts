import type { FlowStep } from "../components/diagrams";

export const WORKFLOWS: { id: string; title: string; steps: FlowStep[] }[] = [
  { id: "wf-gtd", title: "GTD: capture through completion", steps: [
    { t: "Capture", s: "Alt+N · voice · email" }, { t: "Inbox", s: "one universal list" }, { t: "Clarify", s: "what is it?" },
    { t: "Actionable?", s: "no → trash/someday/ref", tone: "amber" }, { t: "< 2 minutes?", s: "yes → do it now", tone: "amber" },
    { t: "Delegate / defer", s: "waiting-for · scheduled", tone: "blue" }, { t: "Organize", s: "context · project · deadline" },
    { t: "Engage", s: "context · time · energy" }, { t: "Done", s: "logged for review", tone: "green" }, { t: "Weekly review", s: "reflect & reset", tone: "violet" },
  ] },
  { id: "wf-morning", title: "Morning dashboard review", steps: [
    { t: "Open CQ OS", s: "or say “start my day”" }, { t: "1 · Habits", s: "tick today’s habits" }, { t: "2 · Work", s: "next actions & deadlines" },
    { t: "3 · Important", s: "decisions & goals" }, { t: "Briefing", s: "calendar · email · risks" }, { t: "Inbox pass", s: "clarify new items" },
    { t: "Time-block", s: "deep work on calendar", tone: "blue" }, { t: "Engage", s: "first task", tone: "green" },
  ] },
  { id: "wf-email", title: "Email-to-task conversion", steps: [
    { t: "Email arrives", s: "Outlook / Gmail adapter", tone: "red" }, { t: "Triage score", s: "priority · project · keywords" }, { t: "Unified view", s: "prioritized list" },
    { t: "Convert to task", s: "one click / voice" }, { t: "GTD inbox", s: "linked to message id" }, { t: "Clarify", s: "project · context · due" }, { t: "Next action", s: "email stays in mailbox", tone: "green" },
  ] },
  { id: "wf-voice", title: "Voice command processing", steps: [
    { t: "Mic button / Alt+M", s: "push to talk" }, { t: "Record audio", s: "MediaRecorder + VAD" }, { t: "Local Whisper", s: "faster-whisper · GPU or CPU", tone: "violet" },
    { t: "Text", s: "or browser STT / typed" }, { t: "Normalize", s: "wake words · fillers" }, { t: "Interpret", s: "verbs · phrases · fuzzy" },
    { t: "Command registry", s: "nav · apps · actions" }, { t: "Run action", s: "navigate · open · capture" }, { t: "Feedback", s: "HUD (+ optional TTS)", tone: "green" },
  ] },
  { id: "wf-research", title: "Research project development", steps: [
    { t: "Question", s: "project + outcome" }, { t: "Protocol / IRB", s: "milestones" }, { t: "Literature", s: "Zotero collection", tone: "red" },
    { t: "Data", s: "research DB · NAS", tone: "blue" }, { t: "Analysis", s: "code in GitHub", tone: "red" }, { t: "Tables & figures", s: "project files" },
    { t: "Manuscript", s: "Academic Writing" }, { t: "Co-author review", s: "shared workspace", tone: "violet" }, { t: "Submit", s: "journal deadline", tone: "green" },
  ] },
  { id: "wf-litreview", title: "Literature review", steps: [
    { t: "Search strategy", s: "databases" }, { t: "Import", s: "into Zotero", tone: "red" }, { t: "De-duplicate", s: "" },
    { t: "Title/abstract", s: "two reviewers" }, { t: "Resolve conflicts", s: "", tone: "amber" }, { t: "Full text", s: "PDFs linked" },
    { t: "Extract data", s: "" }, { t: "Synthesize", s: "PRISMA flow" }, { t: "Write up", s: "cite with [@key]", tone: "green" },
  ] },
  { id: "wf-cowriting", title: "Collaborative academic writing", steps: [
    { t: "Template", s: "journal-specific" }, { t: "Outline", s: "IMRaD sections" }, { t: "Draft", s: "autosave · word counts" },
    { t: "Cite", s: "Zotero → [@key]", tone: "red" }, { t: "Invite co-authors", s: "project-level access", tone: "violet" }, { t: "Comment / suggest", s: "track changes", tone: "violet", dashed: true },
    { t: "Resolve", s: "version snapshot" }, { t: "Final draft", s: "", tone: "green" },
  ] },
  { id: "wf-publish", title: "Manuscript publication", steps: [
    { t: "Final draft", s: "all comments resolved" }, { t: "Bibliography", s: "CSL style", dashed: true }, { t: "Export", s: "DOCX · PDF · LaTeX (Pandoc)", dashed: true },
    { t: "Submission package", s: "cover letter · figures", dashed: true }, { t: "Submit", s: "journal portal", tone: "red" }, { t: "Revisions", s: "new version branch" }, { t: "Accepted", s: "update project", tone: "green" },
  ] },
  { id: "wf-files", title: "File organization", steps: [
    { t: "New file", s: "scan · download · photo" }, { t: "File inbox", s: "NAS /inbox" }, { t: "Index", s: "metadata · text", dashed: true },
    { t: "Suggest", s: "name · folder · project", tone: "violet" }, { t: "Duplicate check", s: "size + hash", tone: "amber" }, { t: "You approve", s: "nothing moves silently" }, { t: "Filed & tagged", s: "linked to project", tone: "green" },
  ] },
  { id: "wf-register", title: "Application registration", steps: [
    { t: "Add application", s: "Launcher → Add" }, { t: "Name · URL · icon", s: "category · aliases" }, { t: "Integration level", s: "1 link → 6 workflow" },
    { t: "Saved locally", s: "+ backend if running" }, { t: "Command registry", s: "auto-generates “open …”" }, { t: "Voice & palette", s: "no code changes", tone: "green" },
  ] },
  { id: "wf-demo", title: "GitHub demonstration publishing", steps: [
    { t: "Commit to main", s: "" }, { t: "GitHub Actions", s: "checkout · npm ci" }, { t: "Typecheck · lint · test", s: "fail → stop", tone: "amber" },
    { t: "Build demo", s: "vite --mode demo" }, { t: "Upload artifact", s: "" }, { t: "Deploy Pages", s: "same permanent URL", tone: "green" },
  ] },
];
