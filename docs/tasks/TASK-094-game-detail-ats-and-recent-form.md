---
id: TASK-094
title: Show ATS records and Recent form vs the spread on Game Detail
status: Review
depends_on: [TASK-091]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: approved
planned_at_commit: dbcaead
---

# TASK-094 — Show ATS records and Recent form vs the spread on Game Detail

## Goal

The Game Detail header shows each team's record against the spread beside its straight-up record, and a "Recent form vs the spread" card shows each team's last five results against the line, oldest to newest.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.10.
- Screen: S-03 (`docs/05-ui-design-brief.md` › Screens › 2. Game Detail).
- Design: `design/handoff/designs/Game Detail Desktop.dc.html` and `Game Detail Mobile.dc.html` (the header's `ats` beside `rec`; the "Recent form vs the spread · Last 5 games, oldest → newest" card with Covered / Missed marks per week); data in `game-detail-data.js` (`TEX.ats`, `OU.ats`, `form`).
- Decisions: D-192 (how `/games/{id}` is served: one wave, each team's W-L before the game), D-140, D-142.
- *From TASK-091 (PR #201):* `/games/{id}` serves only each team's W-L before the game (`away.wins`/`losses`, `home.wins`/`losses`). ATS needs each team's finals that season before this game with their closing lines (`game_market`), point-in-time (hard rule 4): the cover rule is `margin + spread_home` from that team's side, pushes counted apart. The owner chose at TASK-091's plan gate to ship the header with W-L only and move ATS and Recent form here. TASK-091 placed the header in `web/app/games/[id]/game-header.tsx`; Recent form has no slot on the page yet (the board puts it below Line movement in the right column).
- *From TASK-091 (PR #201):* the Market cell's sparkline in The Number (`MarketSpark`, `web/app/games/[id]/the-number.tsx`) has no day labels under it; the Game Detail Desktop board draws Sun / Tue / Thu / Sat there. Small enough to add while this task is in the header and The Number's neighbourhood.
- Open question for the plan: does ATS count against the closing consensus line or the line the model picked at, and does a game with no line count as no result? Say which on the card.

## Acceptance criteria

- [x] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/games/{id}` for Texas vs Oklahoma returns each team's ATS record (wins, losses, pushes) over that season's finals before kickoff, and its last five results against the closing line, oldest first; a game kicking off later is never counted (pytest asserts the point-in-time cut).
- [x] AC-2: The Game Detail header shows each team's ATS record beside its W-L (e.g. "5-0 · 3-2 ATS"), from the response through `format.ts`, at 390 and 1440 px.
- [x] AC-3: The "Recent form vs the spread" card shows one row per team with up to five Covered / Missed / Push marks labelled by week, oldest → newest; a team with no graded games shows "No games against the spread yet" instead of an empty row.
- [x] AC-4: Still one API call per page; no horizontal scroll and 44 px targets at 390, 768 and 1440 px; tokens only (`tokens-only.test.ts`).

## Out of scope

- Head-to-head and weather (the board's other header extras).
- ATS on Team pages (M8.3).

## Files likely touched

- `python/api/game.py` and its tests — ATS and last five per team
- `web/lib/game.ts`, `web/lib/game.test.ts` — the record and form text
- `web/app/games/[id]/game-header.tsx`, a new `recent-form.tsx` and its test, `page.tsx`
- `web/e2e/game-detail.spec.ts`

## Verification

- Automated: the API test for AC-1; `pnpm --dir web exec vitest run lib/game.test.ts app/games`; `pnpm --dir web exec playwright test e2e/game-detail.spec.ts`.
- Manual: open Texas vs Oklahoma at 390 and 1440 → expected: ATS beside W-L in the header, and the Recent form card below Line movement.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- Candidate decision: ATS and Recent form count against the closing consensus line, and a game with no line is no result; amends D-192's and D-194's "no ATS" (approved at plan) → docs/decisions.md § D-198
- The ui-verifier's `127.0.0.1` base URL doesn't hydrate on `next dev`; `localhost` does → docs/tasks/TASK-096-game-detail-panel-design-polish.md § Context
- This Week's phone skeleton-height e2e (`this-week.spec.ts`, AC-6) failed once in a full run → not tracked: passed in two solo reruns and two later full runs
- Sidebar nav links are 34px tall at desktop width → not tracked: not in this diff, and the 44px rule is checked at phone width

## Plan

Approved by the owner 2026-12-23. Worktree `.claude/worktrees/task-094`, branch `feat/task-094-game-detail-ats-form`.

**Rules settled at the gate**
- ATS counts against the closing consensus line (`game_market.closing_spread_home`), not the line the model picked at. A final with no line counts as no result: in neither the record nor the marks. The card says so.
- The seed is not changed. Texas and Oklahoma have no earlier games in it, so their page shows "0-0 · 0-0 ATS" and the empty state. E2e and the manual check use Furman @ Clemson (expected from the seed: Clemson 4-0 · 3-1 ATS, weeks 2 to 5).

**Steps**
1. `python/api/src/api/game.py`: extend the per-team `_record` lateral (still one lateral per team, still 6 queries) to join `game_market` and return the graded finals before this game's cutoff. `GameTeamOut` gains ATS wins, losses, pushes and the last five results (season type, week, covered / missed / push), oldest first. The cover rule is `margin + spread_home` from the team's side. Update the module docstring's Records bullet.
2. `pnpm --dir web api:types`; then in `web/lib/game.ts` the header's ATS text (`formatRecord`, pushes only when non-zero) and `formView`; update `game-fixture.ts`.
3. `game-header.tsx`: "5-0 · 3-2 ATS"; an FCS team still shows "FCS".
4. New `recent-form.tsx` below Line movement in the right column (`panels.tsx`: adjustment moves down a row, the unit matchup's row span grows), also shown when the game has no prediction. One row per team, marks with an accessible name and week label, the row's ATS record, the legend, the board's "tiny sample, not a model input" note, and "No games against the spread yet". Skeleton in `loading.tsx`.
5. `the-number.tsx`: day labels under the Market sparkline (first pull of each day, colliding labels skipped), as HTML text so the type tokens apply.

**Files:** `python/api/src/api/game.py`, `python/api/tests/test_api_game.py`, `web/lib/api-types.ts` (generated), `web/lib/game.ts`, `web/lib/game.test.ts`, `web/lib/game-fixture.ts`, `web/app/games/[id]/game-header.tsx`, `web/app/games/[id]/recent-form.tsx` (new), `web/app/games/[id]/recent-form.test.tsx` (new), `web/app/games/[id]/panels.tsx`, `web/app/games/[id]/loading.tsx`, `web/app/games/[id]/the-number.tsx`, `web/e2e/game-detail.spec.ts`, `docs/decisions.md`. `page.tsx` needs no change.

**Test strategy**
- AC-1: `test_api_game.py`, with games inserted in the rolled-back transaction: exact ATS records for Texas and Oklahoma, a push, a final with no line, more than five games, order, and a later kickoff that is never counted; plus Clemson from the seed through the route. The existing `EXPLAIN` tests keep holding (no Seq Scan).
- AC-2: `game.test.ts` (header text, pushes) and `game-detail.spec.ts` at phone and desktop.
- AC-3: `recent-form.test.tsx` (marks, week labels, push, empty state), `game.test.ts` (`formView`), `game-detail.spec.ts`.
- AC-4: `game-detail.spec.ts` (no horizontal scroll, 44 px targets at 390, 768 and 1440), `tokens-only.test.ts`, and the one-wave query test.

**Risks**
- The test database is shared with TASK-093, in progress in the main checkout: never run e2e in both at once.
- `.env.local` can't be copied by Claude (deny rule); the owner copies it into the worktree.

## Review log

Verify R1 FAIL(1, intermittent This Week e2e) → R2 PASS → R3 PASS | Audit R1 CHANGES (AC-1 closing line unproven) → R2 PASS | Spec R1 APPROVE | Schema R1 CHANGES (game_market lateral could flatten) → R2 APPROVE | UI R1 PASS (card order moved to the Mobile board's after it)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 3
- Review rounds: 2
- First-pass AC FAILs: 0
- Plan revisions after approval: 1 (below lg, Recent form sits after Unit matchup, as the Mobile board draws it)
