# Design system

One visual language across the **app, demo, PDF design book, diagrams, screenshots and GitHub docs**. Tokens live in [`frontend/src/styles/global.css`](frontend/src/styles/global.css); diagrams are React SVG components in [`components/diagrams.tsx`](frontend/src/components/diagrams.tsx) that use the same tokens and are exported to standalone SVGs by `npm run docs`.

## Character
A professional personal command center: information-dense, calm, restrained colour, clear hierarchy, minimal whitespace, no oversized cards, almost no animation. Desktop-first for large monitors; responsive down to phones.

## Tokens
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#f4f5f7` | `#0e1116` | App background |
| `--surface` | `#ffffff` | `#161a21` | Panels |
| `--border` | `#e2e5e9` | `#262d38` | Hairlines |
| `--text` / `--text-2` / `--text-3` | `#16191d` / `#4a525c` / `#7a838e` | `#e7eaee` / `#aab2bd` / `#7c8692` | Text hierarchy |
| `--accent` | `#0f766e` (teal) | `#2dd4bf` | Primary actions, focus, selection, priority tags |
| `--red` | `#dc2626` | `#f87171` | Overdue, “now”, blocked |
| `--amber` | `#b45309` | `#fbbf24` | Mock data, warnings, in progress |
| `--green` | `#15803d` | `#4ade80` | Done, live, on-device |
| `--blue` / `--violet` | `#2563eb` / `#7c3aed` | | Shared, decisions, calendars |

### Ecosystem legend (everywhere)
| Token | Colour | Meaning |
|---|---|---|
| `--lc-existing` | blue `#2563eb` | Existing application |
| `--lc-phase1` | teal `#0f766e` | Phase 1 — built |
| `--lc-future` | purple `#9333ea`, **dashed outline** | Future development |
| `--lc-external` | orange `#c2410c` | External service |
| `--lc-infrastructure` | slate `#64748b` | Shared infrastructure |

### Typography
System UI stack (Segoe UI Variable on Windows, SF Pro on Apple). Base 13 px (14 px in Comfortable density); h1 20 px, panel titles 13 px/640. Tabular numerals for times and counts. Manuscript text uses a serif (Georgia) to feel like a paper.

### Spacing & shape
Gap 12 px; panel padding 12 px; radius 8 px (6 px small); 1 px borders; shadows only on popovers.

## Components
`Panel` (title, icon or priority number, actions, footer) · `PageHead` · `Tabs` · `Seg` (segmented control) · `Badge` (status colours) · `SourceBadge` (Live/Mock) · `MockBanner` · `LifecycleBadge/Legend` · `DueBadge` (hard deadlines only, with flag icon) · `Bar` and `Ring` progress · `Avatars` · `TaskRow` · `HabitWidget` · launcher `tile` · `kanban` · `timeline` · command palette · voice HUD · toasts.

### Diagram language
Rounded rectangles; colour = lifecycle/tone; dashed = future/planned; filled tint = start/end or emphasis; arrows with filled heads; group containers with uppercase labels; numbered circles for workflow steps.

## Icons
[lucide](https://lucide.dev) (ISC). A curated set is bundled (`components/Icon.tsx`); users can also choose an emoji or an image URL for launcher tiles.

## Dark mode
System/Light/Dark in Settings; all tokens have dark values.
