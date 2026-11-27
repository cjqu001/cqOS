# Contributing

Thanks for helping with CQ OS. It’s a personal system, so changes should respect its principles (see [CLAUDE.md](CLAUDE.md)).

## Ground rules
- **Integrate before rebuilding.** Don’t reimplement or modify existing independent apps.
- **No mandatory paid services or cloud AI at runtime.**
- **Label mock data** with the `Mock` badge/banner.
- **Add commands, not one-off handlers** — user actions go through `frontend/src/core/commands.ts` so voice and keyboard get them too.
- Keep the dashboard priority order: Habits → Work → Important.

## Setup
```powershell
.\scripts\setup.ps1      # or ./scripts/setup.sh
.\scripts\start.ps1      # or ./scripts/start.sh
```

## Before opening a PR
```powershell
cd frontend
npx tsc --noEmit -p .
npx eslint src
npx vitest run
cd ..
python -m pytest backend/tests -q
```
If you changed UI or architecture: update data in `frontend/src/data/*`, run `npm run docs` (needs Chrome) and commit the regenerated screenshots, SVGs and PDF. Update [CHECKLIST.md](CHECKLIST.md), [PROGRESS.md](PROGRESS.md) and [CHANGELOG.md](CHANGELOG.md).

## Style
TypeScript strict; small, pure, exported functions for logic so they can be unit-tested; CSS via tokens in `styles/global.css`; accessible markup (labels, roles, keyboard).

## Commits & PRs
Small, focused commits with imperative subjects (“Add Gmail adapter”). PRs run CI; the public demo redeploys automatically from `main` once checks pass.

## Collaborators on research projects
You don’t need this repository to collaborate on a project — Phase 4 adds a separate project portal. Until then, share the [live demo](https://cjqu001.github.io/cqOS/) to discuss ideas.
