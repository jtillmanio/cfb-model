---
id: TASK-104
title: Build the ⌘K command palette
status: Ready
depends_on: [TASK-102]
size: M
model: opus
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-104 — Build the ⌘K command palette

## Goal

From anywhere in the app, ⌘K (or the search icon on a phone) finds a team, one of this week's games or a screen, and opens it.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.6, the milestone's riskiest task. Screen: S-14. Product: `docs/01-product.md` › F-43.
- Design: `design/handoff/designs/Command Palette.dc.html` (`layout` dialog / sheet, `query`, `firstUse`); `Palette Login Settings.dc.html` 4a–4d; `Pass C3 - Alerts Settings Shell.dc.html` C14a–d (no results, first use); light in `Pass D` (D14).
- Reference screenshot: `design/handoff/screenshots/19-command-palette.png`.
- Decisions: D-088 (games, screens and "G then a letter"), D-157 (no client module may import the shell, checked by `web/components/shell/server-only-shell.test.ts`; sheets use `popover`), D-156 (the shell block rides in every response), D-125 (budgets).
- Data model: `docs/03-data-model.md` › Proposed additions: recent teams stay in browser storage, not the database.
- **Today:** the "Search teams ⌘K" box and the phone's search icon in `web/components/shell/top-bar.tsx` are drawn but do nothing.
- **The question for the plan gate:** the palette is on every page, but a page makes one API call and the browser never calls the API (hard rule 5).
  - **A (recommended):** the first time the palette opens, it asks a Next.js server action or route, which makes one signed call to a small new endpoint returning FBS teams and this week's games. Pages stay the same size, the browser still talks only to Next, and the first open waits briefly.
  - **B:** put the list in the shell block. It opens instantly, but every page carries about 130 teams and 60 games it rarely uses, against every budget.
  - If A, `CLAUDE.md`'s "one server-side API call per page" gets a sentence on calls made by a user action after load, as the Contest page's writes already are. That is the owner's call.
- The palette's code loads on every route, so every route's JS budget can move. Load it when first opened.
- "Jump to" uses `web/lib/shell.ts` (`NAV`, `SETTINGS`), the sidebar's own destinations. Lab isn't built (M9), so it 404s from here exactly as it does from the sidebar.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: On every signed-in screen at 1440, ⌘K or Ctrl+K and a click on the search box open the palette with focus in its input. At 390 the search icon opens it as a full-screen sheet. Esc clears the query, then closes, and focus returns to where it was.
- [ ] AC-2: Before typing, it lists recent teams (the last ones opened on this device, with "Clear") and Jump to with each screen's shortcut. With no recent teams there's no Recent group.
- [ ] AC-3: Given the seeded DB, typing "ohio" lists Ohio State and Ohio under Teams and Purdue @ Ohio State under Games. "osu" finds Ohio State by abbreviation. Enter or a click opens the highlighted item's page, and ↑ and ↓ move the highlight. "Gonzaga" shows "No teams, games or screens match".
- [ ] AC-4: "G then T" opens Teams, and each letter shown in the palette opens its screen. "⌘ ," opens Settings. None fires while typing in an input, or with a dialog open.
- [ ] AC-5: The browser makes no request to `/api/py/` (e2e watches the network) and no page makes a second API call while loading. If the palette's data fails to load, it says so with Retry and still jumps to screens.
- [ ] AC-6: The dialog has a name, traps focus and announces the highlighted option. Sheet targets are at least 44 px, and `tokens-only.test.ts` passes. `web/e2e/palette.spec.ts` covers AC-1 to AC-4 at 390 and 1440, and every Lighthouse route stays within budget or is raised with its reason.

## Out of scope

- Searching coaches, past seasons, NFL teams or players.
- Actions such as adding a pick or changing the theme.
- Syncing recent teams between devices.
- Building Lab or Settings (M9, TASK-107).

## Files likely touched

- `python/api/src/api/palette.py`, `main.py`, `python/api/tests/test_api_palette.py` — option A's endpoint
- `web/components/palette/` — the client palette and its opener, with tests — new
- `web/components/shell/top-bar.tsx`, `app-shell.tsx` — the triggers
- `web/lib/palette.ts`, `palette.test.ts` — matching, groups, recents, shortcuts — new
- `web/lib/api.ts`, `web/lib/api-types.ts`; `web/app/teams/[id]/page.tsx` — record a recent team
- `web/e2e/palette.spec.ts`; `scripts/perf/budget.json`; `docs/02-architecture.md`, `docs/decisions.md`

## Verification

- Automated: `pnpm --dir web exec vitest run lib/palette.test.ts components`; `pnpm --dir web exec playwright test e2e/palette.spec.ts`; the endpoint's pytest file.
- Manual (ui-verifier, against shot 19 and C14a–d): open with ⌘K, type "ohio", press Enter, reopen → expected: Ohio State's page, then Ohio State under Recent teams.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

## Plan

_Written by /plan-batch or /implement-task Phase 1. Approved by the user (plan_status: approved) before any code is written._

## Review log

_Filled by /implement-task. One line per round._

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds:
- Review rounds:
- First-pass AC FAILs:
- Plan revisions after approval:
