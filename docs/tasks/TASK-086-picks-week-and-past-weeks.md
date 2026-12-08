---
id: TASK-086
title: Build Picks › Week and Past weeks
status: Ready
depends_on: [TASK-085]
size: M
model: sonnet
autonomy: unattended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-086 — Build Picks › Week and Past weeks

## Goal

The Picks screen lists this week's picks, best first, each showing the line it was picked at, where the line is now, CLV and how the edge and cover have moved. Above them is the season's record against break-even, and below the week are the earlier weeks, one collapsible group each with its results.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.2.
- Screen: S-07 (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 3. Picks).
- Design: `design/handoff/designs/Picks Desktop.dc.html` and `Picks Mobile.dc.html` (`tab` current / past, `empty`, and on mobile `sheet` for the filter sheet); board `Picks - Performance.dc.html`; `Pass C2 - Rankings Team Picks Lab.dc.html` C7a/C7e (loading), C7b/C7f (error), C7d/C7h (Past weeks empty, Week 1); no picks this week in `App States Desktop.dc.html` / `App States Mobile.dc.html` (`frame="nopicks"`); light mode in `Pass D - Light Mode.dc.html` (D07); data shape in `picks-data.js` (`current`, past weeks). The board's note: in the Week 1 frame the record strip still shows Week 6 sample values; live it reads 0-0 (05 › Screen inventory).
- Reference screenshots: `design/handoff/screenshots/11-picks-desktop.png`, `12-picks-mobile.png`.
- Product: `docs/01-product.md` › Observable outcomes › F-02 AC-2 and AC-3, F-09 AC-1, F-10 AC-1, F-32.
- Architecture: `docs/02-architecture.md` › Testing strategy (Sat 2026-10-10 2:15 PM ET is the Picks clock), › Performance checks (Lighthouse) (a new top-level screen adds its route and budget, measured on the fixture build).
- Decisions: D-068 (every number through `web/lib/format.ts`), D-061/D-063 (edge pill, tier badge), D-096 (error state without saved copies), D-097/D-072 (wake note and skeleton), D-140 (CLV sign: "CLV −1.0 · moved against us" for Ole Miss), D-156/D-157 (shell data and drawing), D-177.
- **Pattern to copy:** This Week (`web/app/(this-week)/page.tsx`, `loading.tsx`, `error.tsx`, `slate.tsx`, `slate-filters.tsx`, `record-strip.tsx`) and `web/lib/slate.ts`; shared components in `web/components/` (`edge-pill.tsx`, `tier-badge.tsx`, `team-chip.tsx`, `result-marker.tsx`, `filter-chips.tsx`, `data-table.tsx`). The nav already links `/picks` (`web/lib/shell.ts` `NAV`, and it's a phone tab).
- **Numbers come from the response** (TASK-085's `/picks`). F-02 AC-2's "62%, was 60%" and "+4.9 MISS, at pick +3.9 MISS" are sample values: the screen prints what the API computes. The design's "CLV +1.0" for Ole Miss has the sign backwards; it reads −1.0 (D-140).
- *From TASK-073 (PR #170):* the shell's sidebar nav links are 34 px tall, under 44 px; e2e measures `main` only.
- *From TASK-085 (feat/task-085-picks-endpoint):* `GET /api/py/picks` (`PicksOut`, `python/api/src/api/picks.py`, D-190) takes `/slate`'s week params. `current.picks` come sorted (tier, then `edge_now`); each `PickOut` has `line`/`picked_at`, `current_spread_home`, `closing_spread_home`, `clv` (set once a close exists) else `clv_so_far` (the "so far" figure), `edge_at_pick`/`cover_at_pick` and `edge_now`/`cover_now` for the side picked, `result`, `units`, and `game` (status, score, `period`, `clock`). `current.record` adds `live` and `to_play`; `season_record` (with `roi_pct`, 0–100) is the season to date whichever week is asked; `past_weeks` are newest first, and a past pick's team `rank` is always null. Week 0's picks appear among the past weeks.

## Acceptance criteria

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `/picks` opens on "Week 6 · 9" with the 9 picks in the response's order (tier, then edge). Each row shows the pick, Picked at (line and time), Now (line, marked when it moved), CLV ("so far" before kickoff), Edge now beside Edge at pick, and Cover now beside Cover at pick, all formatted by `format.ts`. The Ole Miss row reads MISS +2.5, picked Sun 6:10 AM, now +3.5 (moved), CLV −1.0 so far.
- [ ] AC-2: A live pick shows its score and clock and is never shown as lost. A final pick shows its score, result marker and units. The record strip shows the season's W-L-P, win % against the 52.4% break-even, units, ROI and avg CLV, plus this week's record, each equal to the response's values.
- [ ] AC-3: The tier, conference, favorite/underdog and home/away filters leave exactly the picks that match (choosing tier C leaves the response's tier-C picks). On a phone the filters open in a sheet (`Picks Mobile.dc.html` `sheet`), with their count on the button.
- [ ] AC-4: Past weeks lists one collapsible group per earlier week, newest first, each header with its W-L-P and units. Opening Week 5 lists its picks with line picked at, close, CLV, score and result. Asked for week 1, Past weeks shows C7d's empty state (C7h on a phone).
- [ ] AC-5: A week with no picks shows the App States `nopicks` state. `loading.tsx` draws the skeleton at the loaded size (C7a, C7e), and a failed call draws the error state inside the shell with no saved copy (C7b, C7f).
- [ ] AC-6: At 390, 768 and 1440 px there's no horizontal scroll and every tap target in `main` is at least 44 px. Colours, type and spacing come from tokens only (`web/components/tokens-only.test.ts` passes). `scripts/perf/routes.mjs` has a `picks` route and `budget.json` its budget from this PR's fixture run (02 › Performance checks). `web/e2e/picks.spec.ts` checks AC-1's Ole Miss row and the tier filter at 390 and 1440.

## Out of scope

- The Best lines tab and the "UNCALIBRATED" label (TASK-087).
- Contest picks and contest results on Picks (the Contest page has them, TASK-073).
- Stars and the watchlist (F-14, Phase 5).
- Performance's charts and breakdowns (TASK-089).

## Files likely touched

- `web/app/picks/page.tsx`, `loading.tsx`, `error.tsx` — new
- `web/app/picks/week-picks.tsx`, `past-weeks.tsx`, `picks-filters.tsx`, `picks-record-strip.tsx` — new (or reuse `(this-week)/record-strip.tsx` if it fits)
- `web/app/picks/week-picks.test.tsx`, `past-weeks.test.tsx` — new component states
- `web/lib/picks.ts`, `web/lib/picks.test.ts` — new: sorting, filters, row text
- `web/lib/api.ts` — `getPicks`
- `web/e2e/picks.spec.ts` — new
- `scripts/perf/routes.mjs`, `scripts/perf/budget.json`, `docs/02-architecture.md` › Performance checks (the budget table and its note)

## Verification

- Automated: `pnpm --dir web exec vitest run lib/picks.test.ts app/picks` and `pnpm --dir web exec playwright test e2e/picks.spec.ts` pass; `web/lib/perf.test.ts` passes with the new route.
- Manual (ui-verifier, at 390, 768 and 1440 against `11-picks-desktop.png` and `12-picks-mobile.png`): open `/picks` at the Sat 2:15 PM clock → expected: 9 picks, A first; Ole Miss as in AC-1; tap Past weeks → Week 5 expands with its results.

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
