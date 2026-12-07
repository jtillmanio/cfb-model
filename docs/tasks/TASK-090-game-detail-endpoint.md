---
id: TASK-090
title: Build the /games/{id} endpoint
status: Ready
depends_on: []
size: M
model: opus
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
---

# TASK-090 — Build the /games/{id} endpoint

## Goal

One API call returns everything Game Detail shows for a game: The Number (market open and current, model line, edge, cover and win probability, tier and the pick), every line snapshot, the prediction and pick history, the drivers that add up to the model's margin, the margin distribution split into outcomes, and how each team's offense matches up with the other's defense, unit by unit.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.6. The stub said `unattended`. This file is `attended` on `opus` because it extends the fixture (below) and evaluates the margin distribution through `engine.core`.
- Screen served: S-03 Game Detail (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 2. Game Detail). Data shape the boards draw: `design/handoff/designs/game-detail-data.js`. States: `Game Detail States.dc.html` (`game` texou / furclem / minw, `status` upcoming / live / final); `Pass C1 - Slate Contest Game.dc.html` C3a–j.
- Product: `docs/01-product.md` › Observable outcomes › F-05 AC-1 to AC-3, F-06 AC-2, F-10 AC-1.
- Architecture: `docs/02-architecture.md` › Components › 2 (`/games/{id}` is one of the screen endpoints), › Non-functional requirements (≤ 6 queries in one wave), › Testing strategy › Seed data (Texas vs Oklahoma: Sun −7 → Tue −6.5 → Thu −6 → Sat −6.5, plus Mon 9:40 AM −6.5 where the OU pick was made; its drivers and σ 13.8 per sample-data §2; Furman @ Clemson has no lines), › Performance checks (Game Detail gets a small and a large instance, and the large one is fixture data).
- Data model: `docs/03-data-model.md` › Models & outputs (`predictions.drivers`, `margin_sd`; `team_ratings.components` `{input id: {off, def}}`, D-117), › Views (`game_market`, `current_picks`, `pick_outcomes`, `latest_team_ratings`, `team_rankings`).
- Model: `docs/04-model.md` § 4, § 6 (engineering contract), § 10.2 (units in points).
- Decisions: D-053, D-117, D-139 (drivers: `Home field` and per input `<registry label>: home offense vs away defense` / `…: away offense vs home defense`, summing to `pred_margin`; the empirical distribution), D-140/D-132 (CLV sign), D-142, D-143, D-150, D-156, D-158 (`/slate`'s edge and cover, which this must equal), D-161/D-165 (each game's run is found by game), D-163 (when a game is "past season"), D-178/D-187 (`games.period` and `clock` for a game in progress).
- *From TASK-038 (PR #103):* evaluate the run's distribution with `EmpiricalMargin.from_params(fitted_params)`, falling back to `NormalMargin(margin_sd)` when it returns None (every v1 run: v1 keeps `normal`, D-139). Drivers are labelled home/away (`<input label>: home offense vs away defense`) for the UI to name, and there's no special-teams entry until M18.3 rates it.
- **Fixture gaps this task closes** (test DB only, D-089; TASK-055 extended the fixture the same way):
  - `models.json`'s Texas vs Oklahoma drivers use the board's labels ("Away pass offense vs home pass defense"), not D-139's form. Relabel them to the input registry's labels in D-139's form, keeping §2's points.
  - `ratings.units` gives each top-10 team's offense and defense only, with no per-input `components`, so no unit matchup can be computed. Add `components` (one entry per v1.0 input, summing to each team's `off` and `def`) for every FBS team rated entering week 6. Keep the existing `off`/`def` values, so `team_rankings` and its tests don't move.
  - A large Game Detail instance for Lighthouse: a game with long line and pick history. Use an existing game if one qualifies, else add one.
- **Frozen at kickoff.** Once a game has kicked off, The Number shows the pregame numbers: the last prediction and pick before kickoff (`current_picks` already freezes the pick) and the line at kickoff. The response says it's frozen and when.
- **Pattern to copy:** `python/api/src/api/slate.py` (its `_rules`, `_distribution`, `_market`, `_model`, `_pick` helpers; share them rather than copy them), `api/wave.py`; `python/api/tests/test_api_slate.py`.

## Acceptance criteria

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/games/{id}` for Texas vs Oklahoma returns both teams (with rank, record, logo and colour), kickoff, venue (Cotton Bowl, neutral site), and The Number: market current −6.5 and opening −7 (home Texas), model line (pred margin −1.3 from Texas' side), edge 5.2 to OU, tier A, cover and win probabilities, and the pick (OU +6.5, Mon 9:40 AM, now +6.5, CLV 0.0 so far). The edge, side, cover and win numbers equal what `/slate` returns for the same game.
- [ ] AC-2: The response lists every line snapshot captured by the clock, oldest first (one per pull, priced as `game_market` prices them), and the game's prediction history and pick history for the shown version, oldest first, with pass rows marked as passes.
- [ ] AC-3: Drivers come back in D-139's form with each side's team resolved for the UI to name, summing to the prediction's margin within 0.05, with no special-teams entry. The distribution returns its kind (`normal` for v1), σ 13.8, points on whole-number margins from `engine.core`, and at the current line the probability that the away team wins, that the home team wins without covering, and that it covers (plus push). These add up to 1, and the side the pick likes has the cover probability The Number shows.
- [ ] AC-4: Unit matchup returns, for each v1.0 input, each team's offense and defense as a percentile among the FBS teams rated entering the week in the same run, from `team_ratings.components`. A test checks Texas' pass offense and Oklahoma's pass defense against a direct ranking of the fixture's components.
- [ ] AC-5: States: Furman @ Clemson returns null market fields, no edge and no pick, with the model line and Furman marked FCS. Michigan @ Northwestern returns its edge with no pick. Purdue @ Ohio State returns `in_progress` with its score, period and clock (Q3 9:12), marked frozen at kickoff. UNLV @ Boise State returns `final` with 24–31, its pick's result and CLV against the close. A past-season game returns only its opening and closing lines (D-163). An unknown id returns 404.
- [ ] AC-6: The endpoint runs at most 6 queries in one wave on the seeded DB (a test counts them), rejects a missing or bad JWT, and `web/lib/api-types.ts` is regenerated (the drift check passes). Every existing pytest still passes on the reseeded fixture.

## Out of scope

- The Game Detail screen (TASK-091, TASK-092).
- Weather (F-08, M10), the star (F-14, M11), manual adjustments (F-13, M10), head-to-head history and recent form (not in M7).
- Totals (F-11).
- Showing another active version's line (F-59, M23).

## Files likely touched

- `python/api/src/api/game.py` — new: queries, response models, `load`
- `python/api/src/api/slate.py` — shared helpers moved out or exported (no behaviour change)
- `python/api/src/api/main.py` — the route
- `python/api/tests/test_api_game.py` — new: AC-1 to AC-6
- `python/db/seeds/fixture/models.json` (drivers, `components`), `python/engine/src/engine/fixture.py` (loads `components`, if it doesn't yet), and a fixture file for the large instance if needed
- `python/db/tests/test_model_schema.py` or `test_team_rankings.py` — only if the fixture change moves an expectation (it shouldn't)
- `web/lib/api-types.ts` — regenerated
- `docs/02-architecture.md` › Testing strategy › Seed data — the components and the large instance as built

## Verification

- Automated: `uv --directory python run pytest api/tests/test_api_game.py` passes; the whole pytest suite passes on the reseeded fixture; `pnpm test` passes the drift check.
- Manual: `pnpm db:seed`, then call `/api/py/games/<Texas vs Oklahoma id>` through the test client → expected: The Number as in AC-1, drivers summing to −1.3.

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
