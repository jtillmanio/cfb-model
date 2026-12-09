---
id: TASK-088
title: Build the /performance endpoint
status: Review
depends_on: [TASK-084]
size: M
model: opus
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: 0d1caa3
---

# TASK-088 — Build the /performance endpoint

## Goal

One API call returns everything Performance shows: the shown version's live record (KPIs with break-even and a 95% range), units by week, results by edge bucket, tier, week, conference and favorite/underdog, and, kept separate and never added in, its backtest numbers and calibration.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.4. The stub said `unattended`. This file is `attended` on `opus` because the plan has to settle two things: where the 95% range's math lives (below), and the conference and favorite/underdog rules.
- Screen served: S-08 Performance (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 6. Performance). Data shape the boards draw: `design/handoff/designs/picks-data.js`.
- Product: `docs/01-product.md` › Observable outcomes › F-09 AC-1 to AC-3, F-10 AC-2, F-37 AC-1.
- Architecture: `docs/02-architecture.md` › Components › 2, › Non-functional requirements (≤ 6 queries in one wave), › Testing strategy › Seed data (Model registry: backtest metrics; Predictions and picks: 56 graded picks in weeks 1–5, 31-24-1, +4.6u, ROI +7.6%, avg CLV +0.9, tiers A 7-3, B 12-9-1, C 12-12, cumulative units W1 +1.8 … W5 +4.6).
- Data model: `docs/03-data-model.md` › Views › `model_record` and `pick_outcomes`; › Models & outputs › `model_runs.metrics` (the backtest summary's shape, TASK-084).
- Model: `docs/04-model.md` § 9.3–9.4 (metrics, breakdowns, edge buckets). The break-even 52.4% is `break_even(-110)` = 110/210 (D-132).
- Decisions: D-071 (backtest never summed into live numbers), D-077 (pick buckets are display only), D-132 (grading; ATS shows a Wilson 95% interval), D-142, D-144, D-156 (the shown version), D-165.
- *From TASK-041 (PR #107):* every `model_record` row runs through a week. The season KPIs are the newest week's `to_date` row, tiers and pick buckets its `tier` and `bucket` rows, and units by week the `week` rows (the cumulative line is the `to_date` units). `win_pct` and `roi_pct` are 0–100. Conference and favorite/underdog breakdowns read `pick_outcomes` (D-142).
- *From TASK-040 (PR #105):* the fixture's picks don't follow `picks-data.js`'s conference and favorite/underdog splits (`byConf`, `byFav`). An AC citing them needs `python/db/seeds/fixture/generate_picks.py`'s weeks 1–4 draw fixed to them first. **This file's ACs don't cite them**: they assert that each breakdown adds up to the season.
- **The 95% range.** D-132's Wilson interval is in `engine/backtest/metrics.py`, which the API can't import (light core only, D-158). The plan moves it to `engine.core` (and has `metrics.py` use it from there) or gives a reason for another place. It's never re-implemented separately.
- **Conference and favorite/underdog.** The plan names the rules: a pick's conference is the picked team's conference that season (`team_seasons`), or the game's; a favorite is a pick laying points at the line picked at, and a pick'em goes in its own row or with the underdogs.
- **Fixture clock:** at Sat 2026-10-10 2:15 PM ET the newest `to_date` row is week 6 and reads 32-24-1 with Tulane @ Memphis won (`python/api/tests/test_api_shell.py`); through week 5 it's 31-24-1.
- **Pattern to copy:** `python/api/src/api/slate.py` and `api/wave.py`; `python/api/tests/test_api_slate.py`.
- *From TASK-084 (PR #195):* the summary is `engine.core.BacktestSummary` (`from engine.core import BacktestSummary`), parsed from `model_runs.metrics` of the version's newest `succeeded` `backtest` run (docs/03-data-model.md › Models & outputs, D-189); its calibration gate is `summary.gate("calibration")`, keyed `calibration`, never found by its display name. Win % and ROI are fractions (0–1), unlike `model_record`'s 0–100. Production has no summary until the owner publishes v1.1's (docs/owner-checklist.md), so no summary is the case production starts in. The summary's `holdout` is null for v1.1 (its own 2016–2023 validation run, no holdout, settled at TASK-084's plan gate), so the holdout row needs an empty state; on the fixture v1.0 has both.

## Acceptance criteria

- [x] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/performance` returns the shown version's 2026 KPIs equal field by field to `model_record`'s newest `to_date` row (W-L-P, picks, win %, units, ROI, avg CLV). It also returns the break-even (52.4, from `engine.core`) and the win %'s 95% Wilson range, which equals D-132's calculation on the same W-L. Asked for the season through week 5, the KPIs read 31-24-1, 56.4%, +4.6u, ROI +7.6%, avg CLV +0.9 and 56 picks.
- [x] AC-2: Units by week has one entry per week with picks, each with that week's units and the cumulative units to date. The cumulative value at week 5 is +4.6.
- [x] AC-3: Tiers and pick buckets come from the newest `to_date` row's `tier` and `bucket` rows. Through week 5 the tiers read A 7-3, B 12-9-1 and C 12-12. The week-of-season, conference and favorite/underdog breakdowns each add up to the season's W-L-P and units (a test sums them).
- [x] AC-4: A separate `backtest` object carries the shown version's published summary (TASK-084): validation (2016–2023, 54.1%, 1,184 picks, ROI +3.3%), holdout (2024–2025, 53.2%, 263 picks, ROI +1.6%), accuracy (MAE 12.9 vs closing 12.6), pick buckets, calibration bins with each gap (the 65%+ bin 59.6%, gap −5.4) and the gate statuses. It's null when the version has no summary. No live field changes when the summary's numbers change (a test).
- [x] AC-5: A version with a summary and no live picks returns empty live KPIs and series with the backtest intact (the boards' "no live picks yet"). `?scope=all` returns every season the version has picks in (on the fixture, equal to 2026). The off-season clock (Mon 2027-02-08 6:00 AM ET) returns the season just ended.
- [x] AC-6: The endpoint runs at most 6 queries in one wave on the seeded DB (a test counts them), rejects a missing or bad JWT, and `web/lib/api-types.ts` is regenerated (the drift check passes).

## Out of scope

- The Performance screen (TASK-089).
- Comparing versions and the version menu (F-36, M9).
- Live calibration bins from 2026 picks (the chart is the backtest's, F-37 AC-1).
- Fixing the fixture's picks to `picks-data.js`'s conference and favorite/underdog splits (TASK-040's note; only if the plan chooses to cite them).

## Files likely touched

- `python/api/src/api/performance.py` — new: queries, response models, `load`
- `python/api/src/api/main.py` — the route
- `python/engine/src/engine/core/` (e.g. `probability.py` or a new `stats.py`) and `python/engine/src/engine/backtest/metrics.py` — the Wilson interval in the light core, if the plan moves it
- `python/api/tests/test_api_performance.py` — new: AC-1 to AC-6
- `python/engine/tests/` — the moved interval's test, if moved
- `web/lib/api-types.ts` — regenerated
- `docs/decisions.md` — the breakdown rules and where the interval lives

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_performance.py` passes; the engine's backtest golden numbers are unchanged; `pnpm test` passes the drift check.
- Manual: `pnpm db:seed`, then call `/api/py/performance` through the test client → expected: KPIs equal to `model_record`'s newest `to_date` row; `backtest.validation.win_pct` 54.1%.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- TASK-089 groups the conference rows for display (SEC, Big Ten, Big 12, ACC, "G5 & Ind"); the tier table's backtest column comes from the pick buckets (the summary has no per-tier record); the dashed units line is cumulative graded picks × 1.1 × validation ROI → docs/tasks/TASK-089-performance-screen.md § Context (approved at plan)
- `docs/01-product.md` F-09 AC-1's "95% range 43–70%" is the normal approximation; D-132's Wilson interval on 31-24 is 43.3–68.6, "43–69%" → docs/01-product.md § Observable outcomes for MVP features › F-09 (approved at plan)
- Candidate decision: where the Wilson interval lives, the conference and favorite/underdog rules, the all-time tally → docs/decisions.md § D-193 (approved at plan)
- All-time grades a later season's picks and then drops them when an earlier season is asked (schema review MINOR) → not tracked: accepted as is; bounded by one version's picks, and the default asks the latest season
- `first_pick_at` can be after the clock under a fixture time, since the pick rows have no clock filter (spec review) → not tracked: cosmetic, and production's clock is wall time (D-174's caveat)
- The test audit's optional suggestions not taken (compare `shell.record` in the immutability test; check buckets, conferences and sides at week 5 against the views) → not tracked: the sum tests and the to-date comparisons already cover them

## Plan

Approved 2026-12-09 at `0d1caa3`.

1. **Wilson in the light core.** `engine.core.probability.wilson_interval(wins, losses)` (fractions; None when nothing is graded), exported from `engine.core`; `engine.backtest.metrics.Record.interval` calls it, so it lives once and the backtest's numbers are unchanged. Tested in `engine/tests/test_core_probability.py` (31-24 → 0.4327–0.6863, edge cases).
2. **`api/performance.py`**, one wave on `picks.py`'s pattern: `shell` (the shown version, its season, and the backtest `metrics` it already reads: the summary is parsed from that row, no extra query); `record` (season scope only: `model_record`'s `week` rows through the through-week, and the newest week's `to_date`, `tier` and `bucket` rows); `picks` (the version's current market `pick_outcomes` rows, the season's or every season's, with the picked team's `team_seasons.conference`, side, line, result, units, risked and CLV; no clock filter, so the set is the one `model_record` counts). 3 queries, 2 for `scope=all`.
3. **Parameters:** `season`, plus `season_type` and `week` together ("through week N"; a partial set is a 422), and `scope=season|all`. Default: the shell's season through its newest week with picks (the off-season: the season just ended).
4. **Response** (percentages 0–100 throughout, as `model_record`; the summary's fractions are converted): `record` (W-L-P-V, pending, picks, win %, Wilson low/high, units, ROI, avg CLV), `break_even_pct` (100 · `break_even(-110)`), `weeks[]` (each week's W-L-P, units, cumulative units and cumulative graded picks: the units chart and the by-week table), `tiers[]`, `buckets[]`, `conferences[]`, `sides[]`, `backtest` (validation and holdout with their Wilson ranges, MAE vs closing, pick buckets, calibration bins with `gap` = hit − predicted, gates; null with no summary), `first_pick_at`, and the shell.
5. **All-time** can't be summed from `model_record` rows (ROI and avg CLV aren't additive), so `scope=all` tallies the pick rows in Python by the view's rules; a test checks that tally against `model_record` (on the fixture all-time equals 2026).
6. **Rules:** conference = the picked team's conference that season (no `team_seasons` row: null), one row per conference; favorite = laying points at the line picked at (home pick line < 0, away pick line > 0), underdog the reverse, line 0 a `pick'em` row listed only when it has picks.
7. The route in `main.py`; `web/lib/api-types.ts` regenerated (`pnpm api:types`); D-193 in `docs/decisions.md`.

**Files:** new `python/api/src/api/performance.py`, `python/api/tests/test_api_performance.py`; changed `python/api/src/api/main.py`, `python/engine/src/engine/core/probability.py`, `python/engine/src/engine/core/__init__.py`, `python/engine/src/engine/backtest/metrics.py`, `python/engine/tests/test_core_probability.py`, `web/lib/api-types.ts`, `docs/decisions.md`; close-out: `docs/tasks/TASK-089-performance-screen.md` (Context note), `docs/01-product.md` (F-09 AC-1).

**Test strategy** (`python/api/tests/test_api_performance.py` unless noted):
- AC-1: the route at 2:15 PM equals `model_record`'s newest `to_date` row field by field, break-even equals `engine.core`'s, the range equals `wilson_interval` on the W-L; through week 5: 31-24-1, 56.4, +4.6, +7.6, +0.9, 56.
- AC-2: one entry per week with picks; cumulative units at week 5 +4.6.
- AC-3: tiers A 7-3, B 12-9-1, C 12-12 and buckets equal `model_record`'s rows; weeks, conferences and sides each sum to the season's W-L-P and units.
- AC-4: the backtest numbers; null with no summary; a newer backtest run with other numbers leaves every live field unchanged.
- AC-5: a production version with a summary and no picks (`load`, constructed rows); `scope=all` equals 2026; the off-season clock returns 2026.
- AC-6: a barrier counts the wave (≤ 6); 401 on a missing or bad token; the route is in the schema (the drift check is `pnpm test`); EXPLAIN shows the version filter at every picks scan.
- Wilson: `python/engine/tests/test_core_probability.py`; the engine's backtest tests unchanged.

**Risks:** a pick stamped after the fixture clock counts here as it does in `model_record` (D-174's caveat); the rows-per-conference shape depends on TASK-089 grouping it.

## Review log

_Filled by /implement-task. One line per round._

- Verify R1 PASS (pytest 1,345, e2e 149) → R2 PASS after the review fixes (pytest 1,346, e2e 149)
- Audit R1 PASS: every AC proven. Two tests strengthened: the off-season test is now compared with `model_record`, and a constructed gap week tests "one entry per week with picks"
- Spec R1 APPROVE | Schema R1 APPROVE, with 3 MINORs fixed (a NULL-line pick no longer fails the request, the test is shown failing first; the EXPLAIN test asserts `game_id`; the all-time comparison uses approx); the fourth MINOR was accepted as is
- Close-out check APPROVE (one section name corrected)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 2 (both PASS)
- Review rounds: 1 (spec), 1 (schema); audit 1
- First-pass AC FAILs: 0
- Plan revisions after approval: 0 (the plan's hand-worked Wilson value, 0.4329–0.6859, was arithmetic slack, corrected to 0.4327–0.6863 before any code; not a change of approach)
