---
id: TASK-106
title: Serve and save settings, and use the default contest
status: Ready
depends_on: [TASK-105]
size: M
model: opus
autonomy: attended
ui: false
plan_status: none
planned_at_commit:
---

# TASK-106 — Serve and save settings, and use the default contest

## Goal

The app can read and save your theme, time zone and default contest, and the contest you chose as default is the one Contest, Picks and This Week use.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.8, part 1 of 3. The stub is over the size limit once "kickoff times render in the chosen zone everywhere" is counted, so it's split: this API, the Settings screen (TASK-107) and the time zone everywhere (TASK-108).
- Product: `docs/01-product.md` › F-45. Screen: S-13. Data model: `user_settings` as TASK-105 lands it.
- Decisions: D-156 (every response carries `shell`, one statement), D-170 (`users` upserted on the first write), D-172 (the import's zone), D-175 and D-190 (your first live contest is the default "until `user_settings`"; D-190's revisit note: the default isn't filtered by season or sport).
- **Where the default is decided today:** `python/api/src/api/contest.py` (the `mine` CTE, for `/contest`) and `best_lines.py` (`CONTEST`, for `/slate` and `/picks`). Both take the lowest live id.
- **Time zone for the paste:** `python/api/src/api/contest_import.py:48` hard-codes America/New_York "until user_settings". Splash prints kickoff times with no zone, so the parser needs yours.
- **Pattern to copy:** the Contest page's writes (`main.connection`, `users.upsert_user`, a write that commits before it responds) and `contest.py`'s standing and record reads for "You 12-8 · 3rd of 14".
- Open questions for the plan:
  1. How pages learn your theme and zone: in the `shell` block (recommended: every page already has it, with no extra query), or only on `/settings`.
  2. NULL means "this device's zone", which the API can't know when it reads a paste. Recommended: treat NULL as Eastern there.
  3. `docs/owner-checklist.md` › Approvals has an unticked item from TASK-087: `BestContestOut` could carry the contest's `platform`, so Best lines stops guessing "Splash" from the name. It fits here, but only if the owner approves it.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the seeded DB, `GET /api/py/settings` returns theme `dark`, time zone `America/New_York`, the default contest, the `shell` block, and your live contests, each with platform, rules, season record (12-8) and standing (3rd of 14). A user with no row gets the defaults, and the read writes nothing.
- [ ] AC-2: Saving one setting changes only that one and a second read returns it; sending `time_zone: null` stores NULL. A user with no `users` row gets both rows in one transaction.
- [ ] AC-3: An unknown theme or a zone that isn't an IANA name returns 422. A default contest that isn't yours, or is deleted, returns 404. Nothing is saved in either case, and every route returns 401 without the JWT.
- [ ] AC-4: Given two live contests with the second as default, `/contest` with no id opens the second, and the best lines on `/slate` and `/picks` use its lines. With no default, or a deleted one, all three use your first live contest as today.
- [ ] AC-5: The contest import reads times in the saved zone: the same page pasted with `America/Chicago` and with `America/New_York` gives kickoffs one hour apart.
- [ ] AC-6: No screen endpoint goes over its 6-query budget, and every response still builds when the caller has no settings row.

## Out of scope

- The Settings screen and applying the theme (TASK-107).
- Showing kickoffs in the chosen zone (TASK-108).
- Adding, editing or deleting a contest (not designed; the owner uses `engine contest add`).
- Alert settings (M11).

## Files likely touched

- `python/api/src/api/settings.py` — new; `main.py`
- `python/api/src/api/contest.py`, `best_lines.py`, `contest_import.py`, `shell.py`
- `python/api/tests/test_api_settings.py` — new; `test_api_contest.py`, `test_api_contest_import.py`, `test_api_picks.py`, `test_api_slate.py`, `test_api_shell.py`
- `web/lib/api-types.ts` — regenerated; `web/lib/*-fixture.ts` if `shell` gains fields
- `docs/decisions.md`, `docs/02-architecture.md` › Components › 2

## Verification

- Automated: `uv --directory python run pytest api/tests`.
- Manual: save a zone and a default contest through the test client, then read them back → expected: both returned, everything else unchanged.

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
