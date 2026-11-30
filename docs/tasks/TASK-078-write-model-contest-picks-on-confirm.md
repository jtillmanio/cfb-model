---
id: TASK-078
title: Write the model's contest picks when a contest import is confirmed
status: Review
depends_on: [TASK-071]
size: M
model: opus
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: 0d8b919
---

# TASK-078 — Write the model's contest picks when a contest import is confirmed

## Goal

Every confirmed contest paste also records the model's pick on each slate game it predicts, at that paste's contest line, so the Contest page's "model's top 4" record (`contest_results`) grades real production weeks, not only the fixture's.

## Context

- Task list: `docs/08-tasklist.md` › M6 › M6.10.
- Decided at TASK-071's plan gate (D-174): the model's contest picks are written **on the import's confirm**, in the confirm's transaction. Confirm is the only writer sure to run between a paste and the week's first kickoff, which is where `contest_results` fixes the model's top N (D-171). The `lines` job (10 AM ET daily, 9 PM ET Thu and Fri) would miss a Saturday-morning paste before a noon kickoff.
- *From TASK-073 (PR #170):* Results & standing's "This week so far" lists the model's top 4 from the slate, but its record, points and pending count come from `contest_results`, so on a week whose contest has no model contest picks (a freshly pasted week, until this task) it reads "0-0 · 0 pending" beside four listed picks. Once this task writes the picks on confirm the two agree; check that screen then.
- What to write (D-170, D-171, TASK-068's note in TASK-071): one `picks` row per slate game with a prediction from the shown version (CFB only: NFL has no prediction, D-170). The row sits on the game's new `contest_line_id`, with no `line_snapshot_id` or price, and side and `model_prob` equal to what `GET /contests/{id}` shows for the game (`engine.core`'s `displayed_prob` at the contest line, as `api/contest.py` `_model` computes it). It also carries `edge_pts` (the blended edge), `expected_value` = 2p − 1 at even money, `tier` NULL, `stake_units` 1 and `created_at` the API's clock.
- **Open question for the plan:** a game with an FCS team is never picked in the market (D-047, `engine.sports.cfb.teams.pickable`), but the API can import only `engine.core` (hard rule 5). Decide whether the API checks the teams' `team_seasons.division`, or the rule moves into the light core.
- **Open question for the plan:** a new prediction after the paste (a re-rate mid-week) leaves the contest picks on the older prediction until the next paste. Decide whether that is acceptable or whether `rate-and-predict` also re-writes them.
- Code: `python/api/src/api/contest_import.py` (`confirm`), `python/api/src/api/contest.py` (`_model`, the page's computation, which must agree), `python/engine/src/engine/publish/picks.py` (the market writer's rules).
- Decisions: D-047, D-140, D-143, D-158, D-170, D-171, D-172, D-174.

## Acceptance criteria

- [x] AC-1: Given the seeded DB and the clock at Thu 2026-10-08 10:00 PM ET, confirming the Week 6 paste inserts exactly 6 `picks` rows with a `contest_line_id`, one per CFB slate game, and none for the 4 NFL games. Each row's `contest_line_id` is the line that confirm inserted, its side and `model_prob` equal the side and `cover_prob` that `GET /contests/{id}` returns for that game, its `expected_value` is 2 × `model_prob` − 1, its `tier` is NULL and its `created_at` is the confirm's time (test).
- [x] AC-2: After that confirm, `contest_results`' model rows for the shown version and Week 6 are the 4 games the page marks `top_n`: Texas vs Oklahoma, Ole Miss @ LSU, Purdue @ Ohio State and Colorado @ BYU (test).
- [x] AC-3: A confirm the API refuses (422 `unresolved`) writes no pick, and a game at or past its cutoff when confirm runs gets no pick (test).
- [x] AC-4: A second confirm before the first kickoff with one line changed writes a new pick on each new contest line, and `contest_results`' top N reads the newest ones (test).

## Out of scope

- NFL contest picks (no NFL model until Phase 8, D-170).
- Re-ranking or storing the top N (it stays a view, hard rule 1).
- The Contest screen (TASK-072, TASK-073).

## Files likely touched

- `python/api/src/api/contest_import.py`: write the picks inside `confirm`
- `python/api/src/api/contest.py`: share the page's per-game computation with the writer
- `python/api/tests/test_api_contest_import.py`: AC-1 to AC-4
- `docs/decisions.md`, `docs/model-guide.md`

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_contest_import.py api/tests/test_api_contest.py` passes, and so does the whole suite.
- Manual: through the test client at Thu 10:00 PM, confirm the Week 6 paste, then GET the contest page → expected: its `top_n` games are the four `contest_results` grades as the model's.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- Candidate decision: how the model's contest picks are written on confirm, the FCS check in the API, the re-rate and version-switch gaps, `api/users.py` → docs/decisions.md § D-181
- Schema review R1 (MINOR): the market writer's clock guard counted contest picks, so a confirm could refuse a market publish → not tracked: fixed in PR #181 at the owner's request and merged into this branch (plan revision 1)
- Schema review R1 (MINOR): a model-version switch between a paste and the first kickoff leaves the new version with no contest picks that week → docs/decisions.md § D-181
- A local e2e run commits contest picks, so two fixture tests stopped holding on a local test DB → not tracked: done in this PR (plan revision 2); the three tests that also fail after e2e are already described in TASK-080's Context

## Plan

_Written by /plan-batch or /implement-task Phase 1. Approved by the user (plan_status: approved) before any code is written._

Approved 2026-11-30. No schema change: `picks` already holds a contest pick (D-170), and the fixture's Week 6 has no model contest picks, so the new tests fail on the old code.

**Steps**
1. Move `github_id` and `upsert_user` from `contest_import.py` to a new `api/users.py` (`contest.py` imports them from `contest_import`, so the writer in `contest.py` called from `confirm` would be a cycle); `contest_import` re-imports them.
2. Pull `page_from`'s per-game model computation into a helper the page and the writer share; `GAMES_SQL` also selects `p.id AS prediction_id` and the shown version's id. The page's output is unchanged.
3. `contest.write_model_picks(conn, contest, subject, period, now, line_ids)`: runs `GAMES_SQL` and `RULES_SQL` for the week; one `picks` row per game whose newest line is one this confirm inserted, before its cutoff, with a model and both teams FBS: `market` spread, `line` the contest spread, `price` NULL, side and `model_prob` the page's side and `cover_prob`, `edge_pts`, `expected_value` = `core.expected_value(p, +100)` (2p − 1), `tier` NULL, `stake_units` 1, `created_at` now; one INSERT; asserts each row is before its game's cutoff.
4. `confirm` calls it after `_insert_lines`, on the same connection and transaction; a 422 refusal raises before anything is written.
5. FCS (D-047): the API checks `team_seasons.division` (already in `GAMES_SQL`): both sides `fbs`, an unlabelled side counting as not FBS as `pool_of` does. On the page an FCS game keeps its model numbers but ranks as no-model for the top N, so the page's `top_n` stays what `contest_results` grades. `pickable` stays out of `engine.core` (core is sport-free).
6. Re-rate after a paste: accepted; the contest picks stay on the paste's prediction until the next paste (recorded in the decision).
7. Docs: new D-### (FCS check in the API, the re-rate gap, `users.py`); `docs/model-guide.md` › Contest mode.

**Files**: `python/api/src/api/users.py` (new; not in Files likely touched), `python/api/src/api/contest.py`, `python/api/src/api/contest_import.py`, `python/api/tests/test_api_contest_import.py`, `python/api/tests/test_api_contest.py` (FCS ranking; not in Files likely touched), `docs/decisions.md`, `docs/model-guide.md`, this task file.

**Test strategy**
- AC-1: `test_api_contest_import.py::test_confirm_writes_the_models_pick_on_each_cfb_game`
- AC-2: `test_api_contest_import.py::test_contest_results_grades_the_pages_top_four`
- AC-3: `test_confirm_with_an_unmatched_row_is_422_and_writes_nothing` (extended: no pick) and `test_a_game_past_its_cutoff_gets_no_pick` (Fri 9 PM ET, after UNLV @ Boise State's 8 PM kickoff: 5 picks)
- AC-4: `test_a_second_confirm_writes_new_picks_and_results_read_them`
- Beyond the ACs: a paste with Furman @ Clemson writes no pick for it, and the page doesn't mark it `top_n` (`test_api_contest.py`).

**Risks**: e2e journey 3 confirms through the API and will now write picks (its assertions don't read results; the read-only default-contest test never confirms). The page ranks probability then edge, the view probability then kickoff: they differ only on an exact probability tie.

**Plan revision 1** (approved 2026-11-30, from schema review R1): the market writer's clock guard (`engine/publish/picks.py` `_newest_pick`) counted contest picks, so a confirm committing contest picks after the engine read its clock would refuse a market publish. Fixed in its own PR (#181, branch `fix/newest-pick-guard-skips-contest-picks`) at the owner's request, merged into this branch. D-181 also notes a model-version switch between a paste and the first kickoff (schema review R1, MINOR).

**Plan revision 2** (approved 2026-11-30): a local e2e run now commits model contest picks through journey 3's confirm, so two tests that assumed the fixture's picks alone fail on a local test DB: `engine/tests/test_fixture_seed.py::test_a_reseed_adds_no_contest_games_or_model_picks` counts only the fixture contest's contest picks, and `db/tests/test_current_picks.py`'s `assert_one_game_read_uses_an_index` reads the game's id from `games`. What each checks is unchanged.

## Review log

_Filled by /implement-task. One line per round._

- Round 1: Verify R1 PASS (3 TASK-080 local failures, also on main) | Audit R1 PASS | Spec R1 APPROVE | Schema R1 APPROVE (2 MINOR)
- Round 2 (plan revisions 1-2): Verify R2 PASS (same 3 TASK-080 failures) | Audit R2 PASS (run inline, not independent: test-auditor refused the owner's untracked `.playwright-mcp/`) | Spec R2 APPROVE | Schema R2 APPROVE

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 2
- Review rounds: 2
- First-pass AC FAILs: 0
- Plan revisions after approval: 2
