---
id: TASK-098
title: Build the /rankings endpoint with the time machine
status: Ready
depends_on: [TASK-097]
size: M
model: opus
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
---

# TASK-098 — Build the /rankings endpoint with the time machine

## Goal

One API call returns every FBS team's rank, movement, ratings, record, schedule strength and next game entering any week the model has rated, exactly as stored at the time.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.1. Attended and on Opus, unlike the stub: the point-in-time rules below need judgement, as TASK-085 and TASK-090 did.
- Product: `docs/01-product.md` › Observable outcomes › F-17, F-19. Screen: S-04.
- Architecture: `docs/02-architecture.md` › Components › 2 (one endpoint per screen, `shell` block) and › Non-functional requirements (≤ 6 queries, one wave). Model: `docs/04-model.md` § 10.5 (SOS).
- Data model: `docs/03-data-model.md` › Views (`latest_team_ratings`, `team_rankings`, `team_schedule_strength`).
- Decisions: D-136 (how the views read a run), D-150 and D-161 (a week is season type and week; a postseason week can be a CFP round), D-156 (shell), D-158 (`/slate`'s version, run and edge rules), D-163 (week URL params), D-165 (v1.1 has no ratings before its first run).
- **Pattern to copy:** `python/api/src/api/picks.py` (a screen endpoint built on `/slate`'s parts) and `slate.py` (`_PREFIX`, `_model`, `_market`, `_pick`, `_rules`, `SlateTeamOut`), so a team's next game shows the same numbers as This Week.
- **Records are entering the week:** finals that finished by the run's `as_of`, the cut `team_schedule_strength` uses. A Friday result in week 6 isn't in "entering Week 6".
- *From TASK-040 (PR #105):* the fixture's SOS ranks don't match sample-data § 4 (34, 21, …). Tests compare the response with the views, never with the design's figures.
- `team_rankings` returns FBS teams only. The fit gives an FCS team its pool's rating (D-136), which isn't a ranking, so FCS teams stay out of the response.
- Open questions for the plan: how the week list names the first week ("Pre") and the last ("Final") that the board draws, from stored runs only; and which week opens when the coming week has no run yet (recommended: the newest rated week).

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/rankings` returns the week 6 rankings: one row per FBS team rated entering week 6 and none for Furman, in rank order, with rank and rank change equal to `team_rankings` and SOS and SOS rank equal to `team_schedule_strength`. Ohio State is 1st, up 1, 5-0.
- [ ] AC-2: Each row has the team (as `SlateTeamOut`), record, rating, offense and defense with their ranks among the week's FBS teams, and its ratings entering each week of the season up to the one shown (the trend). A rating the run didn't store is null, never 0.
- [ ] AC-3: Each row's next game carries opponent, site, model line, edge and tier equal to `/slate`'s for the same game: Ohio State's is Purdue with a tier B pick. A team with no game that week (Oregon) has a null next game.
- [ ] AC-4: `?season=2026&season_type=regular&week=5` returns the ratings, ranks, records and trend entering week 5. Inserting a later final game or a later week's run leaves that response unchanged. A past week's game carries its pregame model line and its result.
- [ ] AC-5: The response lists every (season, season type, week) the shown version has a succeeded run for, oldest first. A week with no ratings returns 200 with no rows. A partial week query returns 422, and a request without the JWT 401.
- [ ] AC-6: The endpoint runs at most 6 queries in one wave, and an `EXPLAIN` test shows one week's ratings are read through an index, not a scan of all of `team_ratings`.

## Out of scope

- The Rankings screen (TASK-099).
- Publishing ratings for past seasons (TASK-100): this endpoint serves whatever weeks are stored.
- Season Outlook, SOR, résumé and unit columns (M9, M18, M20); SP+ and FPI comparison columns (M10).
- Storing any rank, record or SOS (hard rule 1).

## Files likely touched

- `python/api/src/api/rankings.py` — new
- `python/api/src/api/main.py` — the route
- `python/api/src/api/slate.py` — only if a helper must be shared
- `python/api/tests/test_api_rankings.py` — new
- `web/lib/api-types.ts` — regenerated (`pnpm api:types`)
- `docs/decisions.md`, `docs/02-architecture.md` › Components › 2

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_rankings.py`; `web/lib/api-types.test.ts` passes on the regenerated types.
- Manual: call `/api/py/rankings` on the seeded DB for weeks 6 and 5 → expected: Ohio State 1st then 2nd, with Texas the other way round.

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
