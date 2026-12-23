---
id: TASK-103
title: Finish the Teams index
status: Ready
depends_on: [TASK-098, TASK-102]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-103 — Finish the Teams index

## Goal

The Teams screen becomes a real directory: every FBS team with its record, rating and next game, a name filter and conference chips, and each row opens the team's page.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.5. Attended, unlike the stub: it spans API and UI, which the autonomy rule excludes.
- Screen: S-17 (`docs/05-ui-design-brief.md` › Screen inventory). Product: `docs/01-product.md` › F-44.
- Design: `design/handoff/designs/Teams Desktop.dc.html` and `Teams Mobile.dc.html` (`state` default / conf / search / empty); `Pass B - New Screens.dc.html` B7a–j; the FilterInput component on `Components.dc.html` ("Added in pass 2026-10-07"). Light mode isn't drawn.
- Reference screenshots: `design/handoff/screenshots/25-teams-desktop.png`, `26-teams-mobile.png`.
- Decisions: D-064, D-068, D-080 (built from the Rankings table components), D-096, D-146 (logos in the TeamChip slot), D-154, D-157, D-191 (44px controls).
- **Today:** `GET /api/py/teams` is an inline query in `python/api/src/api/main.py` returning school, abbreviation, conference and colour; `web/app/teams/team-table.tsx` draws its own `TeamDot` and sorts by conference. *From TASK-051:* `/teams` still has to return `logo_url` and use the shared `TeamChip`.
- **Pattern to copy:** TASK-098's rows (rating, rank, record, next game) and TASK-099's table and chips. Reuse them so a team's numbers can't differ between Teams and Rankings.
- `/teams` is also a Lighthouse route and both ends of the timed taps (`scripts/perf/routes.mjs`), so its document budget will need raising with a written reason.
- The board's empty state has "Last sync attempt: none"; nothing records sync attempts, so that line is left out.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `/teams` reads "Every FBS team · N · ratings entering Week 6", where N is the response's team count, sorted by rating. Each row's record, rating, rank and next game equal `/rankings`' for that team, and the first row is Ohio State.
- [ ] AC-2: Typing "ohio" leaves exactly the teams whose name contains it or whose abbreviation starts with it (Ohio State and Ohio), with the match highlighted in the name. Adding the MAC chip leaves only Ohio. Chips are single-select, and the count label follows the filters.
- [ ] AC-3: A search with no match shows "No teams match" with the query and "Clear filters", which restores every team. An empty response shows "No teams yet".
- [ ] AC-4: Choosing a row, by click, tap or Enter, opens that team's page. The Team and Rating headers sort and expose `aria-sort`.
- [ ] AC-5: An FBS team the run didn't rate is still listed, after the rated ones, with "—" for its rating. The API stays within its query budget and still answers 401 without the JWT.
- [ ] AC-6: The loading skeleton matches the loaded size. At 390, 768 and 1440 px there's no horizontal scroll and tap targets in `main` are at least 44 px. `web/e2e/teams.spec.ts` checks AC-2 and AC-4 at 390 and 1440, and the `teams` budget is reset from this PR's fixture run with its reason.

## Out of scope

- FCS teams in the index; other sports.
- Remembering the filter between visits.
- ⌘K (TASK-104) and starring teams (M11).

## Files likely touched

- `python/api/src/api/teams.py` — new, moved out of `main.py`; `main.py`; `python/api/tests/test_api_teams.py` — new
- `web/lib/api-types.ts` — regenerated
- `web/app/teams/page.tsx`, `team-table.tsx`, `loading.tsx`; a new `web/components/filter-input.tsx` and tests
- `web/lib/teams.ts`, `teams.test.ts`; `web/e2e/teams.spec.ts`
- `scripts/perf/budget.json`, `docs/02-architecture.md` › Performance checks

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_teams.py`; `pnpm --dir web exec vitest run lib/teams.test.ts app/teams`; `pnpm --dir web exec playwright test e2e/teams.spec.ts`.
- Manual (ui-verifier, against shots 25 and 26): type "ohio", choose MAC, then type "zzz" → expected: two teams, one team, the no-match state.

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
