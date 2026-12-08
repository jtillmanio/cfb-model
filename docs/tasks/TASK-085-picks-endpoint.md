---
id: TASK-085
title: Build the /picks endpoint, best lines and the shell's calibration flag
status: Review
depends_on: [TASK-084]
size: M
model: opus
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: 1161b68
---

# TASK-085 — Build the /picks endpoint, best lines and the shell's calibration flag

## Goal

One API call returns everything Picks shows: this week's picks with Picked at, Now, CLV and how edge and cover have moved, the past weeks with their results, and the best line for each upcoming game (market or contest). Every screen's response also says whether the shown version's cover probabilities are calibrated, so the app can turn the "UNCALIBRATED" label on or off everywhere from one place.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.1. The stub said `unattended`; this file is `attended` on `opus` because it also changes `/slate` (best lines) and the shell block every screen carries, and it has choices the plan gate must settle (which contest, a tie between sources, `/slate`'s query budget).
- Screens served: S-07 Picks (Week, Best lines, Past weeks) and S-01 This Week's Best lines view (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 3. Picks). Data shape the boards draw: `design/handoff/designs/picks-data.js` (`current`, past weeks, `best`).
- Product: `docs/01-product.md` › Observable outcomes › F-02 AC-2 and AC-3, F-07 AC-1 to AC-3, F-09 AC-1, F-10 AC-1, F-37 AC-2.
- Architecture: `docs/02-architecture.md` › Components › 2 (one endpoint per screen, the `shell` block in the same wave, D-156), › Non-functional requirements (≤ 6 queries in one wave; more needs a written reason), › Testing strategy (Integration: API; Seed data; Test-only sign-in and clock: Thu 2026-10-08 10:00 PM ET for Best lines, Sat 2026-10-10 2:15 PM ET for Picks).
- Data model: `docs/03-data-model.md` › Views: `current_picks`, `pick_outcomes` (`result`, `units`, `clv` against the close, `clv_so_far` against the current line, `is_current`), `model_record`, `game_market`, `current_contest_lines` (the contest line beside the market and the model line).
- Model: `docs/04-model.md` § 4 (edge, cover probability, tiers; contest mode). Edge and cover against any line come from `engine.core` exactly as `/slate` computes them (`python/api/src/api/slate.py`: `_rules`, `_distribution`, `blended_margin`, `displayed_prob`), so a game's cover % at its market line is the same number on This Week, Picks and Best lines.
- Decisions: D-055 (thresholds from the spec), D-132/D-140 (CLV sign: Ole Miss picked at +2.5, now +3.5, reads CLV −1.0), D-142, D-143, D-156 (the shell block and the shown version), D-158 (how `/slate` serves This Week), D-171, D-174/D-175 (which contest the Contest page reads: `?contest=`, else your first live contest), D-186 (a contest row's tier).
- **Pattern to copy:** `python/api/src/api/slate.py` (`queries`, `slate_from`, `load`) with `api/wave.py`'s `run_wave`; the route in `api/main.py`; tests in `python/api/tests/test_api_slate.py`.
- **Calibration flag: one source.** F-37 AC-2 wants the label to "disappear everywhere at once". The shell block (`api/shell.py`, `ShellOut`) is in every screen's response, so the flag goes there: `calibrated` is true only when the shown version's newest published backtest summary (TASK-084) has a calibration gate of `pass`. It's false when the gate is `fail` or `n/a`, or when there's no summary, which is production today. It also carries the bin the banner quotes ("62.5% predicted, 58.9% hit" on the board, the fixture's 0.625 bin). The plan names the rule for picking that bin.
- **Best lines.** One row per upcoming CFB game with at least one line. Each row carries the market line and the contest line, when there is one, each with its cover % and edge for the side the model likes at that line, plus which is better, so the UI's source chips ("Splash + Market", "Splash only") can re-rank without a second call. The contest is the one the Contest page would show (D-175). F-07's "Splash only drops Iowa, Kentucky, Northwestern and Utah" is journey 5 (02 › End-to-end journeys).
- **`/slate` carries best lines too.** This Week's Best lines view is in its one call. `/slate` runs 6 queries today (its route's docstring), the whole budget, so adding the contest lines needs a combined query or a written reason in 02 › Non-functional requirements.
- *From TASK-084 (PR #195):* the summary is `engine.core.BacktestSummary` (`from engine.core import BacktestSummary`), parsed from `model_runs.metrics` of the version's newest `succeeded` `backtest` run (docs/03-data-model.md › Models & outputs, D-189); its calibration gate is `summary.gate("calibration")`, keyed `calibration`, never found by its display name. Win % and ROI are fractions (0–1), unlike `model_record`'s 0–100. Production has no summary until the owner publishes v1.1's (docs/owner-checklist.md), so no summary is the case production starts in. On the fixture the failing bins are 62.5–65% (62.5% predicted, 58.9% hit) and 65%+; on v1's real validation run the only bin of 100+ games that fails is 55–57.5% (142 games, 55.8% predicted, 46.5% hit), and nearly every game shows 50–55% (display k 0.1, D-143), so the rule for the bin the banner quotes must work on both.

## Acceptance criteria

- [x] AC-1: Given the seeded test DB and the clock at Sat 2026-10-10 2:15 PM ET, `GET /api/py/picks` returns 2026 regular week 6 with the week's 9 market picks sorted by tier (A, B, C), then by edge (largest first), plus the shell block. Each pick has the line and time it was picked at, the current line, CLV (`clv_so_far` marked "so far" before kickoff, `clv` once final), edge and cover now and at the pick, and its status (upcoming, live with score, or final with result and units). Ole Miss @ LSU is picked at +2.5 (Sun 6:10 AM) and is now +3.5 with CLV −1.0 so far. Its edge and cover now equal what `/slate` gives for that game.
- [x] AC-2: The response's season record equals the shell's (`model_record`'s newest `to_date` row: 32-24-1 at this clock, with Tulane @ Memphis won). This week's record (W-L-P, live, to play, units) equals what `/slate` returns for week 6.
- [x] AC-3: Past weeks lists every earlier week of the season with market picks, newest first, each with its W-L-P, units and picks (line picked at, close, CLV, score, result). Weeks 1–5 add up to 31-24-1 and +4.6u. Asked for week 1, the list is empty. A week with no picks returns an empty pick list and still lists the earlier weeks.
- [x] AC-4: At Thu 2026-10-08 10:00 PM ET, best lines (on `/picks` and on `/slate` for week 6, the same rows) are ranked by the better line's cover %. Each row has the bet (side and line), its source (`market`, or the contest with its name), cover %, edge, tier (only when it clears the version's rules), and the other source's line and cover. Texas vs Oklahoma is #1 at OU +7 from the Splash work league, with the market's current line at that clock (OU +6, the Thu 9:02 PM pull) alongside, and the contest line's cover % above the market's. Ole Miss @ LSU carries both its market line and its contest line (LSU −3). The rules' minimum edge is in the response. Games with no line (Furman @ Clemson) and NFL games are absent.
- [x] AC-5: Every screen response's shell carries `calibrated`. On the seeded fixture it's false (the v1.0 summary's calibration gate is `fail`) and names the quoted bin. With the gate set to `pass` in a test it's true. With no published summary it's false. A test checks `/slate`, `/picks` and the contest page.
- [x] AC-6: `/picks` runs at most 6 queries in one wave. `/slate` stays within 6, or the reason it needs more is written in `docs/02-architecture.md` › Non-functional requirements. Both reject a missing or bad JWT, and `web/lib/api-types.ts` is regenerated (TASK-052's drift check passes).

## Out of scope

- The Picks screen (TASK-086) and the Best lines board and label in the UI (TASK-087).
- `/performance` (TASK-088), and conference or favorite/underdog breakdowns.
- Totals and moneylines (F-11): spread only.
- Multi-book "best available line" across sportsbooks (stays Later, 06 › Claude Design extras): the market line is `game_market`'s current line.
- A default-contest setting (M8.7): the contest is the Contest page's (D-175).

## Files likely touched

- `python/api/src/api/picks.py` — new: queries, response models, `load`
- `python/api/src/api/best_lines.py` — new: rows from games, market, contest lines and the model, shared by `/picks` and `/slate`
- `python/api/src/api/slate.py` — best lines in the wave and the response
- `python/api/src/api/shell.py` — `calibrated` and the quoted bin from the shown version's backtest summary
- `python/api/src/api/main.py` — the `/picks` route
- `python/api/tests/test_api_picks.py` — new: AC-1 to AC-4, AC-6
- `python/api/tests/test_api_shell.py`, `test_api_slate.py`, `test_api_contest.py` — AC-5, and `/slate`'s best lines and budget
- `web/lib/api-types.ts` — regenerated
- `docs/02-architecture.md` — only if `/slate` needs a seventh query
- `docs/decisions.md` — the calibration flag's rule and the best-lines shape

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_picks.py api/tests/test_api_shell.py api/tests/test_api_slate.py api/tests/test_api_contest.py` passes; `pnpm test` passes the drift check.
- Manual: `pnpm db:seed`, then call `/api/py/picks` through the test client at both fixture clocks → expected: 9 picks with Ole Miss as in AC-1; best lines with OU +7 (Splash) first.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- Candidate decision: the calibration flag and its quoted bin, the best-lines shape and tie rule, best-line tiers from the rules at that line (unlike D-186's contest tier); amends D-156's shell fields → docs/decisions.md § D-190 (approved at plan)
- 02 › Components › 2's shell field list gains `calibrated` and `calibration_bin` → docs/02-architecture.md § Components (approved at plan)
- 04 § 9.4's note that the fixture's failing bins must hold under 100 picks is stale since TASK-084 (520 and 310 picks, gate `fail`) → docs/04-model.md § 9.4 (approved at plan)
- `/picks`' response shape (`PicksOut`) for the Picks screen: sort, CLV fields, records, past weeks, null past-pick ranks, week 0 → docs/tasks/TASK-086-picks-week-and-past-weeks.md § Context
- The label's source (`shell.calibrated`, `shell.calibration_bin`) and `best_lines`' shape for the Best lines board; the fixture's Thursday market line is OU +6, not the design's +6.5 → docs/tasks/TASK-087-best-lines-and-uncalibrated-label.md § Context
- Schema review: the best lines' default contest (your first live one, D-175) isn't filtered by season or sport, so a last-season contest first would show no contest lines → docs/decisions.md § D-190 (Revisit if, with M8.7's default-contest setting)
- `model_record` reads no clock, so under a fixture time a pick stamped after it counts in a week's record (D-174's caveat) → docs/decisions.md § D-190 (Revisit if)
- `web/e2e/contest.spec.ts:405` flaked once in the full e2e run (passed 4 of 4 serially); this branch changes no Contest web code → not tracked: already tracked in docs/tasks/TASK-087-best-lines-and-uncalibrated-label.md § Context (from TASK-084)

## Plan

Approved by the owner 2026-12-08.

**Steps**
1. **The quoted bin's rule, with the gate's own numbers.** Move the calibration gate's constants (≥ 100 games per bin, ±3 pts) into `engine.core.backtest_summary`; `engine.backtest.metrics` imports them. Add `BacktestSummary.quoted_bin()`: of the bins that fail the gate, the one with the most games (fixture 62.5–65%, 520 games, 62.5% predicted, 58.9% hit; v1's real run 55–57.5%).
2. **Shell.** `SHELL_SQL` gains a CTE with the shown version's newest succeeded `backtest` run's `metrics`, finished by the API's clock. `ShellOut` gains `calibrated` (true only when the calibration gate is `pass`) and `calibration_bin` (the quoted bin, else null); metrics that don't parse count as not calibrated. Still one statement; every screen gets both fields.
3. **`best_lines.py`.** From each still-to-kick-off game's row (market current line, contest line, prediction, run rules): per line, side, edge, displayed cover % and tier through `engine.core` (`pick()` gives a tier only when the line clears the rules; FBS-only, D-047). `best` is the higher cover %, a tie to the contest line. Rows are ranked by the best line's cover %, then edge, kickoff, game. Carries `min_edge_pts` and the contest's id and name.
4. **`/slate`.** The contest line joins `GAMES_SQL` laterally: the caller's first live contest (D-175), its newest line for the game by the clock before the cutoff. `/slate` stays at 6 queries. The route takes the token's subject.
5. **`picks.py` and `GET /api/py/picks`** (same week params as `/slate`), six queries: shell, `/slate`'s games, lines and rules (reused, so its numbers are `/slate`'s), the season's current market picks up to the asked week, and `model_record`'s `week` and `to_date` rows for the season.
6. **Response.** `current`: the week's picks sorted by tier, then edge now; each with line and time picked at, current line, close, CLV with its basis (`so_far` until the close exists), edge and cover at the pick and now (for the pick's side), status, score, result and units; the week's W-L-P, units and avg CLV from `model_record`, plus live and to-play counts. `past_weeks`: earlier weeks of the season, newest first. `season`: the newest `to_date` row, the shell's rule, with ROI (season to date whichever week is asked). `best_lines` as step 3.
7. Regenerate `web/lib/api-types.ts`; add the new fields to the web fixtures that build shell and slate objects.

**Files**
- `python/api/src/api/picks.py`, `best_lines.py` (new); `slate.py`, `shell.py`, `main.py`
- `python/engine/src/engine/core/backtest_summary.py`, `python/engine/src/engine/backtest/metrics.py` and the summary's test (not in Files likely touched: the quoted bin's rule)
- `python/api/tests/test_api_picks.py` (new), `test_api_shell.py`, `test_api_slate.py`, `test_api_contest.py`
- `web/lib/api-types.ts`; `web/lib/contest-fixture.ts`, `web/components/shell/app-shell.test.tsx`, `web/lib/shell.test.ts`, `web/app/contest/paste-flow.test.tsx`, `web/app/(this-week)/slate.test.tsx` (not listed: typed fixtures need the new required fields)
- `docs/decisions.md`

**Test strategy**
- AC-1–AC-4: `test_api_picks.py` route tests at the two fixture clocks (Ole Miss +2.5 → +3.5, CLV −1.0 so far, equal to `/slate`; season 32-24-1; week 6's record equal to `/slate`'s; weeks 1–5 31-24-1, +4.6u; week 1 empty; week 7 no picks with weeks 1–6 listed; Thu 10 PM OU +7 Splash #1, the same rows on `/slate`, no Furman, no NFL).
- AC-5: `test_api_shell.py` (fixture false with the 62.5% bin; a `pass` summary true; none false) and one test across `/slate`, `/picks` and `/contest`; `quoted_bin` unit tests in the engine.
- AC-6: wave test (6 statements, concurrent), bad-token test, `/slate`'s budget test, drift check (`pnpm test`); EXPLAIN tests that the picks read is bounded to the season.

**Risks**
- `model_record` reads no clock: under a fixture time a pick stamped after the clock counts in a week's record (D-174's caveat).
- The lateral contest-line join runs per game on the `(contest_id, game_id, captured_at)` unique index.

## Review log

- Verify R1: typecheck, lint, db:check, test (pytest 1284, Vitest 665 + 21), build PASS; e2e 111 passed, 1 FAIL `contest.spec.ts:405` desktop, the known pre-existing flake (4 of 4 passed serially) → PASS
- Audit R1 PASS (every AC proven, each test fails against the pre-task code; minor: "edge and cover at the pick" asserted for Ole Miss alone → every week-6 pick now checked, b1d8d6d)
- Spec R1 CHANGES: AC-4 SPEC GAP ("OU +6.5" is the design's Saturday line; the fixture's at Thu 10 PM is OU +6) → the owner approved the AC rewrite. Notes: `slate.test.tsx` needed no change (no web file builds a whole slate object); the planner reads `contest_lines` through `(contest_id, period)`, not the unique key the plan's Risks named, and the test asserts the read is your contest's alone
- Schema R1 APPROVE, 4 MINOR: the weekly record read ran past the asked week → bounded, with a failing-first test (9401971); the picks plan test now asserts the index by game, and the record test says it reads by version; week 0 among past weeks kept and documented (its picks count in the season); default contest not season-filtered → D-190's Revisit if
- Spec R2 APPROVE (AC-4 rewritten by the owner; the review fixes checked; close-out check: 8 follow-ups placed or tracked, task list M7.1 ticked, no roadmap tick)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 1 (one known flake)
- Review rounds: 2 (spec R1 CHANGES on AC-4's prose → R2 APPROVE; schema R1 APPROVE); audit 1
- First-pass AC FAILs: 0 (AC-4: a SPEC GAP in its prose, rewritten by the owner)
- Plan revisions after approval: 0
