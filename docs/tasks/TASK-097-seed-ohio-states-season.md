---
id: TASK-097
title: Seed Ohio State's season in the fixture
status: Ready
depends_on: []
size: M
model: sonnet
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
---

# TASK-097 — Seed Ohio State's season in the fixture

## Goal

The test database holds Ohio State's 2026 season as the design draws it: five finished games with their lines and pregame predictions, this week's live game and next week's trip to Penn State. The Rankings and Team screens can then be built and tested on a team with a real record.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.3 (the fixture half; TASK-101 is the endpoint). Split out because it changes data that other tests read, and Rankings (TASK-098, TASK-099) needs it before the Team page does.
- *From TASK-016 (PR #52):* the fixture lacks Ohio State's weeks 1–7 lines (sample-data § 6). `docs/02-architecture.md` › Seed data already claims them, and Ohio State's only seeded game is `2026-w6-pur-osu`.
- *From TASK-040 (PR #105):* final games give the teams that played them a `team_schedule_strength` entering week 6. The five new games change Ohio State's and its opponents' SOS, so SOS ranks still won't match sample-data § 4. No test may expect them to.
- Source values: `design/sample-data.md` § 6 (schedule, lines, results, returning production 58%, talent rank 2) and `design/handoff/designs/rankings-data.js` (`osu`: overall, offense and defense by week, which sum to the overall rating already seeded).
- Fixture code: `python/engine/src/engine/fixture.py` (`_seed_week`, `_seed_models`, `_seed_history`), `python/db/seeds/fixture/contest_history.json` (the closest pattern: finished games with lines, plus predictions attached to the weekly scheduled runs). `generate_picks.py` and `generate_filler.py` keep Akron, Ohio, Rutgers, Minnesota and Washington free of invented games for this (`OSU_OPPONENTS`).
- Architecture: `docs/02-architecture.md` › Testing strategy › Seed data. Decisions: D-089 (test DB only), D-140 (pick rows), D-149 (the weekly job predicts only the coming week).
- **No prediction for week 7.** Production predicts a game only in its own week's run, so the fixture's Penn State game has a market line and no prediction, although § 6 shows "OSU −4.1". Week 11 (Oregon) is left out for the same reason: it would have neither.
- **Side effects to expect:** a week 7 game adds a week to `/slate`'s `weeks` (`python/api/tests/test_api_slate.py` lists 1–6), gives the shell a coming week at clocks after week 6's last kickoff, and may become the newest week in the Picks stepper (TASK-093).
- Ratings are insert-only and the seed uses `ON CONFLICT DO NOTHING`, so an already seeded local test DB won't pick up new columns on old rating rows. The plan says how a local DB gets them (`_check_units` is the existing guard).

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given a freshly seeded test DB, Ohio State has five final games in weeks 1–5 (Akron, Ohio, @ Rutgers, @ Minnesota, Washington), each with the score and closing line of sample-data § 6 and a v1.0 prediction from that week's scheduled run finished before kickoff. Read against the closing line they give 5-0 straight up and 3-2 ATS.
- [ ] AC-2: Ohio State @ Penn State is seeded as a scheduled week 7 game on Sat 2026-10-17 with a market line of OSU −3.5 and no prediction.
- [ ] AC-3: Ohio State's `team_ratings` rows entering weeks 1–5 carry `off_rating` and `def_rating` from `rankings-data.js`, and each pair sums to that week's `rating`.
- [ ] AC-4: `team_seasons` holds Ohio State's `returning_ppa_pct` 0.58 and a `talent` value for enough FBS teams that ranking FBS teams by talent puts Ohio State 2nd.
- [ ] AC-5: The season record, the week 6 slate and the picks are unchanged: `model_record`'s totals, "54 games" and "9 picks", and the shell's `lines_updated_at` are the same before and after. Running `db:seed` twice inserts nothing the second time.
- [ ] AC-6: `pnpm test` and `pnpm test:e2e` pass. Any existing expectation that had to change is listed in the PR with its reason (the `weeks` list gaining week 7 is one).

## Out of scope

- Games for the other top-ten teams: their fixture records stay whatever their seeded games give.
- Making SOS ranks match sample-data § 4.
- Any API or UI change.
- Season simulations and "Path to the playoff" data (M9).

## Files likely touched

- `python/db/seeds/fixture/ohio_state.json` — new: games, lines, predictions, unit splits, talent and returning production
- `python/engine/src/engine/fixture.py` — load it; `team_seasons` columns
- `python/engine/tests/test_fixture_seed.py` — AC-1 to AC-5
- `python/api/tests/test_api_slate.py`, `web/e2e/this-week.spec.ts` — the weeks list, if it is asserted there
- `docs/02-architecture.md` › Seed data — the rows this changes

## Verification

- Automated: `uv --directory python run pytest engine/tests/test_fixture_seed.py`, then `pnpm test` and `pnpm test:e2e`.
- Manual: recreate the local test DB, run `pnpm db:migrate:test` and `pnpm db:seed` twice → expected: the second run reports nothing inserted.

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
