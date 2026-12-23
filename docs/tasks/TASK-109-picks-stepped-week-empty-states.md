---
id: TASK-109
title: Word Picks' empty states for a stepped week
status: Draft
depends_on: [TASK-093]
size: S
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-109 — Word Picks' empty states for a stepped week

## Goal

On a week stepped back to, Picks' empty states name that week instead of speaking about the current one.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.13.
- *From TASK-093 (feat/task-093-picks-week-stepper), at close-out:* with the week control, two states reached on an earlier week are worded for the coming week. `NoPastWeeks` (`web/app/picks/picks-page.tsx`) reads "It's Week 1. Past weeks fill in once this week's picks are graded, the morning after the last game." with "See this week's picks"; `NoPicks` is headed "No picks this week" and ends "a pick can still appear if a line moves". TASK-093 named the record strip's week box for the week on screen (`picks-record-strip.tsx` `weekName`, `page.tsx` `stepped`).
- Design: `design/handoff/designs/Picks Desktop.dc.html`, App States › `nopicks`; both draw the coming week only.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the fixture at Week 6, when Past weeks is opened for Week 1, then the empty state does not say the current week is Week 1 (expected: it says Week 1 has no earlier week, with a link labeled "See Week 1's picks").
- [ ] AC-2: Given a stepped week with no picks, when its Week tab is opened, then the note names that week and promises no later pick (expected: heading "No picks in Week N", no line-refresh sentence).
- [ ] AC-3: Given the coming week, when either state shows, then its copy is unchanged.

## Out of scope

- The Best lines tab's wording.
- This Week's empty states.

## Files likely touched

- `web/app/picks/picks-page.tsx`, `web/app/picks/page.tsx` — the two states and whether the week is stepped.
- `web/app/picks/past-weeks.test.tsx`, `web/e2e/picks.spec.ts` — the copy.

## Verification

- Automated: `web/app/picks/past-weeks.test.tsx`, `web/e2e/picks.spec.ts`.
- Manual: open `/picks?season=2026&week=1&tab=past` → expected: the note speaks of Week 1 as an earlier week.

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
