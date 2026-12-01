---
id: TASK-079
title: Show the market and the model in the paste preview, and let a saved alias be corrected
status: Review
depends_on: [TASK-072]
size: M
model: opus
autonomy: attended
ui: true
plan_status: approved
planned_at_commit: cb8d856
---

# TASK-079 — Show the market and the model in the paste preview, and let a saved alias be corrected

## Goal

The Contest paste preview shows each row's market line beside the contest's, as the board draws it, and the re-paste diff says how each moved line changes the model's cover % and rank. A team picked for the wrong name can be corrected later.

## Context

- *From TASK-072 (PR #169):* the board's parsed table has a Market column ("Market = consensus now", "differs · …") and the RepasteDiff (C2e) has cover %, rank and "for the model's side" columns, but `POST /contests/{id}/import/preview` (TASK-070, D-172) carries neither the market line nor the model's numbers, so TASK-072 left them out. The preview is a POST that isn't a screen's page call, so it isn't held to the one-wave budget (contest_import.py's docstring), but each extra read should still be one statement.
- *From TASK-072 (PR #169):* team picks are saved as `team_aliases` at Confirm (D-175), and `POST /contests/{id}/aliases` refuses a name already mapped to another team (409). Nothing can change or remove an alias, so a wrong pick stays wrong for every later paste. Open question for the plan: a correction route on the API (an UPDATE of a reference row, or a new row that wins), or a Settings › Contests control (M8.8)?
- Screen: S-02 (`docs/05-ui-design-brief.md` › Screen inventory). Design: `design/handoff/designs/Contest Desktop.dc.html` (`parse`, `repaste`), `Pass C1 - Slate Contest Game.dc.html` C2e.
- Decisions: D-172, D-174, D-175.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [x] AC-1: Pasting the fixture Week 6 text at Thu 2026-10-08 10:00 PM ET shows each matched row's market line beside its contest line, and "differs" with the gap on the rows whose lines differ (the fixture's lines give 8).
- [x] AC-2: A re-paste that moves Texas vs Oklahoma from TEX −7 to TEX −6.5 shows the model's cover % and rank for that game before and after the move.
- [x] AC-3: An alias saved for the wrong team can be changed to the right one, and the next paste matches the row to the right game.

## Out of scope

- The ranked slate (TASK-073).
- Manual "add game" entry.

## Files likely touched

- `python/api/src/api/contest_import.py`, `python/api/tests/test_api_contest_import.py`
- `web/lib/api-types.ts`, `web/lib/contest.ts`, `web/lib/contest.test.ts`
- `web/app/contest/paste-flow.tsx`, `repaste-diff.tsx`, `paste-flow.test.tsx`

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_contest_import.py`, `pnpm --dir web exec vitest run lib/contest.test.ts app/contest`
- Manual: paste the fixture text → expected: market lines beside the contest lines, 8 marked "differs".

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- Candidate decision: the preview carries the market line and the model's cover % and rank before and after a re-paste, and an alias is corrected by `replace` on the aliases route (amends D-172, D-175; schema review added the 409 on a raced correction and that a replace is platform-wide) (approved at plan) → docs/decisions.md § D-184
- Architecture's Contest import paragraph didn't mention the preview's market and model numbers or `replace`: brought up to the code in this PR under CLAUDE.md › Which document wins; the owner approves it by merging, or strikes it in the PR → docs/02-architecture.md § Contest import
- The development database is at migration `0005`, before the contest tables, so UI verification of S-02 on the dev server can't run (this task's ui-verifier: NOT RUN; e2e journey 3 covers phone and desktop on the test DB) → docs/owner-checklist.md § Actions
- AC-1's text says a paste shows 8 that differ, but a first paste matches 9 rows (no alias yet for "Hou Texans" / "Jax") and shows 7; the 8 shows once all 10 match, which is what the tests assert (resolved at the plan gate) → not tracked: an AC rewording is the owner's; proposed in the PR ("…8 once all 10 rows match, 7 on a first paste")
- An alias list or delete control in Settings › Contests (approved at plan) → not tracked: M8.8 is read-only and nothing asks for it; D-184 names it as a revisit trigger
- Three EXPLAIN-plan tests (`test_api_contest.py::test_the_record_is_read_for_the_contest_alone`, `test_contest_views.py::test_one_contest_reads_without_a_full_scan[contest_results|contest_record]`) fail on the local test DB on base code too (an unconditioned Index Scan on `picks`; still after ANALYZE) while `main`'s CI passes them → not tracked: environmental (the local test DB's accumulated e2e rows), outside this task; CI on a fresh DB is the check

## Plan

Approved by the owner in the session (2026-12-01, "approve plan with all recommendations").

**Steps**
1. `python/api/src/api/contest.py`: move the page's market rule (newest pull's consensus/median, else the close once started, else the open) into a shared SQL fragment beside `_market`; extract the page's per-game ranking (model cover %, else the market-implied %, then `engine.core.rank`) into `ranked(games, rules_rows, picks_per_period, lines=None)`, used by `page_from` and reused by the import. The page's output doesn't change.
2. `python/api/src/api/contest_import.py` (AC-1): one `MARKET_SQL` statement over the matched rows' games; each row gains `market_spread_home` and `differs`.
3. Same file (AC-2): when lines moved, run the page's own `games` and `rules` statements for the contest week and rank twice, on the current lines and with every moved line swapped in; each `LineChangeOut` gains `was` and `now` (`rank`, `top_n`, `cover_prob`, `side`, `no_model`), null for a game not on the week's slate.
4. Same file (AC-3): a `no_game` or `ambiguous` row lists its resolved names in `repick`, each with the day's candidates; `AliasMappingIn` gains `replace: bool = False`, and with it an alias stored for another team is changed to the new one (an upsert of the reference row by `(source, alias)`, hard rule 3). Without it the 409 stays. No schema change.
5. `pnpm api:types` regenerates `web/lib/api-types.ts`.
6. `web/lib/contest.ts`: `marketCell` ("TEX −7", "differs · OU +0.5"); `movedRows` gains cover %, rank was → now with the move, and "Better/Worse for X" with "now in top N" / "out of top N" / "same rank"; `movedSummary` for the banner's line; `rowState`, `namesToPick`, `aliasMappings` handle `repick` names, sent with `replace: true`.
7. UI: the parsed table's Market column and "Market = consensus now" note (`paste-flow.tsx`); the RepasteDiff's Cover %, Rank and "For the model's side" columns (`repaste-diff.tsx`, given the contest's picks per period); a repick row opens the TeamPicker as an unmatched row does; `actions.ts` passes `replace` through.
8. `web/e2e/contest.spec.ts` journey 3: the first paste marks 7 rows "differs" (Hou Texans @ Jax has no game yet), the same-text re-paste after Confirm marks 8, and the TEX −6.5 re-paste shows cover % and rank before and after.

**Files**: `python/api/src/api/contest.py` (not in Files likely touched: the shared market rule and ranking), `contest_import.py`, `python/api/tests/test_api_contest_import.py`, `web/lib/api-types.ts`, `web/lib/contest.ts`, `web/lib/contest.test.ts`, `web/app/contest/paste-flow.tsx`, `repaste-diff.tsx`, `paste-flow.test.tsx`, `actions.ts` and `actions.test.ts` (not listed: `replace` passes through), `web/e2e/contest.spec.ts` (not listed: journey 3), `docs/decisions.md` (close-out).

**Test strategy**
- AC-1: `test_preview_shows_each_games_market_and_marks_8_that_differ` (Hou Texans and Jax mapped first so all 10 rows match; the first paste's 7 of 9 is asserted too); `contest.test.ts` › `marketCell`; e2e journey 3.
- AC-2: `test_repaste_shows_the_models_cover_and_rank_before_and_after` (TEX −7 → −6.5: `was` equals the page's numbers before, `now` the page's after confirming); `contest.test.ts` › `movedRows`; `paste-flow.test.tsx` renders the columns; e2e journey 3.
- AC-3: `test_a_wrong_alias_is_corrected_and_the_next_paste_matches` ("Hou Texans" saved as Buffalo → the row is `no_game` with `repick`; `replace` maps it to Houston → the next preview matches the Hou @ Jax game; without `replace` it is still 409); `contest.test.ts` › `rowState`/`aliasMappings`; `paste-flow.test.tsx` repick; `actions.test.ts` passes `replace`.

**Risks / open questions (resolved at the gate)**
- AC-1's 8: the fixture's 10 games give 8 that differ, but a first paste matches 9 rows (no alias yet for "Hou Texans" / "Jax"), so it shows 7; the 8 shows once all 10 match. Tests assert both.
- Reads: the preview gains one statement (the market), plus the page's two (games, rules) only when lines moved, so the numbers are exactly the slate's; one more than "one statement per read".
- A moved row whose game isn't on the week's slate gets null `was`/`now` and shows "—".

**Size**: 13 files, no schema; within the 20-file limit.

**Follow-ups**: see `## Follow-ups`.

## Review log

_Filled by /implement-task. One line per round._

- Verify R1 FAIL(1: the AC-3 component test read the Confirm button before the preview's transition settled; fixed with findByRole) → R2 PASS → R3 PASS (after the schema-review fixes). Every round also showed 3 EXPLAIN-plan tests failing on the local test DB, which fail on base code too and pass in `main`'s CI (see Follow-ups)
- Audit R1 PASS (every AC PROVEN; the e2e checked on the task code only)
- Spec R1 CHANGES (follow-up bookkeeping: destinations, the docs/02 edit) → R2 APPROVE
- Schema R1 APPROVE with 3 minors (a raced `replace` let the last writer win; no EXPLAIN test on MARKET_SQL; D-184 silent on a platform-wide replace), all fixed in 945b931 → R2 APPROVE
- UI R1 NOT RUN (the dev server's web wasn't wired to its API, and the dev DB is at migration 0005, before the contest tables); e2e journey 3 covers phone and desktop on the test DB

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 3
- Review rounds: 2
- First-pass AC FAILs: 0
- Plan revisions after approval: 0
