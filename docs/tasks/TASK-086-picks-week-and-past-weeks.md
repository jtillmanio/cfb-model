---
id: TASK-086
title: Build Picks › Week and Past weeks
status: Review
depends_on: [TASK-085]
size: M
model: sonnet
autonomy: unattended
ui: true
plan_status: approved
planned_at_commit: 8b9a1c6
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
- *From TASK-085 (PR #196):* `GET /api/py/picks` (`PicksOut`, `python/api/src/api/picks.py`, D-190) takes `/slate`'s week params. `current.picks` come sorted (tier, then `edge_now`); each `PickOut` has `line`/`picked_at`, `current_spread_home`, `closing_spread_home`, `clv` (set once a close exists) else `clv_so_far` (the "so far" figure), `edge_at_pick`/`cover_at_pick` and `edge_now`/`cover_now` for the side picked, `result`, `units`, and `game` (status, score, `period`, `clock`). `current.record` adds `live` and `to_play`; `season_record` (with `roi_pct`, 0–100) is the season to date whichever week is asked; `past_weeks` are newest first, and a past pick's team `rank` is always null. Week 0's picks appear among the past weeks.

## Acceptance criteria

- [x] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `/picks` opens on "Week 6 · 9" with the 9 picks in the response's order (tier, then edge). Each row shows the pick, Picked at (line and time), Now (line, marked when it moved), CLV ("so far" before kickoff), Edge now beside Edge at pick, and Cover now beside Cover at pick, all formatted by `format.ts`. The Ole Miss row reads MISS +2.5, picked Sun 6:10 AM, now +3.5 (moved), CLV −1.0 so far.
- [x] AC-2: A live pick shows its score and clock and is never shown as lost. A final pick shows its score, result marker and units. The record strip shows the season's W-L-P, win % against the 52.4% break-even, units, ROI and avg CLV, plus this week's record, each equal to the response's values.
- [x] AC-3: The tier, conference, favorite/underdog and home/away filters leave exactly the picks that match (choosing tier C leaves the response's tier-C picks). On a phone the filters open in a sheet (`Picks Mobile.dc.html` `sheet`), with their count on the button.
- [x] AC-4: Past weeks lists one collapsible group per earlier week, newest first, each header with its W-L-P and units. Opening Week 5 lists its picks with line picked at, close, CLV, score and result. Asked for week 1, Past weeks shows C7d's empty state (C7h on a phone).
- [x] AC-5: A week with no picks shows the App States `nopicks` state. `loading.tsx` draws the skeleton at the loaded size (C7a, C7e), and a failed call draws the error state inside the shell with no saved copy (C7b, C7f).
- [x] AC-6: At 390, 768 and 1440 px there's no horizontal scroll and every tap target in `main` is at least 44 px. Colours, type and spacing come from tokens only (`web/components/tokens-only.test.ts` passes). `scripts/perf/routes.mjs` has a `picks` route and `budget.json` its budget from this PR's fixture run (02 › Performance checks). `web/e2e/picks.spec.ts` checks AC-1's Ole Miss row and the tier filter at 390 and 1440.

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

- Step Picks through weeks (the picker needs a weeks list on `/picks`; this task shows a static week label) (approved at plan) → docs/tasks/TASK-093-picks-week-stepper-and-past-weeks-filters.md (new, Draft) and `docs/08-tasklist.md` § M7 (row M7.9)
- Filters on Past weeks (the board draws the filter row there too, with an "N of M picks match filters" footer per week; this task filters the Week tab only) (found at spec review) → docs/tasks/TASK-093-picks-week-stepper-and-past-weeks-filters.md (new, Draft) § Context
- Candidate decision: URL tabs for Picks; `conference` on `SlateTeamOut`; filters on the Week tab only; 44px controls at every width over the board's 32px (D-176 precedent) (approved at plan; the last two added at spec review) → docs/decisions.md § D-191
- Best lines tab slots into Picks' tab bar (approved at plan) → docs/tasks/TASK-087-best-lines-and-uncalibrated-label.md § Context
- API tests for the two untested `conference` paths (a team with no `team_seasons` row returns null; `/contest` projects `conference`), both minor, from schema review → not tracked: optional; the shared `slate._team` is covered by `test_api_slate.py`, and the null path is covered web-side as "Other"
- Record strip and tabs omit what the board draws: a "Track record" link, the "This week" time label, phone quick chips beside the Filters button, and a footer / tab count that follows the filters (found at UI review) → not tracked: small design deviations the owner can accept or send back at review; the strip's figures follow TASK-085's "season to date"

## Plan

_Approved by the owner at the plan gate (2026-12-08)._

1. **API: conference.** Add `conference: str | None` to `SlateTeamOut` (`slate.py`'s game SQL and `picks.py` `_team_columns`/`_team`), regenerate `web/lib/api-types.ts`; pytest first. No new query, no schema change.
2. **`web/lib/picks.ts`** (tests first): row view models, sort, the four filters, row text via `format.ts`, record strip, past-week headers.
3. **`getPicks`** in `web/lib/api.ts`; `web/app/picks/page.tsx` (one call, wake note, error state inside the shell), `loading.tsx` at the loaded size, `error.tsx`.
4. **Components:** `week-picks.tsx` (client filter island; mobile filter sheet as a popover with a count on the button), `picks-record-strip.tsx`, `past-weeks.tsx` (`<details>` per week, week-1 empty state), the `nopicks` state, URL tabs (`?tab=past`; Best lines is TASK-087's, not drawn).
5. **Perf:** `picks` route in `scripts/perf/routes.mjs`; budget from this PR's fixture run into `budget.json` and `docs/02-architecture.md` after the first run.
6. **Week:** static shell label (no picker: `/picks` has no weeks list); a week is asked by `?season=&week=[&type=]`.

**Files:** python `slate.py`, `picks.py`, `tests/test_api_picks.py`; web `lib/api-types.ts`, `lib/api.ts`, `lib/picks.ts`, `lib/picks.test.ts`, `app/picks/{page,loading,error,week-picks,past-weeks,picks-filters,picks-record-strip}.tsx`, `week-picks.test.tsx`, `past-weeks.test.tsx`, `e2e/picks.spec.ts`; `scripts/perf/routes.mjs`, `budget.json`; `docs/02-architecture.md`.

**Tests:** one named vitest/pytest test per AC; e2e covers the Ole Miss row and the tier filter at 390 and 1440.

**Risks:** budget needs this PR's own fixture run (first push has the route without a budget).

## Review log

_Filled by /implement-task. One line per round._

Verify R1 FAIL (perf budget key) → R2 PASS, PASS again after the review fixes (137 e2e, 718 web, 1288 pytest) | Audit R1 gap (AC-2 strip figures unproven at component level) → R2 PASS | Spec R1 CHANGES (Past weeks filters untracked) → R2 APPROVE | Schema R1 APPROVE | UI R1 CHANGES (doubled team name, strip crowded at 768) → R2 CHANGES (two-digit Past weeks labels clipped at 768) → fixed in 015cf58 and covered by an e2e check that fails on the old columns; not re-reviewed by the ui-verifier (the 2-round limit was spent; the owner can re-check at 768 on Past weeks)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 2 (R1 failed on `perf.test.ts` for the missing `picks` budget key, fixed with the empty placeholder; R2 PASS, and PASS again after the review fixes)
- Review rounds: 2 (UI ended on a fix verified by e2e only)
- First-pass AC FAILs: 0 at test-runner; the UI reviewer found 2 layout defects
- Plan revisions after approval: 6 (`picks-page.tsx`, `picks-fixture.ts` and `picks-record-strip.test.tsx` added; `Segments` prop widened; fixtures given `conference: null`; `TeamChip hideName`)
