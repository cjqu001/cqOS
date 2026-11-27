# Accessibility

## Implemented (Phase 1)
- **Voice navigation** for every route and every registered app, plus capture/search/engage actions.
- **Minimal clicking:** `Ctrl K` palette runs any command by typing; `g`-key shortcuts; quick capture `Alt N`; voice `Alt M`.
- **Semantic structure:** `header`/`nav`/`main`/`aside`/`section` landmarks, headings per panel, lists for lists, tables for tabular data, `role="dialog"` with `aria-modal` for dialogs, `role="tablist"/"tab"` with `aria-selected`.
- **Screen readers:** icon-only buttons have `aria-label`s; toggle buttons expose `aria-pressed`; progress bars use `role="progressbar"`; toasts, voice HUD and command results are `aria-live`; decorative icons are `aria-hidden`; diagrams have `role="img"` + `aria-label`, map nodes are focusable buttons with descriptions.
- **Keyboard:** skip-to-content link; every control reachable by Tab; visible focus rings; launcher tiles open with Enter, edit with `E`, reorder with `Alt ←/→`; palette navigable with arrows; `Esc` closes dialogs and cancels listening.
- **Predictable navigation:** fixed sidebar order, consistent page headers, same command names in voice/palette/sidebar.
- **Clear labels:** mock data, deadlines vs suggested priorities, and on-device vs vendor speech are all labelled in words, not colour alone.
- **Motion:** minimal animation; `prefers-reduced-motion` disables the mic pulse.
- **Density setting** (Compact/Comfortable) already exists in Settings.

## Deliberately deferred (per your request)
Oversized typography and high-contrast themes are not part of the initial visual design because your current monitors meet your needs. The design tokens (`--font`, sizes, colour variables, density switch) make them straightforward to add.

## Planned
| Feature | Phase |
|---|---|
| Adjustable typography scale | 8 |
| High-contrast light/dark themes | 8 |
| Larger interactive controls mode | 8 |
| Spoken dashboard descriptions (“read my dashboard”) | 7 |
| Adjustable speech rate (Piper) | 7 |
| Eyes-free operation & conversational control of major features | 7 |
| VoiceOver testing on iPhone/iPad | 7 |

## How to check
- Keyboard-only pass: Tab through Today, Launcher, Inbox, a project, the editor.
- Screen reader: NVDA (Windows) or VoiceOver (macOS/iOS).
- Automated: add `@axe-core/playwright` to `scripts/capture.mjs` (planned).
