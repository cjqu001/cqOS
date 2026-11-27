// Synthetic demonstration data. Every person, project, email and file below is
// fictional. Dates are generated relative to today so the demo stays current.
import { lastNDays, rel, relAt } from "../core/dates";
import type {
  BlogPost, CalendarEvent, Collaborator, Email, FileItem, Habit, Manuscript, Note, Project, Reference, Repo, Task,
} from "../core/types";

function habitLog(pattern: number[], doneToday = false): Record<string, boolean> {
  // pattern: 1 = done, 0 = missed, oldest → newest (excluding today)
  const days = lastNDays(pattern.length + 1);
  const log: Record<string, boolean> = {};
  pattern.forEach((v, i) => { if (v) log[days[i]] = true; });
  if (doneToday) log[days[days.length - 1]] = true;
  return log;
}

export function seedHabits(): Habit[] {
  return [
    { id: "h1", name: "Morning walk", icon: "Footprints", targetPerWeek: 7, source: "mock", log: habitLog([1,1,0,1,1,1,1,1,0,1,1,1,1,1,1,0,1,1,1,1,1,1,1,1,0,1,1], true) },
    { id: "h2", name: "Read 30 min", icon: "BookOpen", targetPerWeek: 6, source: "mock", log: habitLog([1,0,1,1,0,1,1,1,1,0,1,1,0,1,1,1,1,1,0,1,1,1,0,1,1,1,1]) },
    { id: "h3", name: "Write 500 words", icon: "PenLine", targetPerWeek: 5, source: "mock", log: habitLog([0,1,1,0,1,0,1,1,1,0,0,1,1,1,0,1,1,0,1,1,1,0,1,1,0,1,1]) },
    { id: "h4", name: "Strength training", icon: "Dumbbell", targetPerWeek: 3, source: "mock", log: habitLog([1,0,0,1,0,1,0,1,0,0,1,0,1,0,1,0,0,1,0,1,0,0,1,0,1,0,1]) },
    { id: "h5", name: "Inbox to zero", icon: "Inbox", targetPerWeek: 5, source: "mock", log: habitLog([1,1,1,0,1,0,0,1,1,1,1,0,0,0,1,1,1,1,1,0,0,1,1,0,1,1,0]) },
    { id: "h6", name: "Meditate", icon: "Wind", targetPerWeek: 7, source: "mock", log: habitLog([1,1,1,1,0,1,1,1,1,1,1,1,0,1,1,1,1,1,1,1,1,0,1,1,1,1,1], true) },
  ];
}

export function seedCollaborators(): Collaborator[] {
  return [
    { id: "c1", name: "Dr. Amara Okafor", role: "Co-investigator", initials: "AO", color: "#7c3aed", access: { p1: "editor", p4: "editor" } },
    { id: "c2", name: "Ben Lindqvist", role: "Biostatistician", initials: "BL", color: "#0891b2", access: { p1: "editor", p8: "commenter" } },
    { id: "c3", name: "Priya Raman", role: "Research coordinator", initials: "PR", color: "#db2777", access: { p1: "editor", p4: "viewer" } },
    { id: "c4", name: "Tom Haller", role: "Developer", initials: "TH", color: "#ea580c", access: { p2: "editor" } },
    { id: "c5", name: "Lucía Ferrer", role: "Co-author", initials: "LF", color: "#16a34a", access: { p8: "editor", p1: "commenter" } },
  ];
}

export function seedProjects(): Project[] {
  return [
    {
      id: "p1", name: "Telehealth Adherence Study", category: "Research", status: "active", priority: 1, color: "#0f766e",
      description: "Retrospective cohort study of medication adherence after telehealth vs in-person follow-up.",
      outcome: "Manuscript submitted to a peer-reviewed family-medicine journal.",
      start: rel(-120), deadline: rel(24), shared: true,
      milestones: [
        { id: "m1", title: "IRB exemption confirmed", date: rel(-90), done: true },
        { id: "m2", title: "Dataset extracted & de-identified", date: rel(-40), done: true },
        { id: "m3", title: "Statistical analysis complete", date: rel(-6), done: true },
        { id: "m4", title: "Full draft to co-authors", date: rel(8), done: false },
        { id: "m5", title: "Journal submission", date: rel(24), done: false },
      ],
      collaborators: ["c1", "c2", "c3", "c5"], repo: "telehealth-adherence-analysis", zoteroCollection: "Telehealth Adherence",
      manuscriptId: "ms1", emailIds: ["e2", "e5"], fileIds: ["f3", "f4", "f9"],
      notes: "Primary outcome: PDC ≥ 0.8 at 6 months. Sensitivity analysis with 12-month window requested by Ben.",
      summary: "Analysis is complete and the Results section is drafted. The main blocker is the Discussion section and two unresolved co-author comments in Methods. On track for submission in 24 days if the full draft goes out by next week.",
      activity: [
        { at: relAt(0, 8, 12), who: "Ben Lindqvist", text: "Uploaded Table 2 (adjusted ORs) to shared files" },
        { at: relAt(-1, 16, 40), who: "Dr. Amara Okafor", text: "Commented on Methods §2.3 (exclusion criteria)" },
        { at: relAt(-2, 10, 5), who: "You", text: "Drafted Results section (1,240 words)" },
        { at: relAt(-4, 14, 22), who: "Priya Raman", text: "Completed data dictionary v3" },
      ],
    },
    {
      id: "p2", name: "CQ OS", category: "Software development", status: "active", priority: 1, color: "#2563eb",
      description: "Self-hosted personal operating system connecting all personal and professional apps.",
      outcome: "Phase 1 prototype running locally with public demo and design book.",
      start: rel(-3), deadline: rel(30), shared: false,
      milestones: [
        { id: "m6", title: "Phase 1 prototype", date: rel(0), done: true },
        { id: "m7", title: "Habit tracker API adapter", date: rel(14), done: false },
        { id: "m8", title: "Calendar + email adapters", date: rel(30), done: false },
      ],
      collaborators: ["c4"], repo: "cqOS", emailIds: [], fileIds: ["f10"],
      notes: "Integrate before rebuilding. Keep independent apps independent.",
      summary: "Phase 1 shell, launcher, GTD and voice navigation are working. Next: real adapters for the habit tracker and calendars.",
      activity: [{ at: relAt(0, 7, 30), who: "You", text: "Published Phase 1 demo" }],
    },
    {
      id: "p3", name: "Clinic Workflow Redesign", category: "Professional", status: "active", priority: 2, color: "#9333ea",
      description: "Reduce patient check-in time and duplicate documentation across the family-medicine clinic.",
      outcome: "New check-in workflow adopted by all front-desk staff.",
      start: rel(-45), deadline: rel(40), shared: false,
      milestones: [
        { id: "m9", title: "Current-state process map", date: rel(-20), done: true },
        { id: "m10", title: "Pilot with two front-desk staff", date: rel(5), done: false },
        { id: "m11", title: "Clinic-wide rollout", date: rel(40), done: false },
      ],
      collaborators: [], emailIds: ["e1", "e4"], fileIds: ["f5"],
      notes: "Front desk prefers tablet check-in. Need IT sign-off for kiosk mode.",
      summary: "Process map complete; pilot scheduled. Waiting on IT for tablet kiosk configuration.",
      activity: [{ at: relAt(-1, 11, 0), who: "You", text: "Sent pilot schedule to clinic manager" }],
    },
    {
      id: "p4", name: "Community Health Grant Renewal", category: "Academic", status: "active", priority: 1, color: "#dc2626",
      description: "Renewal application for the community diabetes-prevention program grant.",
      outcome: "Renewal application submitted before the funder deadline.",
      start: rel(-30), deadline: rel(12), shared: true,
      milestones: [
        { id: "m12", title: "Letters of support collected", date: rel(-2), done: false },
        { id: "m13", title: "Budget justification final", date: rel(6), done: false },
        { id: "m14", title: "Submit application", date: rel(12), done: false },
      ],
      collaborators: ["c1", "c3"], emailIds: ["e3"], fileIds: ["f6"],
      notes: "Funder portal requires PDF/A for attachments.",
      summary: "At risk: one letter of support is overdue and the budget justification is incomplete. Deadline in 12 days.",
      activity: [{ at: relAt(-1, 9, 15), who: "Priya Raman", text: "Uploaded two letters of support" }],
    },
    {
      id: "p5", name: "Home Office Renovation", category: "Household", status: "active", priority: 3, color: "#ca8a04",
      description: "Convert spare room into a quiet office with NAS rack and standing desk.",
      outcome: "Finished office with cabling, lighting and NAS rack installed.",
      start: rel(-20), deadline: rel(60), shared: false,
      milestones: [
        { id: "m15", title: "Electrician quote accepted", date: rel(-5), done: true },
        { id: "m16", title: "Cabling and lighting", date: rel(18), done: false },
      ],
      collaborators: [], emailIds: [], fileIds: [], notes: "", activity: [],
      summary: "Electrician booked. Waiting for the desk delivery date.",
    },
    {
      id: "p6", name: "Blog Relaunch", category: "Publishing", status: "active", priority: 3, color: "#0284c7",
      description: "Relaunch the personal blog with a new theme and three anchor posts.",
      outcome: "Blog live with new design and three published posts.",
      start: rel(-14), deadline: rel(45), shared: false,
      milestones: [{ id: "m17", title: "Three drafts written", date: rel(20), done: false }],
      collaborators: [], emailIds: [], fileIds: [], notes: "", activity: [],
      summary: "One draft in review, two ideas outlined. No next action defined yet.",
    },
    {
      id: "p7", name: "Annual Budget & Tax Review", category: "Financial", status: "on-hold", priority: 2, color: "#65a30d",
      description: "Year-end review using the financial dashboard; gather tax documents.",
      outcome: "Tax documents organized and filed with the accountant.",
      start: rel(-10), deadline: rel(75), shared: false,
      milestones: [{ id: "m18", title: "Collect year-end statements", date: rel(35), done: false }],
      collaborators: [], emailIds: [], fileIds: ["f7"], notes: "Use existing financial dashboard — do not duplicate.", activity: [],
      summary: "On hold until year-end statements arrive.",
    },
    {
      id: "p8", name: "Literature Review: AI in Primary Care", category: "Research", status: "active", priority: 2, color: "#4f46e5",
      description: "Scoping review of AI decision-support tools evaluated in primary-care settings.",
      outcome: "Scoping review protocol registered and screening complete.",
      start: rel(-60), deadline: rel(90), shared: true,
      milestones: [
        { id: "m19", title: "Protocol registered", date: rel(-30), done: true },
        { id: "m20", title: "Title/abstract screening", date: rel(15), done: false },
      ],
      collaborators: ["c2", "c5"], zoteroCollection: "AI Primary Care Review", emailIds: [], fileIds: ["f8"],
      notes: "412 records after de-duplication.", activity: [{ at: relAt(-3, 15, 0), who: "Lucía Ferrer", text: "Screened 120 abstracts" }],
      summary: "Screening 45% complete (186/412). Conflicts to resolve with Lucía this week.",
    },
    {
      id: "p9", name: "Conference Poster 2026", category: "Academic", status: "completed", priority: 3, color: "#64748b",
      description: "Poster on preliminary telehealth adherence findings.", outcome: "Poster presented.",
      start: rel(-200), deadline: rel(-60), shared: false,
      milestones: [{ id: "m21", title: "Poster presented", date: rel(-60), done: true }],
      collaborators: ["c1"], emailIds: [], fileIds: [], notes: "", activity: [], summary: "Completed.",
    },
  ];
}

export function seedTasks(): Task[] {
  const t = (o: Partial<Task> & { id: string; title: string }): Task => ({
    status: "next", createdAt: relAt(-2, 9), source: "mock", ...o,
  });
  return [
    // Work that needs to be done (next actions)
    t({ id: "t1", title: "Draft Discussion section — limitations paragraph", projectId: "p1", context: "@computer", energy: "high", minutes: 90, due: rel(8), priority: 1 }),
    t({ id: "t2", title: "Resolve Amara's comment on exclusion criteria", projectId: "p1", context: "@computer", energy: "medium", minutes: 20, priority: 1 }),
    t({ id: "t3", title: "Finish budget justification (personnel)", projectId: "p4", context: "@computer", energy: "high", minutes: 60, due: rel(6), priority: 1 }),
    t({ id: "t4", title: "Call clinic manager re: pilot start", projectId: "p3", context: "@calls", energy: "low", minutes: 10, priority: 2 }),
    t({ id: "t5", title: "Review Lucía's screening conflicts (24 records)", projectId: "p8", context: "@computer", energy: "medium", minutes: 45, priority: 2 }),
    t({ id: "t6", title: "Sign and return chart-audit attestation", context: "@office", energy: "low", minutes: 5, due: rel(0), priority: 1 }),
    t({ id: "t7", title: "Write habit-tracker API adapter", projectId: "p2", context: "@computer", energy: "high", minutes: 120, priority: 2 }),
    t({ id: "t8", title: "Pick up standing-desk cable tray", projectId: "p5", context: "@errands", energy: "low", minutes: 30, priority: 3 }),
    t({ id: "t9", title: "Reply to residency program about Thursday teaching", context: "@computer", energy: "low", minutes: 10, due: rel(1), priority: 2, kind: "email" }),
    // Important things
    t({ id: "t10", title: "Decide: accept invitation to review for journal?", important: true, decision: true, context: "@computer", minutes: 10, due: rel(3), priority: 2 }),
    t({ id: "t11", title: "Renew medical license CME attestation", important: true, context: "@computer", minutes: 30, due: rel(9), priority: 1 }),
    t({ id: "t12", title: "Book annual physical", important: true, context: "@calls", minutes: 10, priority: 2 }),
    t({ id: "t13", title: "Decide on grant budget: 0.2 vs 0.3 FTE coordinator", important: true, decision: true, projectId: "p4", minutes: 15, due: rel(4), priority: 1 }),
    // Waiting for
    t({ id: "t14", title: "Letter of support from county health dept.", status: "waiting", waitingOn: "County Health Dept.", projectId: "p4", due: rel(-2), createdAt: relAt(-10, 9) }),
    t({ id: "t15", title: "IT: tablet kiosk configuration", status: "waiting", waitingOn: "IT Service Desk", projectId: "p3", createdAt: relAt(-6, 9) }),
    t({ id: "t16", title: "Sensitivity analysis (12-month window)", status: "waiting", waitingOn: "Ben Lindqvist", projectId: "p1", createdAt: relAt(-3, 9) }),
    t({ id: "t17", title: "Desk delivery date", status: "waiting", waitingOn: "Furniture store", projectId: "p5", createdAt: relAt(-8, 9) }),
    // Someday / maybe
    t({ id: "t18", title: "Learn basic Rust for NAS tooling", status: "someday" }),
    t({ id: "t19", title: "Digitize 2019–2023 paper notebooks", status: "someday" }),
    t({ id: "t20", title: "Podcast on clinician productivity", status: "someday" }),
    // Inbox (unprocessed)
    t({ id: "t21", title: "Idea: dashboard widget for research enrollment numbers", status: "inbox", kind: "idea", createdAt: relAt(0, 7, 2) }),
    t({ id: "t22", title: "\"Remind me to order printer toner\"", status: "inbox", kind: "voice", createdAt: relAt(0, 7, 40) }),
    t({ id: "t23", title: "Article: Pragmatic trials in primary care (link)", status: "inbox", kind: "link", createdAt: relAt(-1, 21, 10) }),
    t({ id: "t24", title: "Notebook page — grant aims sketch (photo)", status: "inbox", kind: "photo", createdAt: relAt(-1, 18, 0) }),
    t({ id: "t25", title: "Email: Department retreat RSVP", status: "inbox", kind: "email", createdAt: relAt(-1, 12, 0) }),
    // Done (for weekly review)
    t({ id: "t26", title: "Send Table 1 to Ben", status: "done", projectId: "p1", completedAt: relAt(-2, 15) }),
    t({ id: "t27", title: "Electrician quote", status: "done", projectId: "p5", completedAt: relAt(-5, 12) }),
    t({ id: "t28", title: "Register scoping review protocol", status: "done", projectId: "p8", completedAt: relAt(-4, 10) }),
    // Reference
    t({ id: "t29", title: "Journal author guidelines (Fam Med)", status: "reference", projectId: "p1" }),
  ];
}

export function seedEvents(): CalendarEvent[] {
  const e = (id: string, title: string, d: number, h: number, m: number, dur: number, calendar: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => {
    const start = relAt(d, h, m);
    const end = new Date(new Date(start).getTime() + dur * 60000).toISOString();
    return { id, title, start, end, calendar, source: "mock", ...extra };
  };
  return [
    e("ev1", "Clinic — morning session", 0, 8, 0, 240, "Outlook · Clinic", { location: "Family Medicine Clinic" }),
    e("ev2", "Research team stand-up", 0, 12, 30, 30, "Outlook · University", { projectId: "p1", location: "Teams" }),
    e("ev3", "Deep work: Discussion section", 0, 14, 0, 90, "Google · Personal", { projectId: "p1" }),
    e("ev4", "Grant budget review w/ Priya", 0, 16, 0, 45, "Outlook · University", { projectId: "p4" }),
    e("ev5", "Gym", 0, 18, 30, 60, "Google · Personal"),
    e("ev6", "Resident teaching", 1, 9, 0, 60, "Outlook · Residency"),
    e("ev7", "Clinic — full day", 1, 8, 0, 480, "Outlook · Clinic"),
    e("ev8", "Screening conflicts call (Lucía)", 2, 11, 0, 45, "Google · Personal", { projectId: "p8" }),
    e("ev9", "Department meeting", 3, 12, 0, 60, "Outlook · Department"),
    e("ev10", "Electrician on site", 4, 9, 0, 180, "Google · Personal", { projectId: "p5" }),
    e("ev11", "Weekly review", 5, 16, 0, 60, "Google · Personal"),
    e("ev12", "Pilot kickoff (front desk)", 5, 7, 30, 30, "Outlook · Clinic", { projectId: "p3" }),
  ];
}

export function seedEmails(): Email[] {
  return [
    { id: "e1", account: "Outlook · Clinic", from: "Clinic Manager", subject: "Pilot start date — front desk check-in", snippet: "Can we start the tablet pilot on Monday? Both staff are available…", received: relAt(0, 7, 15), priority: "high", unread: true, projectId: "p3", source: "mock" },
    { id: "e2", account: "Outlook · University", from: "Ben Lindqvist", subject: "Table 2 + sensitivity analysis plan", snippet: "Uploaded the adjusted ORs. For the 12-month window I'd suggest…", received: relAt(0, 8, 12), priority: "high", unread: true, projectId: "p1", source: "mock" },
    { id: "e3", account: "Outlook · University", from: "Grants Office", subject: "Reminder: renewal due in 12 days", snippet: "Please upload final budget justification by…", received: relAt(-1, 15, 2), priority: "high", unread: false, projectId: "p4", source: "mock" },
    { id: "e4", account: "Outlook · Clinic", from: "IT Service Desk", subject: "Ticket #48213 — kiosk mode request", snippet: "Your request has been assigned to the endpoint team…", received: relAt(-1, 10, 40), priority: "normal", unread: false, projectId: "p3", source: "mock" },
    { id: "e5", account: "Outlook · University", from: "Dr. Amara Okafor", subject: "Re: Methods — exclusion criteria", snippet: "I think we should state the washout period explicitly…", received: relAt(-1, 16, 41), priority: "normal", unread: true, projectId: "p1", source: "mock" },
    { id: "e6", account: "Gmail", from: "Hardware Store", subject: "Your order has shipped", snippet: "Cable tray, 2× wall plates. Arriving Thursday.", received: relAt(-1, 9, 0), priority: "low", unread: true, source: "mock" },
    { id: "e7", account: "Outlook · Residency", from: "Residency Coordinator", subject: "Thursday teaching topic?", snippet: "Could you confirm the topic for Thursday's noon conference…", received: relAt(-1, 13, 30), priority: "normal", unread: true, source: "mock" },
    { id: "e8", account: "Outlook · Department", from: "Department Chair", subject: "Retreat RSVP", snippet: "Please RSVP for the spring retreat by Friday.", received: relAt(-2, 11, 0), priority: "normal", unread: false, source: "mock" },
    { id: "e9", account: "Outlook · Journal", from: "Editorial Office", subject: "Invitation to review manuscript FM-2026-0412", snippet: "We would be grateful if you could review…", received: relAt(-2, 8, 0), priority: "normal", unread: true, source: "mock" },
    { id: "e10", account: "Gmail", from: "Newsletter", subject: "This week in self-hosting", snippet: "Jellyfin 10.x released, Paperless-ngx tips…", received: relAt(-2, 6, 0), priority: "low", unread: false, source: "mock" },
  ];
}

export function seedNotes(): Note[] {
  return [
    { id: "n1", title: "Telehealth study — analysis plan", folder: "Research/Telehealth", tags: ["research", "stats"], links: ["n2"], updated: relAt(-2, 10),
      body: "# Analysis plan\n\nPrimary outcome: proportion of days covered (PDC) ≥ 0.8 at 6 months.\n\n- Logistic regression adjusted for age, sex, comorbidity index\n- Sensitivity: 12-month window\n- See [[Methods decisions]]" },
    { id: "n2", title: "Methods decisions", folder: "Research/Telehealth", tags: ["research"], links: ["n1"], updated: relAt(-1, 17),
      body: "# Methods decisions\n\n- Washout period: 90 days (Amara to confirm)\n- Excluded: patients < 18, hospice" },
    { id: "n3", title: "GTD contexts I use", folder: "Systems", tags: ["gtd"], links: [], updated: relAt(-12, 9),
      body: "# Contexts\n\n@computer · @calls · @office · @home · @errands · @clinic" },
    { id: "n4", title: "Home lab inventory", folder: "Infrastructure", tags: ["nas", "homelab"], links: [], updated: relAt(-6, 20),
      body: "# Home lab\n\n- NAS (media, backups)\n- Desktop (RTX GPU) — local AI host\n- Services: Jellyfin, readers, audiobook app" },
    { id: "n5", title: "Blog post ideas", folder: "Publishing", tags: ["blog"], links: [], updated: relAt(-3, 21),
      body: "# Ideas\n\n1. Why I self-host my life\n2. GTD for clinicians\n3. Local AI on a gaming GPU" },
    { id: "n6", title: "Weekly review checklist", folder: "Systems", tags: ["gtd", "review"], links: ["n3"], updated: relAt(-7, 16),
      body: "# Weekly review\n\n- Empty inboxes\n- Review projects for next actions\n- Waiting-for follow-ups\n- Calendar ±2 weeks" },
  ];
}

export function seedReferences(): Reference[] {
  return [
    { id: "r1", title: "Telehealth follow-up and medication adherence in chronic disease: a cohort study", authors: "Nguyen T, Patel R, Ortiz M", year: 2024, journal: "J Gen Intern Med", doi: "10.0000/demo.2024.001", collection: "Telehealth Adherence", projectId: "p1", tags: ["telehealth", "adherence"], hasPdf: true, read: true },
    { id: "r2", title: "Measuring adherence with proportion of days covered: methodological considerations", authors: "Schmidt K, Moore A", year: 2022, journal: "Pharmacoepidemiol Drug Saf", doi: "10.0000/demo.2022.014", collection: "Telehealth Adherence", projectId: "p1", tags: ["methods", "PDC"], hasPdf: true, read: true },
    { id: "r3", title: "Virtual visits in family medicine after 2020: a systematic review", authors: "Okoye C, Brandt L, Hu J", year: 2025, journal: "Ann Fam Med", pmid: "00000003", collection: "Telehealth Adherence", projectId: "p1", tags: ["telehealth", "review"], hasPdf: true, read: false },
    { id: "r4", title: "Artificial intelligence decision support in primary care: scoping protocol", authors: "Ferrer L, Lindqvist B", year: 2026, journal: "BMJ Open", doi: "10.0000/demo.2026.077", collection: "AI Primary Care Review", projectId: "p8", tags: ["AI", "protocol"], hasPdf: true, read: true },
    { id: "r5", title: "Clinician acceptance of machine-learning risk scores", authors: "Ward S, Kim D", year: 2023, journal: "JAMA Netw Open", doi: "10.0000/demo.2023.122", collection: "AI Primary Care Review", projectId: "p8", tags: ["AI", "acceptance"], hasPdf: false, read: false },
    { id: "r6", title: "Community diabetes prevention programs: five-year outcomes", authors: "Alvarez P, Chen Y", year: 2021, journal: "Diabetes Care", pmid: "00000006", collection: "Grant — Community Health", projectId: "p4", tags: ["diabetes", "prevention"], hasPdf: true, read: true },
    { id: "r7", title: "Front-desk workflow redesign reduces patient wait times", authors: "Hughes M", year: 2020, journal: "Fam Pract Manag", collection: "Clinic Operations", projectId: "p3", tags: ["workflow"], hasPdf: true, read: true },
    { id: "r8", title: "Pragmatic trials in primary care: a practical guide", authors: "Dubois A, Lee H", year: 2024, journal: "Br J Gen Pract", doi: "10.0000/demo.2024.310", collection: "Unfiled", tags: ["methods"], hasPdf: false, read: false },
  ];
}

export function seedManuscripts(): Manuscript[] {
  return [
    {
      id: "ms1", title: "Telehealth Follow-up and Medication Adherence in a Family Medicine Population: A Retrospective Cohort Study",
      projectId: "p1", journal: "Family Medicine (template)", status: "drafting", wordTarget: 3500, updated: relAt(-2, 10),
      authors: ["You", "Amara Okafor", "Ben Lindqvist", "Priya Raman", "Lucía Ferrer"],
      sections: [
        { id: "s1", heading: "Abstract", body: "Background: Telehealth follow-up expanded rapidly, yet its association with medication adherence in primary care remains uncertain. Methods: We conducted a retrospective cohort study of adults with hypertension or type 2 diabetes. Results: Among 2,814 patients, telehealth follow-up was associated with similar adherence (adjusted OR 1.04). Conclusions: Telehealth follow-up did not reduce adherence." },
        { id: "s2", heading: "Introduction", body: "Medication non-adherence contributes substantially to preventable morbidity [@nguyen2024]. The rapid expansion of virtual visits created a natural experiment in how follow-up modality affects adherence [@okoye2025]." },
        { id: "s3", heading: "Methods", body: "We identified adults aged 18 years or older with at least one prescription for an antihypertensive or glucose-lowering agent. Adherence was measured as proportion of days covered (PDC) [@schmidt2022]. Patients in hospice care were excluded." },
        { id: "s4", heading: "Results", body: "Of 2,814 eligible patients, 1,203 (42.7%) received predominantly telehealth follow-up. Mean PDC was 0.81 in the telehealth group and 0.80 in the in-person group (Table 2)." },
        { id: "s5", heading: "Discussion", body: "" },
        { id: "s6", heading: "Conclusion", body: "" },
      ],
      comments: [
        { id: "cm1", author: "Amara Okafor", sectionId: "s3", text: "State the 90-day washout period explicitly here.", resolved: false, at: relAt(-1, 16, 40) },
        { id: "cm2", author: "Ben Lindqvist", sectionId: "s4", text: "Add CI for the adjusted OR and reference Table 2.", resolved: false, at: relAt(0, 8, 15) },
        { id: "cm3", author: "Priya Raman", sectionId: "s3", text: "Data extraction dates updated.", resolved: true, at: relAt(-4, 14) },
      ],
      versions: [
        { id: "v4", at: relAt(-2, 10), label: "Results drafted", author: "You" },
        { id: "v3", at: relAt(-6, 15), label: "Methods revised after stats review", author: "You" },
        { id: "v2", at: relAt(-15, 11), label: "Introduction first draft", author: "You" },
        { id: "v1", at: relAt(-30, 9), label: "Outline from template", author: "You" },
      ],
    },
  ];
}

export function seedFiles(): FileItem[] {
  return [
    { id: "f1", name: "Scan_2026_0412.pdf", path: "/inbox", kind: "pdf", sizeKb: 812, modified: relAt(0, 7), area: "inbox", tags: [], suggestion: { name: "2026-04 Electricity bill.pdf", folder: "/financial/utilities", reason: "Detected utility-bill layout and billing period" } },
    { id: "f2", name: "IMG_8841.jpg", path: "/inbox", kind: "image", sizeKb: 2310, modified: relAt(-1, 18), area: "inbox", tags: ["notebook"], suggestion: { name: "Notebook — grant aims sketch.jpg", folder: "/projects/grant-renewal", reason: "Handwriting mentions 'Aim 2' and 'diabetes prevention'" } },
    { id: "f3", name: "Table2_adjusted_ORs.xlsx", path: "/projects/telehealth-study/analysis", kind: "xlsx", sizeKb: 48, modified: relAt(0, 8), area: "projects", tags: ["analysis"], projectId: "p1", lastOpened: relAt(0, 8, 30) },
    { id: "f4", name: "Data_dictionary_v3.docx", path: "/projects/telehealth-study/data", kind: "docx", sizeKb: 96, modified: relAt(-4, 14), area: "projects", tags: ["data"], projectId: "p1", lastOpened: relAt(-1, 9) },
    { id: "f5", name: "Checkin_process_map.pdf", path: "/work/clinic-workflow", kind: "pdf", sizeKb: 640, modified: relAt(-20, 10), area: "work", tags: ["workflow"], projectId: "p3", lastOpened: relAt(-1, 11) },
    { id: "f6", name: "Budget_justification_DRAFT.docx", path: "/projects/grant-renewal", kind: "docx", sizeKb: 72, modified: relAt(-1, 16), area: "projects", tags: ["grant"], projectId: "p4", lastOpened: relAt(-1, 16) },
    { id: "f7", name: "2025_tax_checklist.xlsx", path: "/financial/taxes", kind: "xlsx", sizeKb: 22, modified: relAt(-10, 19), area: "financial", tags: ["tax"], projectId: "p7" },
    { id: "f8", name: "Screening_export_412.csv", path: "/projects/ai-review", kind: "csv", sizeKb: 380, modified: relAt(-3, 15), area: "projects", tags: ["screening"], projectId: "p8", lastOpened: relAt(-3, 15) },
    { id: "f9", name: "Nguyen_2024_telehealth_adherence.pdf", path: "/articles", kind: "pdf", sizeKb: 1520, modified: relAt(-50, 10), area: "articles", tags: ["telehealth"], projectId: "p1" },
    { id: "f10", name: "CQ-OS-Design-Book.pdf", path: "/projects/cq-os", kind: "pdf", sizeKb: 4200, modified: relAt(0, 7), area: "projects", tags: ["design"], projectId: "p2", lastOpened: relAt(0, 7, 20) },
    { id: "f11", name: "Nguyen_2024_telehealth_adherence (1).pdf", path: "/inbox", kind: "pdf", sizeKb: 1520, modified: relAt(-2, 12), area: "inbox", tags: [], duplicateOf: "f9" },
    { id: "f12", name: "Passport_scan.pdf", path: "/personal/identity", kind: "pdf", sizeKb: 410, modified: relAt(-200, 10), area: "personal", tags: ["identity"] },
    { id: "f13", name: "2023_projects.zip", path: "/archive", kind: "zip", sizeKb: 98000, modified: relAt(-400, 10), area: "archive", tags: [] },
    { id: "f14", name: "PDC_methods_Schmidt_2022.pdf", path: "/articles", kind: "pdf", sizeKb: 990, modified: relAt(-80, 10), area: "articles", tags: ["methods"], projectId: "p1" },
    { id: "f15", name: "Fam_Med_author_guidelines.pdf", path: "/reference", kind: "pdf", sizeKb: 210, modified: relAt(-30, 10), area: "reference", tags: ["journal"] },
  ];
}

export function seedRepos(): Repo[] {
  return [
    { name: "cqOS", description: "Self-hosted personal operating system", language: "TypeScript", openIssues: 6, openPrs: 1, lastPush: relAt(0, 7), projectId: "p2" },
    { name: "habit-tracker", description: "Habit tracker web app (existing)", language: "TypeScript", openIssues: 2, openPrs: 0, lastPush: relAt(-9, 20) },
    { name: "telehealth-adherence-analysis", description: "R analysis code (private)", language: "R", openIssues: 3, openPrs: 0, lastPush: relAt(0, 8), projectId: "p1" },
    { name: "audiobook-app", description: "Personal audiobook web app (existing)", language: "Python", openIssues: 4, openPrs: 1, lastPush: relAt(-21, 22) },
    { name: "finance-dashboard", description: "Financial dashboard (existing)", language: "Python", openIssues: 1, openPrs: 0, lastPush: relAt(-14, 19) },
  ];
}

export function seedPosts(): BlogPost[] {
  return [
    { id: "b1", title: "Why I self-host my digital life", status: "review", updated: relAt(-2, 21), words: 1450, site: "Blog" },
    { id: "b2", title: "GTD for clinicians", status: "draft", updated: relAt(-5, 22), words: 620, site: "Blog" },
    { id: "b3", title: "Running local AI on a gaming GPU", status: "idea", updated: relAt(-3, 21), words: 0, site: "Blog" },
    { id: "b4", title: "About / CV refresh", status: "draft", updated: relAt(-12, 20), words: 380, site: "Website" },
    { id: "b5", title: "Notes from the 2026 conference", status: "published", updated: relAt(-58, 20), words: 1100, site: "Blog" },
  ];
}
