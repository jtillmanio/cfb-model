---
id: TASK-088
title: Build the /performance endpoint
status: Ready
depends_on: [TASK-084]
size: M
model: opus
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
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
- *From TASK-084 (feat/task-084-publish-backtest-summary):* the summary is `engine.core.BacktestSummary` (`from engine.core import BacktestSummary`), parsed from `model_runs.metrics` of the version's newest `succeeded` `backtest` run (docs/03-data-model.md › Models & outputs, D-189); its calibration gate is `summary.gate("calibration")`, keyed `calibration`, never found by its display name. Win % and ROI are fractions (0–1), unlike `model_record`'s 0–100. Production has no summary until the owner publishes v1.1's (docs/owner-checklist.md), so no summary is the case production starts in. The summary's `holdout` is null for v1.1 (its own 2016–2023 validation run, no holdout, settled at TASK-084's plan gate), so the holdout row needs an empty state; on the fixture v1.0 has both.

## Acceptance criteria

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/performance` returns the shown version's 2026 KPIs equal field by field to `model_record`'s newest `to_date` row (W-L-P, picks, win %, units, ROI, avg CLV). It also returns the break-even (52.4, from `engine.core`) and the win %'s 95% Wilson range, which equals D-132's calculation on the same W-L. Asked for the season through week 5, the KPIs read 31-24-1, 56.4%, +4.6u, ROI +7.6%, avg CLV +0.9 and 56 picks.
- [ ] AC-2: Units by week has one entry per week with picks, each with that week's units and the cumulative units to date. The cumulative value at week 5 is +4.6.
- [ ] AC-3: Tiers and pick buckets come from the newest `to_date` row's `tier` and `bucket` rows. Through week 5 the tiers read A 7-3, B 12-9-1 and C 12-12. The week-of-season, conference and favorite/underdog breakdowns each add up to the season's W-L-P and units (a test sums them).
- [ ] AC-4: A separate `backtest` object carries the shown version's published summary (TASK-084): validation (2016–2023, 54.1%, 1,184 picks, ROI +3.3%), holdout (2024–2025, 53.2%, 263 picks, ROI +1.6%), accuracy (MAE 12.9 vs closing 12.6), pick buckets, calibration bins with each gap (the 65%+ bin 59.6%, gap −5.4) and the gate statuses. It's null when the version has no summary. No live field changes when the summary's numbers change (a test).
- [ ] AC-5: A version with a summary and no live picks returns empty live KPIs and series with the backtest intact (the boards' "no live picks yet"). `?scope=all` returns every season the version has picks in (on the fixture, equal to 2026). The off-season clock (Mon 2027-02-08 6:00 AM ET) returns the season just ended.
- [ ] AC-6: The endpoint runs at most 6 queries in one wave on the seeded DB (a test counts them), rejects a missing or bad JWT, and `web/lib/api-types.ts` is regenerated (the drift check passes).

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
