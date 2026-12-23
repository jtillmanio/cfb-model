---
id: TASK-101
title: Build the /teams/{id} endpoint
status: Ready
depends_on: [TASK-097]
size: M
model: opus
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
---

# TASK-101 — Build the /teams/{id} endpoint

## Goal

One API call returns everything the Team page draws: the team's record and ratings, how its rating moved over the season, every game with its lines and result, its unit percentiles, and where it started.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.3 (the fixture half is TASK-097). Attended and on Opus, unlike the stub, for the same reason as TASK-090.
- Product: `docs/01-product.md` › F-18. Screen: S-06.
- Architecture: `docs/02-architecture.md` › Components › 2, › Non-functional requirements (≤ 6 queries, one wave).
- Data model: `docs/03-data-model.md` › Reference (`team_seasons.talent`, `returning_ppa_pct`), › Models & outputs (`team_ratings.components`, `prior_weight`), › Views.
- Decisions: D-117 and D-139 (units), D-136 (views), D-142 (grading), D-149 (only the coming week is predicted), D-156 (shell), D-158, D-192 (frozen at kickoff; unit percentiles among the run's FBS teams).
- **Pattern to copy:** `python/api/src/api/game.py` (`_record`, `UNITS_SQL`, the frozen-at-kickoff rule) and `slate.py`'s `_market`, `_model` and `_pick`, so a game reads the same here as on This Week and Game Detail.
- **ATS** follows the domain rule: `margin + spread_home > 0` means home covered, against the closing line, pushes counted apart, and a game with no line counted in neither. TASK-094 builds the same rule for Game Detail: whichever lands second reuses the first's code.
- **Preseason parts aren't stored.** The preseason board (`App States Desktop.dc.html`, `frame="team"`) shows how much last season, returning production and talent each contribute, but no table holds them (M21.1 adds them). This endpoint returns the prior rating, its remaining weight, returning production and the talent rank only.
- **Later weeks have no model line** (D-149). The board's "the model already has a number for every game" isn't true of the pipeline, so the field is null.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/teams/{id}` for Ohio State returns rank 1 (up 1), 5-0, ATS 3-2, rating +27.4, its offense and defense with their ranks among the week's FBS teams, and the SOS rank `team_schedule_strength` gives.
- [ ] AC-2: The schedule lists all seven seeded games in order, each with market, model line, edge, side, tier, win probability, status, score, result and ATS result, from Ohio State's side. Week 2 is OSU −32.5, OSU −30.8, W 38-13, not covered. Week 6 is live with its pick. Week 7 has a line and a null model.
- [ ] AC-3: The trajectory has one point per week rated so far (overall, offense, defense) and the prior: +24.0 entering week 1 and +27.4 entering week 6. It also returns the prior's remaining weight, returning production 58% and talent rank 2nd.
- [ ] AC-4: The unit profile gives each of the version's inputs a percentile for offense and for defense, higher always better, equal to `/games/{id}`'s units for the same team and week.
- [ ] AC-5: Furman (FCS) returns its games against FBS teams, with null rating, rank, trajectory and units. An FBS team with no games played returns its prior and only its week 1 trajectory point. An unknown id returns 404, and a request without the JWT 401.
- [ ] AC-6: A final game's market is its closing line and its model line is the newest prediction from before kickoff; adding a later run or a later line doesn't change them. The endpoint uses at most 6 queries in one wave, with an `EXPLAIN` test that one team's games aren't found by scanning `line_snapshots` or `predictions`.

## Out of scope

- The Team page (TASK-102).
- "Path to the playoff" (F-20 and F-22, M9 and M15), including swing games.
- Team stats, résumé, model profile and season history (M18, M20, M21).
- Computing a model line for games beyond the coming week.

## Files likely touched

- `python/api/src/api/team.py` — new
- `python/api/src/api/main.py` — the route, beside `/teams`
- `python/api/src/api/game.py`, `slate.py` — only to share helpers
- `python/api/tests/test_api_team.py` — new
- `web/lib/api-types.ts` — regenerated
- `docs/decisions.md`, `docs/02-architecture.md` › Components › 2

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_team.py api/tests/test_api_game.py`.
- Manual: call it for Ohio State and Furman on the seeded DB → expected: AC-1's header values, then Furman's one game with no rating.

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
