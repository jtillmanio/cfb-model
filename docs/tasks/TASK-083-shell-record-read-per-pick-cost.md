---
id: TASK-083
title: Read the shell's season record without grading each pick separately
status: Draft
depends_on: []
size: S
model: sonnet
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
---

# TASK-083 — Read the shell's season record without grading each pick separately

## Goal

Every screen's first API statement, the shell's, returns the season record without the second-long wait it has on the test database, so a save followed by the page's refresh, and every page load, stops paying for it.

## Context

- Found by TASK-081 (branch `feat/081-contest-slate-clock-tier-threshold`), which was asked why `GET /api/py/contest` takes about 1.4 s on the test DB. It measured each statement of the wave warm: `shell` 1348 ms; `contest` 7–11, `games` 15–49, `rules` 7–11, `entries` 8–13 and `record` 19–24 ms; opening a NullPool connection and running `SELECT 1` 63 ms. So the wait is neither the connections, the contest views' plans (TASK-080) nor the single worker. It is the `shell` statement alone.
- Inside it, the time is all `model_record`'s read for the shown version's season: `shell.py`'s `record` CTE reads `model_record WHERE model_version_id = … AND season = … AND breakdown = 'to_date'` (newest week), and the plan spends about 1.39 s in a nested loop over the 205 graded picks, about 6.7 ms each (`pick_outcomes` joins `game_market` per pick; `070_model_record.sql` says "game_market is read once per pick, for the graded rows").
- Every screen's wave carries the shell statement (D-156, D-157), so this is the cost of every page, not the contest's.
- Views live in `python/db/views/`; a view change is a stop-and-ask item, and `.claude/rules/database.md` applies (filter by the item before aggregating; EXPLAIN tests that don't depend on table statistics, as D-185's).
- `game_market WHERE game_id = …` alone takes 0.3 ms (TASK-080's finding), far under the 6.7 ms each pick costs here, so the plan should find what else runs per pick (EXPLAIN ANALYZE on the test DB) before choosing a fix.

## Acceptance criteria

Each item names an observable result and an expected value or state. A Draft task's criteria are the owner's to refine when promoting it to Ready.

- [ ] AC-1: On the fixture database, the `shell` statement's `record` block returns the same wins, losses, pushes, win %, units and average CLV as before the change (a pytest on `api/shell.py` against values read from `model_record` directly).
- [ ] AC-2: The `shell` statement's `EXPLAIN` shows no node executed once per graded pick for the shown version and season (no nested loop over `pick_outcomes` rows whose inner side reads `game_market`), with nested loops priced out so the result doesn't depend on table statistics (a pytest, as D-185's test).
- [ ] AC-3: Every screen's wave still runs in one wave within its query budget (each screen's existing wave and budget tests pass unchanged).

## Out of scope

- Changing what `model_record` counts or how it grades (D-132, D-142): the numbers stay the same.
- The contest views' plans (TASK-080) and the contest page's own statements, which take under 50 ms each.
- Caching the record, or storing it: results and records are views, never stored (hard rule 1).

## Files likely touched

- `python/db/views/070_model_record.sql` or `python/api/src/api/shell.py`: whichever the plan finds is the cheaper place to cut the per-pick cost (a view change is a stop-and-ask item)
- `python/api/tests/test_api_shell.py`, `python/db/tests/test_model_record.py`: the unchanged numbers and the plan shape

## Verification

- Automated: `uv --directory python run pytest api/tests db/tests/test_model_record.py` passes, and the shell's plan has no per-pick node.
- Manual: `GET /api/py/contest` on the test DB at the fixture clock → expected: the shell block's record is unchanged, and the call is no longer dominated by the shell statement (compare each statement's time as TASK-081 did).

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
