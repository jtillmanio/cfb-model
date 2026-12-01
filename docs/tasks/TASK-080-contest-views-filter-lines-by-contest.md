---
id: TASK-080
title: Filter the contest views' contest_lines joins by contest
status: Review
depends_on: []
size: S
model: opus
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: f72753d
---

# TASK-080 — Filter the contest views' contest_lines joins by contest

## Goal

Reading one contest's results or record reads only that contest's contest lines, whatever the table's size, so the "no full scan" checks hold on any test database.

## Context

- *From TASK-072 (PR #169), schema review R1:* `contest_results` joins `contest_lines l ON l.id = e.contest_line_id` (python/db/views/090_contest_results.sql:77, and :114 for the model's picks) and `contest_record` does the same (100_contest_record.sql:39), on the line id alone; the contest filter reaches only entries and contests. Once `contest_lines` holds more than the fixture's rows, the planner (with sequential scans priced out) switches to a merge join over a full `pk_contest_lines` scan with no condition. On a local test DB that e2e journey 3 has written to (its confirms add lines, which can't be deleted, D-038), `db/tests/test_contest_views.py::test_one_contest_reads_without_a_full_scan[contest_results|contest_record]` and `api/tests/test_api_contest.py::test_the_record_is_read_for_the_contest_alone` fail, on base code too. CI is unaffected: it runs pytest before e2e on a fresh database.
- The likely fix is adding `AND l.contest_id = e.contest_id` (and the pick's contest) to those joins; `contest_lines` has `UNIQUE (id, contest_id, game_id)`. Views are re-applied after every migration (`.claude/rules/database.md`); changing one is a database change, so the plan says so and asks.
- *From TASK-073 (PR #170):* e2e journey 4 adds to the same pile: `engine seed pick-journey` copies the work league's ten Week 6 lines into a new contest on every seed (about twenty per Playwright project per run), and lines can't be deleted. A local test DB that several e2e runs have written to has about 900 `contest_lines` rows, and the three tests above fail on it on base code too. The planner then reads `contest_lines` through `pk_contest_lines` with a Filter, and one subplan reads every row. The schema review of TASK-073 also names the picks join (`FROM picks p JOIN contest_lines l ON l.id = p.contest_line_id`, in 090 and 100) as one the contest filter doesn't reach: a join on `l.contest_id = e.contest_id` fixes the entries side, but `picks` has no contest column, so drive that branch from `contest_lines` (a lateral into `picks` that Postgres can't flatten, such as `OFFSET 0`) so the plan starts from the contest whatever the table sizes.
- Decisions: D-171, D-174, D-175.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [x] AC-1: With 2000 more `contest_lines` rows for another contest, each with a model pick, in the test transaction, `EXPLAIN SELECT * FROM contest_results WHERE contest_id = <the fixture contest>` (sequential scans and nested loops priced out) reads `contest_lines` only by index with a condition (a test); the same for `contest_record`.
- [x] AC-2: `contest_results` and `contest_record` return the same rows for the fixture contest as before the change (the existing view tests pass unchanged).

## Out of scope

- Any other view, or a change to what the views compute.

## Files likely touched

- `python/db/views/090_contest_results.sql`, `python/db/views/100_contest_record.sql`
- `python/db/tests/test_contest_views.py`

## Verification

- Automated: `uv --directory python run pytest db/tests/test_contest_views.py api/tests/test_api_contest.py`
- Manual: none.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- The test audit found that `api/tests/test_api_contest.py::test_the_slate_is_read_for_the_weeks_games_alone` (it reads `current_contest_lines`, which this task doesn't touch) fails on a freshly migrated and seeded schema with both main's views and this branch's, yet passed in an earlier fresh-schema run. It depends on autovacuum timing, so it may fail in CI. Its EXPLAIN could price out nested loops, as this task's test does → docs/tasks/TASK-081-contest-slate-clock-tier-threshold.md § Context
- Schema review: `api/contest.py`'s `ENTRIES_SQL` joins `contest_lines` on the line id alone, the shape this task removed from the views → docs/tasks/TASK-081-contest-slate-clock-tier-threshold.md § Context
- Schema review: `contest_results` (on main and here) builds `game_market` for every game before joining it, about 7.3k of a one-contest read's 7.6k plan cost. A one-contest read takes about 10 ms either way, so the views don't explain the contest page's 1.4 s (TASK-081's open question) → docs/tasks/TASK-081-contest-slate-clock-tier-threshold.md § Context
- Schema review: a read of these views with no contest filter now probes `picks` once per line in every contest (16-18 ms against 11-12 ms on the test DB) → not tracked: no caller reads them without a contest filter (the API's `RECORD_SQL` filters by contest), and D-185's Revisit-if names it
- Candidate decision: contest views read lines and picks by contest through an `OFFSET 0` lateral, and "no full scan" tests price out nested loops → docs/decisions.md § D-185

## Plan

Approved by the owner on 2026-12-01. This is a database change: two views are rewritten and re-applied, with no migration and no column change (the release re-applies views).

**Cause, reproduced on the local test DB** (2,025 `contest_lines`, 162 `picks`): `contest_results`' model branch merge-joins a full, unconditioned `ix_picks_contest_line_id` scan against the contest's lines. As tables grow, the planner can do the same over `pk_contest_lines` in the entries branch and in `contest_record`'s model branch. The three tests named in Context fail on base code.

### Steps

1. Test first: add `test_one_contest_reads_without_a_full_scan_among_other_contests[contest_results|contest_record]` to `python/db/tests/test_contest_views.py`. In the test transaction it adds a second contest with 2000 `contest_lines` rows (one game, 2000 `captured_at` values), each with a model pick, in set-based inserts (Revision 1), then asserts the `READS` checks on the seeded contest's EXPLAIN plan: no Seq Scan, and every `contest_entries`/`contest_lines`/`picks` scan has an index condition. Confirm it fails on the current views.
2. `090_contest_results.sql`, entries branch: join `contest_lines l ON l.id = e.contest_line_id AND l.contest_id = e.contest_id` (backed by `UNIQUE (id, contest_id, game_id)`), so the contest filter reaches the lines.
3. `090_contest_results.sql`, model branch: drive from `contest_lines l` and `CROSS JOIN LATERAL (SELECT … FROM picks p WHERE p.contest_line_id = l.id AND p.market = 'spread' OFFSET 0)`. `OFFSET 0` stops Postgres flattening it, so picks are read by index per contest line, never as a full scan.
4. `100_contest_record.sql`: the same lateral in the `who` model branch.
5. Update the views' header comments on how one contest is read.
6. AC-2: the existing view and API contest tests pass unedited.

### Files

- `python/db/views/090_contest_results.sql`: steps 2, 3 and 5.
- `python/db/views/100_contest_record.sql`: steps 4 and 5.
- `python/db/tests/test_contest_views.py`: step 1.

### Test strategy

- AC-1: the new parametrized test, plus the existing `db/tests/test_contest_views.py::test_one_contest_reads_without_a_full_scan` and `api/tests/test_api_contest.py::test_the_record_is_read_for_the_contest_alone`, which turn green on the polluted local DB.
- AC-2: the existing `db/tests/test_contest_views.py` and `api/tests/test_api_contest.py` suites, unedited.

### Risks

- On a fresh CI database the inserted rows may not flip the planner's choice. To prove the test discriminates, run it against a freshly migrated and seeded throwaway schema inside the test DB. If 100 lines alone don't flip it there, also give those lines model picks (what e2e piles up), and say so.
- The lateral makes the picks join a nested loop over the contest's lines (about 10–40 rows): cheap.

### Revision 1 (owner-approved, 2026-12-01)

On a freshly migrated and seeded schema (what CI has), the old views keep indexed reads with 100 and with 300 extra lines, with or without picks. They switch to an unconditioned `ix_picks_contest_line_id` scan at about 1000 extra lines, and at 2000 lines with picks. A 100-row test would pass on the old views in CI. The owner chose 2000 lines, each with a model pick, and AC-1's count was changed to match. The fresh-schema run also showed `api/tests/test_api_contest.py::test_the_record_is_read_for_the_contest_alone` failing on base code there: the API's version filter is pushed into `picks`, which is then read by `model_version_id` across every contest. The `OFFSET 0` lateral (step 3) stops that pushdown too.

### Revision 2 (owner-approved, 2026-12-01)

The 2000-row test was still not reliable proof. On the fresh schema it failed on the old views before autovacuum analyzed `picks` and `games`, and passed after. So whether it caught the bug in CI would depend on autovacuum timing. The test now also runs `SET LOCAL enable_nestloop = off`. That makes the planner use a merge or hash join wherever the view allows one, and with the old views that always reads `pk_contest_lines` (entries branch) or `picks` with no condition, even with no extra rows. The fixed views read every `contest_entries`/`contest_lines`/`picks` row by index with a condition, with nested loops on or off and with 0 or 2000 extra rows (probed on the fresh schema). The owner kept the 2000 lines with picks as the realistic shape, and AC-1 now says "sequential scans and nested loops priced out".

### Follow-ups at plan time

None.

## Review log

Verify R1 PASS | Audit R1 PASS (AC-1's test fails on main's views on a polluted and a fresh DB) | Spec R1 CHANGES (the follow-up had no destination; all ACs PASS) | Schema R1 APPROVE (MINOR: `market = 'spread'` outside the lateral, now moved in as plan step 3 said) | Verify R2 PASS | Spec R2 APPROVE (and the close-out check: placements, ticks and Done cells clean)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 2 (both PASS; the second after the schema review's MINOR)
- Review rounds: 2 (spec), 1 (schema); audit 1
- First-pass AC FAILs: 0 (spec R1's CHANGES was a follow-up destination, not an AC)
- Plan revisions after approval: 2 (AC-1's test: 2000 lines with picks, then nested loops priced out; both owner-approved)
