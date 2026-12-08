---
id: TASK-093
title: Step Picks through weeks and filter Past weeks
status: Draft
depends_on: [TASK-086]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-093 — Step Picks through weeks and filter Past weeks

## Goal

Picks can be stepped back and forward through the season's weeks, and its filters narrow Past weeks the way they narrow this week's picks.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.9.
- *From TASK-086 (feat/086-picks-week-and-past-weeks), at plan:* `/picks` takes `season`, `season_type` and `week` and shows a static week label ("Week 6"); there is no picker, because the response carries no list of weeks. A stepper needs `GET /api/py/picks` to say which weeks exist (or have picks), which is an API change (`python/api/src/api/picks.py`, `web/lib/api-types.ts`).
- *From TASK-086, spec review:* `Picks Desktop.dc.html` draws the filter row on Past weeks as well, filtering each week's rows with it and ending each week with an "N of M picks match filters" footer. TASK-086 filters the Week tab only (`web/app/picks/picks-filters.tsx`, `web/lib/picks.ts` `filterRows`); the filters' state lives in the Week tab's client island, so reusing it on Past weeks means lifting or sharing that state. The filters need the conference of each past pick, which `PickOut` already carries (TASK-086 added `conference` to the teams).
- Design: `design/handoff/designs/Picks Desktop.dc.html`, `Picks Mobile.dc.html`; shots `design/handoff/screenshots/11-picks-desktop.png`, `12-picks-mobile.png`.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the fixture at Week 6, when the week control is stepped back, then `/picks` shows Week 5's picks and the URL carries `week=5` (expected: tab label "Week 5 · 15"; record strip unchanged because it is the season to date).
- [ ] AC-2: Given Week 1, when the control is stepped back, then it is disabled (expected: no earlier week offered), and given the newest week, stepping forward is disabled.
- [ ] AC-3: Given Past weeks, when "Tier C" is chosen, then each week group lists only its tier-C picks with a footer "N of M picks match filters" (expected: N and M equal the counts in the response; a group with none shows the no-match state).
- [ ] AC-4: Given a filter set on Week, when the tab changes to Past weeks and back, then the filter is still applied (expected: the same chips are active).
- [ ] AC-5: At 390, 768 and 1440 neither control adds sideways scroll and every control is at least 44px each way.

## Out of scope

- The Best lines tab (TASK-087).
- A season picker or a week 0 / bowl-season selector beyond the weeks the response lists.
- New filters beyond TASK-086's (tier, conference, favorite/underdog, home/away).

## Files likely touched

- `python/api/src/api/picks.py`, `python/api/tests/test_api_picks.py` — the list of weeks.
- `web/lib/api-types.ts` — regenerated.
- `web/lib/picks.ts`, `web/lib/picks.test.ts` — week stepping and the filtered Past weeks groups.
- `web/app/picks/picks-page.tsx`, `web/app/picks/past-weeks.tsx`, `web/app/picks/week-picks.tsx`, `web/app/picks/picks-filters.tsx` — the control and the shared filters.
- `web/e2e/picks.spec.ts` — the ACs above.

## Verification

- Automated: `web/e2e/picks.spec.ts` (AC-1 to AC-5), `web/lib/picks.test.ts`, `python/api/tests/test_api_picks.py`.
- Manual: open `/picks`, step back to Week 5 and to Week 1 → expected: the week and its picks change, the stepper stops at both ends.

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
