---
id: TASK-105
title: Add the user_settings table
status: Ready
depends_on: []
size: M
model: opus
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
---

# TASK-105 — Add the user_settings table

## Goal

The database can remember one user's theme, time zone and default contest, so Settings has somewhere to save them.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.7. Size M, not the stub's S: a migration touches more than four files here.
- **Schema change: stop and ask.** The table is proposed in `docs/03-data-model.md` › Proposed additions from the design handoff and isn't approved. The plan gate is where the owner approves the exact columns.
- Product: `docs/01-product.md` › F-45.
- Decisions: D-033 (soft delete for user rows with history), D-034 (per-user data in its own table), D-082 and M11.1 (alert delivery becomes a column here later), D-089 (fixture), D-095 (theme `dark|light|system`), D-170 (`users`, and the composite key that holds a row to the user's own contest).
- Rules: `.claude/rules/database.md`. The current head is `0009_game_clock`.
- **Pattern to copy:** `python/db/migrations/versions/0007_contests.py` and its models in `python/db/src/db/models.py`; `python/db/tests/test_contest_schema.py`.
- Proposed shape for the gate:
  - one row per `user_id` (primary key, foreign key to `users`);
  - `theme`, not null, default `dark`, checked against the three values;
  - `time_zone`, nullable: an IANA name, or NULL for "use this device's time zone";
  - `default_contest_id`, nullable, with a foreign key on `(default_contest_id, user_id)` to `contests (id, user_id)`, so it can only be your own contest;
  - `updated_at`. The row is updated in place: a preference has no history worth keeping.
- Open questions for the plan: a contest is soft-deleted, so a default can point at a deleted one (recommended: readers ignore it and fall back to your first live contest); and whether the database or the API validates zone names (recommended: the API, since Postgres' list changes between versions).

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: After `pnpm db:migrate:test`, `user_settings` exists with the columns approved at the plan gate, `pnpm db:check` reports one head and no model differences, and the migration runs up → down → up.
- [ ] AC-2: The database refuses a second row for a user, a theme outside `dark`, `light` and `system`, and a default contest that belongs to another user (one test each).
- [ ] AC-3: A row inserted with only `user_id` reads theme `dark`, `time_zone` NULL and `default_contest_id` NULL.
- [ ] AC-4: The seeded DB has one row for user 4242: `dark`, `America/New_York`, and the "Splash work league" contest. Seeding twice leaves one row.
- [ ] AC-5: `docs/03-data-model.md` describes the table under Your data and no longer lists it as proposed.

## Out of scope

- Reading or writing settings through the API (TASK-106) or showing them (TASK-107).
- Alert delivery, alert rules and the watchlist (M11.1).
- Running the migration on dev or production.

## Files likely touched

- `python/db/migrations/versions/0010_user_settings.py` — new
- `python/db/src/db/models.py`
- `python/db/tests/test_user_settings_schema.py` — new
- `python/db/seeds/fixture/contest.json`, `python/engine/src/engine/fixture.py`, `python/engine/tests/test_fixture_seed.py`
- `docs/03-data-model.md`, `docs/02-architecture.md` › Seed data, `docs/decisions.md`

## Verification

- Automated: `pnpm db:migrate:test`, `pnpm db:check`, `uv --directory python run pytest db/tests/test_user_settings_schema.py engine/tests/test_fixture_seed.py`.
- Manual: none beyond the schema review.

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
