---
id: TASK-081
title: Serve the clock, tier and pick threshold on the contest page, and show them on the slate
status: Review
depends_on: [TASK-073]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: approved
planned_at_commit: 97972d9
---

# TASK-081 — Serve the clock, tier and pick threshold on the contest page, and show them on the slate

## Goal

The contest slate shows how long until each game locks, the model's tier on a pick, and "under 2.5" on an edge below the pick threshold, as the Contest board draws them.

## Context

- Task list: `docs/08-tasklist.md` › M6 › M6.13.
- Design: `design/handoff/designs/Contest Desktop.dc.html` (`now` thu / fri / sun: the "Locks in" column, the tier badge and the "under 2.5" caption), `Contest Mobile.dc.html`; shots `design/handoff/screenshots/03-contest-desktop.png`, `04-contest-mobile.png`.
- Decisions: D-055 (the active version's spec owns the pick threshold), D-063 (tier badge), D-176 (what TASK-073 left out and why), D-177.
- *From TASK-073 (PR #170):* the slate draws neither the "Locks in" countdown nor the tier badge nor the "under 2.5" caption, because `ContestPageOut` carries no clock (`ShellOut` has none), no tier on `ContestModelOut` and no pick threshold. A countdown computed from the browser's clock would be wrong under the fixture clock and for anyone whose clock is off, so the response has to carry the API's `now`. The page's Kickoff column shows the time until then.
- *From TASK-073 (PR #170), open question for the plan:* `GET /api/py/contest` takes about 1.4 s on the test DB and a second call at the same time waits for the first (three at once took 4 s each), so a save followed by the page's refresh feels slow and an e2e run needs long timeouts. Is that the wave's connections to Neon (NullPool opens one per query), the view plans (TASK-080), or the single worker? Measure before adding fields, and say in the plan whether the cost moves.
- *From TASK-080 (PR #187), on the open question above:* the view plans aren't it. TASK-080's schema review timed a one-contest read of `contest_results` at about 10 ms on both main's views and TASK-080's. But both build `game_market` for every game before joining it (an index scan of all of `games` with six line-snapshot laterals each, about 7.3k of the plan's 7.6k cost for one contest), because the game ids aren't pushed into it, though `game_market WHERE game_id = …` alone takes 0.3 ms. That's cheap on the test DB, but it grows with `games`.
- *From TASK-080 (PR #187):* `api/contest.py`'s `ENTRIES_SQL` joins `contest_lines l ON l.id = e.contest_line_id` on the line id alone, the shape TASK-080 removed from the contest views (D-185). Adding `AND l.contest_id = e.contest_id` lets the contest filter reach the lines.
- *From TASK-080 (PR #187):* `api/tests/test_api_contest.py::test_the_slate_is_read_for_the_weeks_games_alone` depends on table statistics. TASK-080's test audit saw it fail on a freshly migrated and seeded schema with both main's views and TASK-080's, yet it passed in an earlier fresh run and passes on the local test DB. It may fail in CI depending on autovacuum timing. Pricing out nested loops in its EXPLAIN, as D-185's test does, would make it hold on any statistics; this task changes the slate query anyway.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [x] AC-1: With the API's clock at Thu 2026-10-08 10:00 PM ET, `GET /api/py/contest` returns `now` = `2026-10-09T02:00:00Z`, the shown version's pick threshold (the spec's `min_edge_pts`), and for each game with a model its `tier`, equal to `current_picks`'s tier for that game and null where the game is not a pick (a pytest).
- [x] AC-2: At that clock the slate's Locks-in column reads "1d 21h" for Texas vs Oklahoma, and at Fri 2026-10-09 8:12 PM it reads "Locked" for UNLV @ Boise State (component test; e2e).
- [x] AC-3: A model row whose edge clears the threshold shows its tier badge, and one below it reads "under <threshold>" with the number from the response, not a constant in the web code (component test).
- [x] AC-4: The new fields add no query to the page's wave (the existing query-budget test passes unchanged).

## Out of scope

- Live game clocks and scores on contest rows (TASK-074 stores them).
- Changing how the response ranks games or what `top_n` means (D-171, D-174).

## Files likely touched

- `python/api/src/api/contest.py`, `python/api/tests/test_api_contest.py`: the clock, the threshold and the tier
- `web/lib/api-types.ts` (generated), `web/lib/contest.ts`, `web/lib/contest.test.ts`: the countdown text and the tier
- `web/app/contest/ranked-slate.tsx`, `web/app/contest/ranked-slate.test.tsx`: the column, the badge and the caption
- `web/e2e/contest.spec.ts`: the countdown at Thu 10:00 PM and "Locked" at Fri 8:12 PM

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_contest.py`, `pnpm --dir web exec vitest run lib/contest.test.ts app/contest` and `pnpm --dir web exec playwright test e2e/contest.spec.ts` pass.
- Manual: at Thu 10:00 PM, open /contest → expected: Texas vs Oklahoma reads "1d 21h" under Locks in, and a pick shows its tier letter.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- The contest page's ~1.4 s is the shell statement, not the contest's: on the test DB `shell` takes 1.35 s, all of it `model_record`'s read for the shown version's season (a nested loop over 205 graded picks, about 6.7 ms each), while `contest`, `games`, `rules`, `entries` and `record` take 7–50 ms each and a NullPool connect about 63 ms. Every screen's wave carries the shell statement, so every screen pays it → docs/tasks/TASK-083-shell-record-read-per-pick-cost.md (new, Draft) and docs/08-tasklist.md § M6 (M6.15) (approved at plan)
- Candidate decision: a contest row's tier is the shown version's current market pick's tier (`current_picks`, `line_source = 'market'`, made by the API's clock), not one recomputed on the contest edge, and it is drawn only when the contest edge clears the version's `min_edge_pts`; below it the row reads "under <min_edge_pts>" → docs/decisions.md § D-186 (approved at plan)
- D-176's "Left out" list (countdown, tier badge, "under 2.5") is done here → docs/decisions.md § D-186 (covers it; no edit to D-176) (approved at plan)
- `ranked-slate.tsx`'s phone card puts the kickoff time under the countdown at the top right; Contest Mobile puts it inline at the top left, after the sport tag (the ui-verifier's note, accepted as a small layout difference) → not tracked: accepted as is, the countdown, icon and kickoff are all present; the owner can ask for the board's placement in review

## Plan

_Approved 2026-12-02 at 97972d9._

**Measured first (the open question).** On the test DB, at Thu 10:00 PM, warm: `shell` 1348 ms, `contest` 7–11, `games` 15–49, `rules` 7–11, `entries` 8–13, `record` 19–24; a NullPool connect + `SELECT 1` 63 ms. The `shell` plan spends 1.39 s in `model_record` (a nested loop over 205 pick rows). So the 1.4 s is neither the connections, the contest view plans nor the worker, and the new fields (one CTE in `games`) don't move it. The shell fix is a follow-up (every screen pays it).

**Steps**

1. API (`python/api/src/api/contest.py`): `ContestPageOut` gains `now` (the API's clock, UTC: `2026-10-09T02:00:00Z`) and `min_edge_pts` (the shown version's resolved `picks.min_edge_pts` from its newest run's rules, as `_models` resolves them; null with no rules). `ContestModelOut` gains `tier` (`"A" | "B" | "C" | None`). `GAMES_SQL` gets a `market_picks` CTE over `current_picks`: the shown version, the week's game ids (`ANY(ARRAY(SELECT game_id FROM lines))`), `line_source = 'market'`, `created_at <= :now` (`/slate`'s rule), LEFT JOINed by game. No new statement in the wave.
2. `ENTRIES_SQL` joins `contest_lines l ON l.id = e.contest_line_id AND l.contest_id = e.contest_id` (TASK-080's follow-up, D-185).
3. pytest (`python/api/tests/test_api_contest.py`): new `test_the_page_carries_the_clock_threshold_and_market_tier` (AC-1): `now` = `2026-10-09T02:00:00Z`, `min_edge_pts` = 2.5 (the seeded v1.0 spec), each CFB row's `model.tier` equal to a direct `current_picks` read for that game (TEX–OU A, MISS–LSU B, PUR–OSU B, COLO–BYU C, ND–STAN C, UNLV–BSU null). `test_the_slate_is_read_for_the_weeks_games_alone` stays on the default plan (its `contest_lines` check now also allows `current_picks`' own join of a pick to its line by id), and a new `test_the_slates_picks_are_read_for_the_weeks_games_alone` prices out nested loops (`SET LOCAL enable_nestloop = off`, as D-185's test) and asserts the `picks` scans have a `game_id` index condition. *Revised at implementation:* pricing nested loops out for the whole `games` plan also turns `team_rankings`' own previous-week join into a hash join over the season's `team_ratings`, which the existing `week` assertion rejects and which this task doesn't touch; the picks read is the part this task adds, so only it gets the statistics-independent check. The wave/budget test is unchanged (AC-4).
4. Regenerate `web/lib/api-types.ts`; `web/lib/contest-fixture.ts` gains `now`, `min_edge_pts` and each CFB game's tier (from the fixture's market picks).
5. `web/lib/format.ts`: `formatTimeUntil(at, now)` → `1d 21h` / `3h 20m` / `12m` / `<1m` (two largest units, floored); `formatLockCountdown` is rebuilt on it, its tests unchanged. `web/lib/contest.ts`: `locksIn(game, now)` (`Locked` at or after `locks_at`, else `formatTimeUntil(locks_at, now)`), `locksSoon(game, now)` (under 24 h) and `edgeClears(game, threshold)` (|edge| ≥ threshold; false with no threshold or no model).
6. `web/app/contest/ranked-slate.tsx` (and `page.tsx`, which passes `now` and `min_edge_pts` down): the "Kickoff" column becomes "Locks in": the countdown or "Locked", the kickoff time under it, bold in the foreground under 24 h (a timer icon on the phone card). The Edge cell: clearing the threshold, the edge pill in the edge tone with a `TierBadge` when the game has a tier; below it, the edge as muted text with "under <min_edge_pts>" under it (formatted through `format.ts`). The phone card has no tier badge or caption (Contest Mobile). The file's "Left out" comment goes.
7. Tests: `web/lib/contest.test.ts` (`locksIn`: "1d 21h" for Texas vs Oklahoma at Thu 10:00 PM, "Locked" for UNLV at Fri 8:12 PM; `edgeClears`), `web/lib/format.test.ts` (`formatTimeUntil`), `web/app/contest/ranked-slate.test.tsx` (AC-2 column text; AC-3: badge on rows clearing the threshold, "under 3" with `min_edge_pts` 3.0 so the number can't be a constant), `web/e2e/contest.spec.ts` (Thu: Texas vs Oklahoma reads "1d 21h"; Fri 8:12 PM: UNLV @ Boise State reads "Locked").

**Files:** `python/api/src/api/contest.py`, `python/api/tests/test_api_contest.py`, `web/lib/api-types.ts` (generated), `web/lib/contest.ts`, `web/lib/contest.test.ts`, `web/app/contest/ranked-slate.tsx`, `web/app/contest/ranked-slate.test.tsx`, `web/e2e/contest.spec.ts`; not in "Files likely touched": `web/lib/format.ts` and `web/lib/format.test.ts` (the shared countdown format), `web/lib/contest-fixture.ts` (test data gains the new fields), `web/app/contest/contest-tabs.tsx` and `web/app/contest/pick-tray.tsx` (pass `now` and the threshold down to the slate; `page.tsx` needed no change because `contest-tabs.tsx` already receives the whole page), `web/app/contest/pick-tray.test.tsx` and `web/app/contest/paste-flow.test.tsx` (the new required props and fields in their test data). Close-out: `docs/decisions.md`, a new Draft task file and `docs/08-tasklist.md`. No schema change.

**Test strategy:** AC-1 → `test_api_contest.py::test_the_page_carries_the_clock_threshold_and_market_tier`. AC-2 → `contest.test.ts` (`locksIn`), `ranked-slate.test.tsx` (the column), `contest.spec.ts` (Thu "1d 21h", Fri "Locked"). AC-3 → `ranked-slate.test.tsx` (badge vs "under 3"). AC-4 → `test_the_page_runs_in_one_wave_within_budget`, unchanged.

**Risks:** the tier is the market pick's, so COLO–BYU shows C where the board, which tiers the contest edge, shows B (AC-1 is the contract). Pricing out nested loops may change the `games` plan's shape; the EXPLAIN assertions may need retuning.

## Review log

Verify R1 PASS | Audit R1 PASS | Spec R1 CHANGES (plan Files line, games EXPLAIN step) → R2 APPROVE | Schema R1 APPROVE | UI R1 FAIL (edge pill over the Model cell at 1440) → R2 FAIL (the wider Edge column truncated Matchup names) → fixed after the round cap (columns rebalanced; e2e bounding-box and no-ellipsis checks, direct measurement at 1440 and 1600), not re-approved by the ui-verifier | Verify R2 PASS

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 3 (R1 PASS, R2 PASS after review fixes, R3 on the final layout)
- Review rounds: 2 (UI: 2 FAIL, then fixed without a third verifier round)
- First-pass AC FAILs: 0
- Plan revisions after approval: 1 (the `games` EXPLAIN test split; the Files line)
