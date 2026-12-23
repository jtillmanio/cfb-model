---
id: TASK-099
title: Build Rankings › Power
status: Ready
depends_on: [TASK-098]
size: M
model: sonnet
autonomy: unattended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-099 — Build Rankings › Power

## Goal

Rankings shows every FBS team in the model's order with its movement, ratings, schedule strength and next game. You can narrow it to a conference, sort it, and step back to any week the model has rated.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.2. Screen: S-04 (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 4. Rankings).
- Design: `design/handoff/designs/Rankings Desktop.dc.html` and `Rankings Mobile.dc.html` (`tab="power"`, `conf`, `machineOpen`; mobile `sheet`); `Pass C2 - Rankings Team Picks Lab.dc.html` C4a/C4d (conference with no teams), C4b/C4e (no ratings yet), C4c/C4f (error); skeleton in `Loading States.dc.html`; light in `Pass D - Light Mode.dc.html` (D04).
- Reference screenshots: `design/handoff/screenshots/07-rankings-desktop.png`, `08-rankings-mobile.png`.
- Product: `docs/01-product.md` › F-17, F-19. Architecture: `docs/02-architecture.md` › End-to-end journeys (6), › Performance checks (Lighthouse).
- Decisions: D-064 (ratings in ink), D-068 (numbers through `web/lib/format.ts`), D-096 and D-097 (error state with no saved copy; no "30 seconds", so C4c's copy changes), D-154 (data table), D-157 (shell drawn by the page), D-159 (one tree per row, the `wide:` break), D-163 (week in the URL), D-191 (tabs as URLs, 44px controls).
- **Pattern to copy:** `web/app/picks/` (page, loading, error, client filters) with `web/lib/picks.ts`; `web/components/data-table.tsx`, `filter-chips.tsx`, `sparkline.tsx`, `edge-pill.tsx`, `tier-badge.tsx`, `team-chip.tsx`; `web/components/shell/week-picker.tsx`, which was laid out after this board's time machine.
- **Doc fix in this PR:** journey 6 says the "SEC" chip "leaves 5 rows". The fixture seeds all 16 SEC teams, so reword it to "leaves only SEC teams".
- The board's Trend caption: own scale per row, at least 3 points tall.
- Season Outlook (M9) and History (M13) aren't built. Unless the owner says otherwise, both tabs are drawn disabled with the board's "LATER" tag.
- The board's "FBS only" chip can be switched off, but the API returns no FCS rows (TASK-098: they have no rating of their own). Unless the owner says otherwise it is drawn on and can't be switched off.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `/rankings` lists the response's teams in rank order with Rk, Δ, Team, Conf, Record, Rating, Trend, Off · rk, Def · rk, SOS and Next game, each formatted by `format.ts`. The first row is Ohio State, ▲1, 5-0, +27.4, with Purdue and a tier B edge pill as its next game. Ratings are in ink, and a team with no game reads "Bye week".
- [ ] AC-2: The "SEC" chip leaves exactly the teams whose conference is SEC. Choosing Rating, Off, Def or SOS in the header sorts by it, and the footer names the count and the sort. A conference with no teams shows C4a, whose "Show all conferences" restores the list.
- [ ] AC-3: Stepping "Ratings as of" back one week loads week 5 at a URL carrying the week, and shows the past-week banner, that week's ratings and "Back to latest", which returns to `/rankings`. The picker offers only the weeks in the response, says "No hindsight", and is a popover from 768 px and a sheet on a phone.
- [ ] AC-4: A week with no ratings shows C4b's "No 2026 ratings yet" state. `loading.tsx` draws the skeleton at the loaded size, and a failed call draws the error state inside the shell with no saved copy.
- [ ] AC-5: At 390, 768 and 1440 px there's no horizontal scroll and every tap target in `main` is at least 44 px; sort headers are buttons with `aria-sort`; `web/components/tokens-only.test.ts` passes.
- [ ] AC-6: `web/e2e/rankings.spec.ts` runs journey 6 (SEC chip, then one week back shows the banner) at 390 and 1440. `scripts/perf/routes.mjs` has a `rankings` route and `budget.json` its budget from this PR's fixture run.

## Out of scope

- Season Outlook, History, Units and Résumé views (M9, M13, M18, M20).
- SP+ and FPI comparison columns; the compact density toggle (not drawn).
- Stepping weeks on other screens (Picks is TASK-093).
- Ratings for past seasons in production (TASK-100).

## Files likely touched

- `web/app/rankings/page.tsx`, `loading.tsx`, `error.tsx`, `rankings-table.tsx`, `time-machine.tsx` and component tests — new
- `web/lib/rankings.ts`, `rankings.test.ts` — new: filters, sorts, row text, week URLs
- `web/lib/api.ts` — `getRankings`
- `web/e2e/rankings.spec.ts` — new
- `scripts/perf/routes.mjs`, `scripts/perf/budget.json`, `docs/02-architecture.md` › Performance checks and › End-to-end journeys

## Verification

- Automated: `pnpm --dir web exec vitest run lib/rankings.test.ts app/rankings lib/perf.test.ts`; `pnpm --dir web exec playwright test e2e/rankings.spec.ts`.
- Manual (ui-verifier, 390, 768 and 1440, against shots 07 and 08): open `/rankings`, tap SEC, clear it, step back a week → expected: only SEC teams, then the banner with Texas 1st and Ohio State 2nd.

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
