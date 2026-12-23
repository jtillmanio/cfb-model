---
id: TASK-108
title: Show every time in the chosen time zone
status: Ready
depends_on: [TASK-099, TASK-102, TASK-103, TASK-104, TASK-107]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-108 — Show every time in the chosen time zone

## Goal

Every kickoff, lock time and "updated" time in the app is shown in the time zone you chose in Settings, or in your device's zone if you left it on automatic.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.8, part 3 of 3. Last in the milestone, so that every screen showing a time already exists.
- Product: `docs/01-product.md` › F-45 AC-2.
- Decisions: D-068 (`web/lib/format.ts` formats every time and already takes a zone), D-159 ("every time on the page is Eastern until M8.8"), D-156, D-157.
- **Where Eastern is fixed today:** the `ZONE` constants and zone arguments in `web/lib/shell.ts`, `slate.ts`, `picks.ts`, `best-lines.ts`, `game.ts` and `web/app/games/[id]/line-movement.tsx`, plus table headers that say "ET". The plan greps again: Contest formats times too, and Rankings, Team, Teams and ⌘K will have been added by then.
- **A date isn't a time.** A game with no kickoff time has only `game_date`, a calendar date in Eastern time. It never shifts, in any zone.
- **Server rendering:** pages are drawn on the server, which doesn't know the device's zone. Whatever TASK-107 uses to carry the theme can carry the zone.
- Open questions for the plan:
  1. What the first visit on a new device shows before its zone is known. Recommended: Eastern, labelled "ET", corrected on the next load, so a time is never unlabelled or wrong.
  2. Whether This Week's window headings ("SAT NOON") follow the chosen zone. Recommended: yes, since the heading prints a time. The windows' hours stay as they are, so in Pacific time a noon ET game sits under the morning heading.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: With Central Time saved, Texas vs Oklahoma's kickoff reads "Sat 6:30 PM CT" on This Week, Contest and Game Detail, and wherever Picks, Rankings, Team and ⌘K show a time. With Eastern it reads "Sat 7:30 PM ET". Table headers name the same zone as their rows.
- [ ] AC-2: Lock times, "Picked at", line-movement labels and the shell's "Updated …" use the chosen zone too. Countdowns ("Locks in 1d 14h") don't change with the zone.
- [ ] AC-3: With "Use this device's time zone" on, a browser in `America/Los_Angeles` shows PT after its first load, and one in `America/New_York` shows ET with the same account. No time is ever shown without a zone the page names.
- [ ] AC-4: A kickoff that crosses midnight takes the right weekday: 8:30 PM Friday in Hawaii is Saturday 2:30 AM Eastern (unit test). A game with a TBA kickoff shows the same date in every zone.
- [ ] AC-5: A test fails if `America/New_York` or a literal "ET" appears in `web/app`, `web/components` or `web/lib` outside `format.ts`, the zone list and test files.
- [ ] AC-6: With Eastern selected, every existing e2e spec passes unchanged. The longest zone label causes no horizontal scroll at 390 px, and there are no hydration warnings.

## Out of scope

- Changing how a kickoff is stored, or which week or day a game belongs to.
- The engine's and jobs' Eastern-time rules, and the API's lock at kickoff.
- A 24-hour clock or other date formats.

## Files likely touched

- `web/lib/format.ts`, `shell.ts`, `slate.ts`, `picks.ts`, `best-lines.ts`, `game.ts`, `contest.ts`, `rankings.ts`, `team.ts`, `teams.ts`, `palette.ts` and their tests
- `web/app/(this-week)/slate.tsx`, `web/app/contest/ranked-slate.tsx`, `web/app/games/[id]/line-movement.tsx`, `game-header.tsx`
- `web/lib/zone.ts` and its test — new: the zone for this request
- `web/e2e/time-zone.spec.ts` — new
- `docs/decisions.md`

If the plan counts more than 20 files, split it by screen rather than leaving some times in Eastern.

## Verification

- Automated: `pnpm --dir web exec vitest run`; `pnpm test:e2e`, including `e2e/time-zone.spec.ts` with Playwright's `timezoneId` set.
- Manual: choose Pacific Time in Settings, then open This Week, Contest and Game Detail → expected: the same kickoff in PT on all three.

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
