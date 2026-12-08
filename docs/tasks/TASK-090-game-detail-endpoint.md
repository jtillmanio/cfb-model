---
id: TASK-090
title: Build the /games/{id} endpoint
status: Review
depends_on: []
size: M
model: opus
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: ddbbebb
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

- [x] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/games/{id}` for Texas vs Oklahoma returns both teams (with rank, record, logo and colour), kickoff, venue (Cotton Bowl, neutral site), and The Number: market current −6.5 and opening −7 (home Texas), model line (pred margin −1.3 from Texas' side), edge 5.2 to OU, tier A, cover and win probabilities, and the pick (OU +6.5, Mon 9:40 AM, now +6.5, CLV 0.0 so far). The edge, side, cover and win numbers equal what `/slate` returns for the same game.
- [x] AC-2: The response lists every line snapshot captured by the clock, oldest first (one per pull, priced as `game_market` prices them), and the game's prediction history and pick history for the shown version, oldest first, with pass rows marked as passes.
- [x] AC-3: Drivers come back in D-139's form with each side's team resolved for the UI to name, summing to the prediction's margin within 0.05, with no special-teams entry. The distribution returns its kind (`normal` for v1), σ 13.8, points on whole-number margins from `engine.core`, and at the current line the probability that the away team wins, that the home team wins without covering, and that it covers (plus push). These add up to 1, and the side the pick likes has the cover probability The Number shows.
- [x] AC-4: Unit matchup returns, for each v1.0 input, each team's offense and defense as a percentile among the FBS teams rated entering the week in the same run, from `team_ratings.components`. A test checks Texas' pass offense and Oklahoma's pass defense against a direct ranking of the fixture's components.
- [x] AC-5: States: Furman @ Clemson returns null market fields, no edge and no pick, with the model line and Furman marked FCS. Michigan @ Northwestern returns its edge with no pick. Purdue @ Ohio State returns `in_progress` with its score, period and clock (Q3 9:12), marked frozen at kickoff. UNLV @ Boise State returns `final` with 24–31, its pick's result and CLV against the close. A past-season game returns only its opening and closing lines (D-163). An unknown id returns 404.
- [x] AC-6: The endpoint runs at most 6 queries in one wave on the seeded DB (a test counts them), rejects a missing or bad JWT, and `web/lib/api-types.ts` is regenerated (the drift check passes). Every existing pytest still passes on the reseeded fixture.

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

- TASK-091's Lighthouse route needs a large Game Detail instance: NC State @ Michigan State (`2026-w6-ncst-msu`) carries the long line and pick history (approved at plan) → docs/tasks/TASK-091-game-detail-number-and-line-movement.md § Context
- The Game Detail header in the design shows an ATS record beside the straight-up record; `/games/{id}` serves only W-L (approved at plan) → docs/tasks/TASK-091-game-detail-number-and-line-movement.md § Context
- TASK-092 draws the distribution, drivers and unit matchup from this response: its outcome split is from the favourite's side and its curve is centred on the displayed margin, which the board's 46/17/37 bar and the task's Context don't say → docs/tasks/TASK-092-game-detail-drivers-distribution-matchup.md § Context
- Candidate decision: how `/games/{id}` serves Game Detail (one wave of 6, frozen at kickoff, past-season rule, records on read, distribution centred on the displayed margin and split by favourite, percentile with ties counted half) → docs/decisions.md § D-192
- AC-1 ("home Texas"), AC-3 (the split from the home side) and AC-5 (UNLV @ Boise State's pick) don't match the fixture or the endpoint as built; the spec review recommends rewording, which is the owner's call → docs/owner-checklist.md § Approvals
- Each team's record reads the season's games with no `(season, team)` index on `games` (2 index scans on `season`, pinned by `test_the_records_are_read_for_the_games_season_alone`) → not tracked: accepted as is by the schema review (R1); D-192's "revisit when" names it
- Schema R2: the docstring said "before the cutoff" where both prediction filters use `<=` → not tracked: done in this PR (7d82847)

## Plan

Approved 2026-12-08 at the plan gate (attended), with the owner's choice of centring the distribution on the displayed margin.

Steps:

1. `models.json`: Texas vs Oklahoma's drivers relabelled to D-139's form with the registry labels of v1.0's inputs: `Pass EPA/play: home offense vs away defense` +1.6, `…: away offense vs home defense` −3.8, `Rush EPA/play: …` +2.4 / −0.9; the board's Special teams −0.4 and Pace & other −0.2 become `Success rate: …` −0.4 / −0.2; `Home field` 0.0. Sum −1.3.
2. New `generate_detail.py` → `week6_detail.json` (fixed seed, never edited by hand): (a) `units` for every FBS team rated entering week 6 (114): `off`, `def` and `components` per v1.0 input summing to them, the top 10's `off`/`def` copied from `models.json` (asserted), the rest split from the week-6 rating (off + def = rating); (b) the large instance: NC State @ Michigan State (`2026-w6-ncst-msu`, still to play at the fixture time) gets ~18 more pulls between its Sunday and Thursday pulls, and ~6 pick-history rows (pick, pass, …) from `engine.core.pick` at its pulls, the newest a pass, so "9 picks", the record and its current line don't move.
3. `fixture.py`: week-6 `off`/`def`/`components` from `week6_detail.json`; the large instance's pulls and picks; `FixtureDrift` when a seeded DB's drivers or components differ from the files (as the spec and metrics checks do).
4. `slate.py`: export `rules_for`, `distribution`, `market_out`, `model_out`, `pick_out`, `team_out`, `cover_out` (the `_` helpers renamed, no behaviour change).
5. `game.py`: one wave of 6 (`shell`, `game`, `lines`, `predictions`, `picks`, `units`). The Number through `best_lines.quote` (so edge, side, cover equal `/slate`'s) with its tier; frozen at kickoff (the newest prediction from a run finished before the cutoff, the line at kickoff, `frozen_at`); past-season (D-163: final, in a week before the coming week, or no coming week) → open and close only; team W-L from final games before this one; drivers parsed into input id and offense/defense sides with team ids; distribution (run's `EmpiricalMargin`, else `NormalMargin(σ)`), whole-number points from `prob_below` differences, centred on the displayed margin (`blended_margin(pred, line, k × k_d)`, = pred under v1.0), outcomes split by favourite; unit percentiles ((below + ½·tied) / n × 100) among the run's FBS teams' components. 404 for an unknown or non-CFB game.
6. `main.py`: `GET /games/{game_id}`; regenerate `web/lib/api-types.ts`.
7. `docs/02-architecture.md` › Testing strategy › Seed data: the drivers, components and large instance as built.

**Files:** `python/api/src/api/game.py` (new), `slate.py`, `main.py`, `python/api/tests/test_api_game.py` (new), `python/db/seeds/fixture/models.json`, `generate_detail.py` (new, not in Files likely touched), `week6_detail.json` (new), `python/engine/src/engine/fixture.py`, a fixture test in `python/db/tests/test_model_schema.py`, `web/lib/api-types.ts`, `docs/02-architecture.md`.

**Test strategy:** `test_api_game.py`: AC-1 Texas vs Oklahoma's Number, teams, venue and pick, and equality with `slate.load` at the same clock; AC-2 snapshots, prediction and pick history oldest first (Texas vs Oklahoma, and the large instance's passes); AC-3 drivers' form, sides, sum, no special teams; distribution kind, σ, points, outcomes summing to 1 and the liked side's cover = The Number's; AC-4 Texas pass offense and Oklahoma pass defense against a direct ranking of the fixture's components; AC-5 Furman @ Clemson, Michigan @ Northwestern, Purdue @ Ohio State, UNLV @ Boise State, a weeks 1–5 final, 404; AC-6 query count ≤ 6 in one wave, missing/bad JWT, the drift check (`pnpm test`), the full pytest suite. Fixture test: each week-6 FBS rating's components sum to its `off`/`def`, which sum to its rating.

**Revisions after approval:** (1) step 4 dropped: `contest.py` and `picks.py` already call `slate`'s `_` helpers (`slate._rules`, `_team`, `_distribution`), so `game.py` does the same and `slate.py` is unchanged (fewer files, no behaviour change). (2) AC-5 SPEC GAP, answered by the owner (2026-12-08): sample-data § 1 gives UNLV @ Boise State no pick ("UNLV covered; no pick"), so the check is split: UNLV @ Boise State's final score and cover with no pick, and a final game's graded pick and CLV on Tulane @ Memphis.

**Risks:** tests counting every `pick_outcomes` row may move with the large instance's superseded picks; the local test DB needs a rebuild (drop and recreate its schema, migrate, seed).

## Review log

_Filled by /implement-task. One line per round._

- Verify R1 FAIL(2: CRLF in docs broke `web/lib/perf.test.ts`'s markers; `test_picks_schema` counted the large instance's picks) → R2 PASS (e3552d7, 68073b3) → R3 PASS (9a752bd, after the schema R1 fixes) → R4 PASS (7d82847: pytest 1315, Vitest 776 + 21, e2e 149 passed)
- Audit R1 PASS
- Spec R1 APPROVE (AC-1, AC-3, AC-5 wording flagged for the owner; AC-5 SPEC GAP answered by the owner: split)
- Schema R1 APPROVE (5 MINORs: post-kickoff runs in the prediction history, lines docstring, EXPLAIN tests for lines and records, `_check_units` season, `_seed_history` sport; fixed in 9a752bd) → R2 APPROVE (2 MINORs: no test failing without the history filter, the docstring's `<=` wording; fixed in 7d82847)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 4
- Review rounds: 2
- First-pass AC FAILs: 0 (one SPEC GAP, AC-5)
- Plan revisions after approval: 2
