---
id: TASK-083
title: Read the shell's season record without grading each pick separately
status: Review
depends_on: []
size: S
model: sonnet
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: 8b9d2ca
---

# TASK-083 — Read the shell's season record without grading each pick separately

## Goal

Every screen's first API statement, the shell's, returns the season record without the second-long wait it has on the test database, so a save followed by the page's refresh, and every page load, stops paying for it.

## Context

- Found by TASK-081 (PR #188), which was asked why `GET /api/py/contest` takes about 1.4 s on the test DB. It measured each statement of the wave warm: `shell` 1348 ms; `contest` 7–11, `games` 15–49, `rules` 7–11, `entries` 8–13 and `record` 19–24 ms; opening a NullPool connection and running `SELECT 1` 63 ms. So the wait is neither the connections, the contest views' plans (TASK-080) nor the single worker. It is the `shell` statement alone.
- Inside it, the time is all `model_record`'s read for the shown version's season: `shell.py`'s `record` CTE reads `model_record WHERE model_version_id = … AND season = … AND breakdown = 'to_date'` (newest week), and the plan spends about 1.39 s in a nested loop over the 205 graded picks, about 6.7 ms each (`pick_outcomes` joins `game_market` per pick; `070_model_record.sql` says "game_market is read once per pick, for the graded rows").
- Every screen's wave carries the shell statement (D-156, D-157), so this is the cost of every page, not the contest's.
- Views live in `python/db/views/`; a view change is a stop-and-ask item, and `.claude/rules/database.md` applies (filter by the item before aggregating; EXPLAIN tests that don't depend on table statistics, as D-185's).
- `game_market WHERE game_id = …` alone takes 0.3 ms (TASK-080's finding), far under the 6.7 ms each pick costs here, so the plan should find what else runs per pick (EXPLAIN ANALYZE on the test DB) before choosing a fix.

## Acceptance criteria

Each item names an observable result and an expected value or state. A Draft task's criteria are the owner's to refine when promoting it to Ready.

- [x] AC-1: On the fixture database, the `shell` statement's `record` block returns the same wins, losses, pushes, win %, units and average CLV as before the change (a pytest on `api/shell.py` against values read from `model_record` directly).
- [x] AC-2: The `shell` statement's `EXPLAIN` reads `game_market` only for each graded pick's own game: every `games` scan `game_market` makes has an index condition on the pick's `game_id`, never a read of every game, with sequential scans and nested loops priced out so the result doesn't depend on table statistics (a pytest, as D-185's test). *(Rewritten at plan, owner-approved: the old wording forbade any per-pick read of `game_market`, which its per-game laterals make unavoidable; the defect is each pick reading every game.)*
- [x] AC-3: Every screen's wave still runs in one wave within its query budget (each screen's existing wave and budget tests pass unchanged).
- [x] AC-4: The `shell` statement's record grades only the newest week's to-date row: in `EXPLAIN ANALYZE` on the fixture, its `model_record` read returns 1 row, not one per week (a pytest on row counts, never timings). *(Added at plan, owner-approved.)*

## Out of scope

- Changing what `model_record` counts or how it grades (D-132, D-142): the numbers stay the same.
- The contest views' plans (TASK-080) and the contest page's own statements, which take under 50 ms each.
- Caching the record, or storing it: results and records are views, never stored (hard rule 1).

## Files likely touched

- `python/db/views/070_model_record.sql` or `python/api/src/api/shell.py`: whichever the plan finds is the cheaper place to cut the per-pick cost (a view change is a stop-and-ask item)
- `python/api/tests/test_api_shell.py`, `python/db/tests/test_model_record.py`: the unchanged numbers and the plan shape

## Verification

- Automated: `uv --directory python run pytest api/tests db/tests/test_model_record.py` passes; every `games` scan under `game_market`'s laterals in the shell's plan has an index condition on the pick's `game_id`, and `model_record`'s read returns 1 row (AC-2, AC-4; reworded at close-out to match AC-2 as rewritten at plan).
- Manual: `GET /api/py/contest` on the test DB at the fixture clock → expected: the shell block's record is unchanged, and the call is no longer dominated by the shell statement (compare each statement's time as TASK-081 did).

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- `080_current_contest_lines` and `090_contest_results` join `game_market` the same plain way; fast today (under 50 ms, TASK-081) but could misplan the same way as the tables grow → docs/decisions.md § D-188 (its "revisit when" column) (approved at plan)

## Plan

**Finding** (EXPLAIN ANALYZE on the test DB at 2026-10-08 22:00 ET): `pick_outcomes` joins `game_market` with a plain join. The planner estimates 1 pick row (the `CASE` line-source filter), so it loops over the 205 (week, pick) rows of `model_record`'s to-date fan-out and rebuilds `game_market` for all 116 games on each one (23,780 lateral evaluations, 23,575 rows dropped by the join filter `g.id = g_1.id`). Prototype in a rolled-back transaction, record identical (32-24-1, 5.6u, CLV 0.78) in each: as is 1217 ms; change 1 only 26 ms; changes 1 + 2 18 ms.

**Steps**
1. Tests first in `python/api/tests/test_api_shell.py` (each shown failing on the old code where it can):
   - AC-1 `test_the_record_matches_model_record_at_the_contest_fixture_time`: `shell.load()`'s record at 2026-10-08T22:00-04:00 equals `model_record`'s newest to-date row for the shown version and season, read directly (wins, losses, pushes, win %, units, avg CLV). The existing `test_the_slate_shell_on_the_fixture` (32-24-1) stays.
   - AC-2 `test_the_record_reads_each_picks_own_game_market`: `m.explain` with `SET LOCAL enable_nestloop = off`; find `game_market`'s laterals (the `line_snapshots` scans whose condition is `game_id = <games alias>.id`) and assert each such `games` alias is scanned with an index condition on the pick's `game_id`. Fails on the old view (hash join over every game).
   - AC-4 `test_the_record_grades_only_the_newest_week`: `EXPLAIN (ANALYZE, FORMAT JSON)` of the shell; the Subquery Scan on `r` (`model_record`) returns 1 row (old: one per week, 6 at the fixture). Row counts only, never timings.
2. Change 1, `python/db/views/060_pick_outcomes.sql`: replace `JOIN game_market gm ON gm.game_id = p.game_id` with `CROSS JOIN LATERAL (SELECT closing_spread_home, current_spread_home FROM game_market WHERE game_id = p.game_id OFFSET 0) gm` (D-185's pattern: `OFFSET 0` keeps the subquery unflattened, so each pick reads its own game whatever the statistics). Same columns; update the header comment.
3. `python/db/views/070_model_record.sql`: comment only (each graded row reads its own game's market).
4. Change 2, `python/api/src/api/shell.py`: a `newest` CTE (the shown version's newest week with a current market pick in the season, postseason after regular) and the `record` CTE filtered on its `season_type` and `week` (grouping columns, so applied below the GROUP BY). Update the module docstring's Record bullet.
5. Re-apply the views to the test DB, run `uv --directory python run pytest api/tests db/tests`.
6. `docs/decisions.md`: new D-### (from `next-id.ps1`): `pick_outcomes` reads `game_market` per pick through an `OFFSET 0` lateral; the shell reads only the newest week's to-date row (applies D-185).

**Files**
- `python/db/views/060_pick_outcomes.sql`: the lateral (the fix)
- `python/db/views/070_model_record.sql`: comment
- `python/api/src/api/shell.py`: newest-week filter
- `python/api/tests/test_api_shell.py`: AC-1, AC-2, AC-4 tests
- `docs/decisions.md`: the new decision (not in Files likely touched)
- this task file

**Test strategy:** AC-1, AC-2, AC-4 as in step 1; AC-3 is the existing wave and budget tests (`test_api_shell.py`, `test_api_slate.py`, `test_api_contest.py`) passing unchanged.

**Risks:** an unfiltered read of `pick_outcomes` now evaluates `game_market` once per pick rather than once per game; only `shell.py` and `slate.py` read it, both filtered by version or game.

**Size check:** 6 files, no schema change (view body only, same columns), no UI.

## Review log

Verify R1 PASS | Audit R1 PASS | Spec R1 APPROVE | Schema R1 APPROVE (2 MINOR: `newest` read twice in `record`, a no-op `ORDER BY … LIMIT 1`; left as is)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 1
- Review rounds: 1
- First-pass AC FAILs: 0
- Plan revisions after approval: 0
