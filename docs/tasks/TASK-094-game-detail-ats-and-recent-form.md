---
id: TASK-094
title: Show ATS records and Recent form vs the spread on Game Detail
status: Draft
depends_on: [TASK-091]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-094 — Show ATS records and Recent form vs the spread on Game Detail

## Goal

The Game Detail header shows each team's record against the spread beside its straight-up record, and a "Recent form vs the spread" card shows each team's last five results against the line, oldest to newest.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.10.
- Screen: S-03 (`docs/05-ui-design-brief.md` › Screens › 2. Game Detail).
- Design: `design/handoff/designs/Game Detail Desktop.dc.html` and `Game Detail Mobile.dc.html` (the header's `ats` beside `rec`; the "Recent form vs the spread · Last 5 games, oldest → newest" card with Covered / Missed marks per week); data in `game-detail-data.js` (`TEX.ats`, `OU.ats`, `form`).
- Decisions: D-192 (how `/games/{id}` is served: one wave, each team's W-L before the game), D-140, D-142.
- *From TASK-091 (feat/task-091-game-detail-the-number):* `/games/{id}` serves only each team's W-L before the game (`away.wins`/`losses`, `home.wins`/`losses`). ATS needs each team's finals that season before this game with their closing lines (`game_market`), point-in-time (hard rule 4): the cover rule is `margin + spread_home` from that team's side, pushes counted apart. The owner chose at TASK-091's plan gate to ship the header with W-L only and move ATS and Recent form here. TASK-091 placed the header in `web/app/games/[id]/game-header.tsx`; Recent form has no slot on the page yet (the board puts it below Line movement in the right column).
- *From TASK-091 (feat/task-091-game-detail-the-number):* the Market cell's sparkline in The Number (`MarketSpark`, `web/app/games/[id]/the-number.tsx`) has no day labels under it; the Game Detail Desktop board draws Sun / Tue / Thu / Sat there. Small enough to add while this task is in the header and The Number's neighbourhood.
- Open question for the plan: does ATS count against the closing consensus line or the line the model picked at, and does a game with no line count as no result? Say which on the card.

## Acceptance criteria

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/games/{id}` for Texas vs Oklahoma returns each team's ATS record (wins, losses, pushes) over that season's finals before kickoff, and its last five results against the closing line, oldest first; a game kicking off later is never counted (pytest asserts the point-in-time cut).
- [ ] AC-2: The Game Detail header shows each team's ATS record beside its W-L (e.g. "5-0 · 3-2 ATS"), from the response through `format.ts`, at 390 and 1440 px.
- [ ] AC-3: The "Recent form vs the spread" card shows one row per team with up to five Covered / Missed / Push marks labelled by week, oldest → newest; a team with no graded games shows "No games against the spread yet" instead of an empty row.
- [ ] AC-4: Still one API call per page; no horizontal scroll and 44 px targets at 390, 768 and 1440 px; tokens only (`tokens-only.test.ts`).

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
