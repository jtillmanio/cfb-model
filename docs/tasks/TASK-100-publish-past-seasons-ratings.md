---
id: TASK-100
title: Publish past seasons' ratings for the time machine
status: Ready
depends_on: []
size: M
model: opus
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
---

# TASK-100 — Publish past seasons' ratings for the time machine

## Goal

The Rankings time machine has something to show in production: ratings entering every week of the past seasons, each fit only on games finished before that week.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.9, added when M8 was converted (2026-12-23). F-19 (MVP) promises "any season and week since 2014", and `docs/01-product.md` says it "falls out of the backtest", but nothing writes it:
  - the backtest writes files under `backtests/`, not `team_ratings`;
  - `engine rate` publishes one week, to the dev or test database only (`python/engine/src/engine/cli.py`);
  - the weekly job rates only the coming week, so v1.1 has nothing before its first run in November 2026 (D-165).
- Product: F-17, F-19. Model: `docs/04-model.md` § 9.1 (seasons) and § 9.2 (leakage rules).
- Data model: `docs/03-data-model.md` › Models & outputs, › Sizing sanity check (13 seasons of ratings was planned for).
- Decisions: D-076 and D-144 (the holdout stays closed; v1.1 has no holdout run), D-127 (`as_of`), D-134 (a season's settings come from a backtest's `choices`), D-136 (`fit_week` and how a run is written), D-161 (postseason rounds), D-189 and `engine publish-backtest` (the pattern for a command the owner runs on production).
- **Pattern to copy:** `python/engine/src/engine/publish/models.py` (`fit_week`, `write`, `settings`) for the fit, `publish/backtest.py` for the production guards and "already published, nothing written".
- Hard rules 2 and 4: insert-only, and only data from before each week's first kickoff.
- **The owner runs it on production.** Claude never does; the PR adds the steps to `docs/owner-checklist.md`.
- Open questions for the plan:
  1. **Seasons.** 2014 has no earlier season for its prior and nothing tuned its settings, and 2015 may have none either. Which seasons can be rated honestly, and does F-19's "since 2014" become that first season?
  2. **Holdout.** Do 2024–2025 ratings need settings from a holdout run, or can they use the settings the 2026 run chose? Publishing ratings must not score the holdout.
  3. **Ratings only, or predictions too?** Predictions would fill the model line for past games, but they are written after the fact, so This Week would show edges for weeks the model never ran live. Recommended: ratings only.
  4. **2026 before v1.1's first run:** fill those weeks in as well?

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the test lake fixture and a backtest `run.json` with settings for a season, the command inserts one succeeded `adhoc` run per week of that season with its ratings, and `latest_team_ratings` returns them. Each week's ratings equal what `engine rate` publishes for the same spec, settings and week.
- [ ] AC-2: Changing the result of a game that kicked off in or after week N leaves the published week N ratings unchanged, and the command asserts the point-in-time rule before writing.
- [ ] AC-3: Running it again writes nothing for weeks that already have a succeeded run and says so. A run stopped partway keeps its finished weeks, and the next run continues from there.
- [ ] AC-4: A season the settings file doesn't cover, or a spec whose hash differs from the file's, is refused with exit code 2 and nothing written. Production is refused without the explicit guards `publish-backtest` requires.
- [ ] AC-5: Publishing past weeks changes nothing the app shows for the current season: the shown version, its record, its picks and this week's slate are the same before and after (test).
- [ ] AC-6: `docs/owner-checklist.md` has the exact production steps, their expected output, the run time and row count measured on the dev database, and a check: `/rankings` for a 2019 week lists FBS teams. `docs/model-guide.md` explains what these ratings are.

## Out of scope

- Hindsight (season-final) ratings: a separate kind that predictions never read (M12).
- Backfilled picks or a graded record for past seasons.
- Seasons before CFBD's advanced stats (M12.5).
- Running the command on production.

## Files likely touched

- `python/engine/src/engine/publish/models.py` — publish a range of weeks
- `python/engine/src/engine/cli.py` — the command
- `python/engine/tests/test_publish_models.py` or a new `test_publish_history.py`
- `docs/owner-checklist.md`, `docs/model-guide.md`, `docs/COMMANDS.md`, `docs/decisions.md`, `docs/01-product.md` (F-19, if the first season changes)

## Verification

- Automated: `uv --directory python run pytest engine/tests/test_publish_models.py engine/tests/test_leakage.py` and the new tests.
- Manual: run it against the dev database for one past season, twice → expected: every week inserted, then nothing written.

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
