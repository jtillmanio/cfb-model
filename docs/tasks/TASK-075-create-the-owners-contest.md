---
id: TASK-075
title: Create the owner's contest in production
status: Review
depends_on: [TASK-070]
size: S
model: sonnet
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: cb8d856
---

# TASK-075 — Create the owner's contest in production

## Goal

The owner can create their Splash contest in the production database, so the contest import and the Contest page have a contest to work on.

## Context

- *From TASK-070 (PR #161):* production starts with no `users` row and no `contests` row. Nothing creates a contest: "Add contest" isn't designed and M8.8's Settings › Contests is read-only. Every import route 404s until one exists (the routes act only on the caller's own live contest, D-172). The fixture creates the test DB's contest (`engine/fixture.py` `_seed_contest`). The owner approved this as a new task at TASK-070's plan gate (2026-11-15).
- Data model: `docs/03-data-model.md` › Your data › `users`, `contests` (UQ `(user_id, name)` WHERE `deleted_at IS NULL`; `rules` a validated `ContestRules`).
- Decisions: D-170 (`users.github_id` is the token's `sub`; no migration seeds the real account), D-113 (`SPLASH_PRESET` in `engine/core/contest_rules.py`), D-089, D-015 (only workflows touch production; Claude never runs anything against it).
- The owner's GitHub id is the `sub` the API token carries. It must not be committed (D-170's reason: a personal id in git).
- Open question for the plan: does the command run from the owner's machine against production (as `engine ingest nflverse --target …` does for dev and test, but production is release-workflow only), or as a manual `workflow_dispatch` job with the id as an input? Either way Claude only builds it; the owner runs it.
- *From TASK-072 (PR #169):* until the owner's contest exists, `/contest` shows "No contest yet" (`GET /api/py/contest` is a 404). That state isn't on the boards; its copy says nothing about how to add a contest, since only this task's command can. Once the contest is created, the page serves it as the default (the owner's first live contest, D-175) and opens on "Paste from Splash" for the coming week.

## Acceptance criteria

- [x] AC-1: `engine contest add --github-id <id> --name "Splash work league" --platform splash --season 2026 --target test` upserts the `users` row by `github_id` and inserts one live contest with `SPLASH_PRESET`'s rules. Run again, it inserts nothing and says the contest exists (test).
- [x] AC-2: The rules stored validate as `ContestRules` and equal `SPLASH_PRESET` (test).
- [x] AC-3: The command refuses a `--github-id` that isn't a positive integer, and no GitHub id appears in any committed file (test, plus a grep in review).
- [x] AC-4: The way the owner runs it against production is written in the **Owner checklist** under Actions, with the exact command or workflow, and the plan's choice is recorded in a decision.

## Out of scope

- An "Add contest" screen or API route (not designed).
- Editing or deleting a contest (Settings › Contests is read-only, M8.8).
- More than one user.

## Files likely touched

- `python/engine/src/engine/cli.py` — the `contest add` command
- `python/engine/src/engine/contests.py` (or similar) — the upserts
- `python/engine/tests/test_contest_add.py` — AC-1 to AC-3
- `docs/owner-checklist.md` — the production step
- `docs/decisions.md` — how it reaches production

## Verification

- Automated: `uv --directory python run pytest engine/tests/test_contest_add.py`
- Manual: on the test DB, run the command twice → expected: one contest, the second run reports it exists.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- Data model › `users` says production's user row comes from the contest API's first write, but every contest route needs a contest first; it should name `engine contest add` (a planning-doc edit found after the plan gate, so queued for the owner's approval) → docs/owner-checklist.md § Approvals
- Three EXPLAIN-plan tests (`test_contest_views.py::test_one_contest_reads_without_a_full_scan[contest_results|contest_record]`, `test_api_contest.py::test_the_record_is_read_for_the_contest_alone`) fail on the shared test DB, on `main`'s code too → not tracked: already tracked in TASK-080 § Context
- Candidate decision: the owner creates the production contest from their machine with `--target live --env-file`, not a workflow → docs/decisions.md § D-183
- The owner runs `engine contest add` against production once → docs/owner-checklist.md § Actions

## Plan

_Approved 2026-12-01 (the owner approved the plan with all its recommendations when starting the task)._

**Production route (the open question):** the owner runs the command from their own machine with `--target live --env-file ..\.env.live`, as README's `python -m db migrate --target live --env-file ..\.env.live` already does (D-015's explicit-flag path). Not a `workflow_dispatch` job: the id would sit in the run's inputs and logs, a one-time action doesn't need a workflow, and the "Changed workflow run on the branch" gate would have to write to production. Recorded as a decision.

1. `python/engine/src/engine/contests.py` (new): `add_contest(conn, *, github_id, name, platform, season) -> (contest_id, created)`. Refuses a github id that isn't a positive integer (`ValueError`), upserts `users` by `github_id`, inserts the contest with the platform's preset (`splash` → `SPLASH_PRESET`) `ON CONFLICT (user_id, name) WHERE deleted_at IS NULL DO NOTHING`, then reads its id.
2. `python/engine/src/engine/cli.py`: `engine contest add --github-id N --name … --platform splash --season N --target {test,dev,live} [--env-file PATH]`. `--github-id` is parsed as a positive integer (exit 2 before any connection). test/dev: `direct_url`, refused under `LIVE=true`. live: `live_url(--env-file)`. `--env-file` only with `--target live`. Prints that the contest was created, or that it exists and nothing was written.
3. `docs/decisions.md`: a row for the production route and the command.
4. `docs/owner-checklist.md` › Actions: the exact command, where the id comes from (`gh api user --jq .id`, equal to Vercel's `AUTH_ALLOWED_GITHUB_ID`), the prerequisite (production migrated past `0007`), and the check (`/contest` no longer says "No contest yet").

**Files:** `engine/contests.py` (new), `engine/cli.py`, `engine/tests/test_contest_add.py` (new), `docs/owner-checklist.md`, `docs/decisions.md`, this task file.

**Test strategy** (`python/engine/tests/test_contest_add.py`):
- AC-1: `test_contest_add_creates_the_user_and_contest_once`: the CLI twice on `--target test` with a unique id gives one user and one live contest, and the second run says it exists; its rows are deleted afterwards.
- AC-2: `test_the_stored_rules_are_the_splash_preset`: `ContestRules.model_validate(rules) == SPLASH_PRESET`.
- AC-3: `test_a_github_id_that_is_not_a_positive_integer_is_refused` (`abc`, `0`, `-5`, `1.5`, `12abc`: exit 2, nothing written) and `test_add_contest_refuses_a_non_positive_id`; plus a review grep that no tracked file holds `.env.local`'s `AUTH_ALLOWED_GITHUB_ID` value.
- Guards: `--env-file` without live is a usage error; live without `PRODUCTION_DATABASE_URL_UNPOOLED` exits 2.
- AC-4: manual (the checklist item and the decision row; spec review).

**Risks:** the CLI test commits to the test DB, so it uses a unique id and cleans up its own rows. Size S: no schema change, no UI.

**Follow-ups:** none found at planning.

## Review log

Verify R1 FAIL(3, pre-existing: the same EXPLAIN-plan tests fail on main against the shared test DB, TASK-080; CI is the check) | Audit R1 PASS | Spec R1 CHANGES (data-model follow-up lacked a traceable approval: reverted and queued in Owner checklist › Approvals) → R2 APPROVE

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 1 (its only failures pre-exist on main)
- Review rounds: 2
- First-pass AC FAILs: 0
- Plan revisions after approval: 0
