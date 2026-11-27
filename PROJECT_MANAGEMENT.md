# Project management module

Goal: see every project — personal, professional, academic, research, software, financial, household, publishing — in one place, with GTD discipline (every active project has a **desired outcome** and an **identifiable next action**). Designed to be split out later as an independent web app connected to CQ OS.

| All projects | Kanban | Timeline |
|---|---|---|
| ![](docs/screenshots/07-projects.png) | ![](docs/screenshots/08-projects-kanban.png) | ![](docs/screenshots/09-projects-timeline.png) |

## Views (Phase 1, working)
- **List** — category, status, next action, progress, deadline, team, attention flags
- **Kanban** — drag between Active / On hold / Someday / Completed
- **Timeline** — −60 → +120 days with milestones and today line
- **Calendar** — milestones and deadlines by month
- **Needs attention** — no next action, overdue milestones, overdue waiting-for
- **Completed** — via “Show completed”
- **Project dashboard** — outcome, progress, next action, milestones, linked manuscript / Zotero collection / repo / files / emails / waiting-for, AI summary (mock), activity, tasks, research & writing, files, emails, collaboration, notes

![Project dashboard](docs/screenshots/10-project-research.png)

## Data model
```ts
interface Project {
  id; name; description; outcome; category;
  status: "active" | "on-hold" | "someday" | "completed";
  priority: 1 | 2 | 3; start; deadline?; color;
  milestones: { id; title; date; done }[];
  collaborators: string[];             // Collaborator ids
  repo?; zoteroCollection?; manuscriptId?;
  emailIds: string[]; fileIds: string[];   // references, not copies
  notes; activity: { at; who; text }[]; summary; shared: boolean;
}
interface Task { …; projectId?; status: "inbox"|"next"|"waiting"|"scheduled"|"someday"|"reference"|"done"|"trash"; due? /* hard deadline */; priority? /* suggestion */ }
interface Collaborator { id; name; role; access: Record<projectId, "owner"|"editor"|"commenter"|"viewer"> }
```
Progress = average of milestone completion and task completion. Subtasks: planned as `parentId` on Task (Phase 2).

## Universal project relationships
A research project links its research question, collaborators, timeline, literature review, Zotero collection, articles, dataset, analysis repo, manuscript, figures, tasks, emails, meeting notes and submission deadline — all as references to their sources of truth.

![Research workflow](docs/workflows/wf-research.svg)

## Roadmap for this module
Phase 2: subtasks, recurring project reviews, real email/calendar links · Phase 4: collaborator accounts, assignments, discussions, activity feed, shared documents · Later: standalone deployment with its own URL that CQ OS embeds (integration level 6).
