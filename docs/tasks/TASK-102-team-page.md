---
id: TASK-102
title: Build the Team page
status: Ready
depends_on: [TASK-101]
size: M
model: sonnet
autonomy: unattended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-102 — Build the Team page

## Goal

Each team has a page that shows how good the model thinks it is, how that changed over the season, and how every game went against the line.

## Context

- Task list: `docs/08-tasklist.md` › M8 › M8.4. Screen: S-06 (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 5. Team Page).
- Design: `design/handoff/designs/Team Desktop.dc.html` and `Team Mobile.dc.html` with `phase="none"`; `Pass A - Decisions.dc.html` A5a and A5d (the layout before simulations: Preseason vs now moves up beside the trajectory, Unit profile takes the full width); `Pass C2 - Rankings Team Picks Lab.dc.html` C6a/C6d (loading), C6b/C6e (error), C6c/C6f (FCS); preseason in `App States Desktop.dc.html` and `App States Mobile.dc.html` (`frame="team"`); light in `Pass D` (D06).
- Reference screenshots: `design/handoff/screenshots/09-team-desktop.png`, `10-team-mobile.png`. They show the later "Path to the playoff" module, so A5a and A5d win on layout.
- Product: `docs/01-product.md` › F-18.
- Decisions: D-006 and D-194 (Recharts, tokens for every colour), D-064 (ratings in ink), D-068, D-073 (percentile bars), D-075 (team colour only as the 3px bar and the logo slot), D-096, D-097, D-157, D-187.
- **Pattern to copy:** `web/app/games/[id]/` (page, loading, error, not-found, `line-movement.tsx` for the chart, `unit-matchup.tsx` for the bars) with `web/lib/game.ts`.
- **Loading:** `web/app/teams/loading.tsx` also covers `/teams/[id]` unless the list moves into a route group (`.claude/rules/web.md`).
- The board's "Where the prior comes from" table needs numbers the API doesn't have (TASK-101 › Context), so the preseason state shows the prior rating, returning production and talent rank without per-part contributions.
- A game in a later week has no model line (TASK-101): it shows "—", and the board's sentence about every game having a number is dropped.

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, Ohio State's page has the 3px team-colour bar and a header with rank, conference, 5-0, ATS 3-2, Rating +27.4 ▲1, and the response's offense, defense and SOS ranks. The live Purdue game shows its score, clock and pick.
- [ ] AC-2: The trajectory chart draws overall, offense and defense by week with a dashed prior line labelled with its value. Hovering, focusing or tapping a week shows its three numbers, and a text summary gives screen readers the start and current ratings.
- [ ] AC-3: The schedule lists every game with week, opponent, market, model, edge, win %, result and ATS. Week 2 reads OSU −32.5, OSU −30.8, W 38-13, "Not covered" with its marker. Each row opens that game's Game Detail. On a phone rows become cards.
- [ ] AC-4: Unit profile shows a percentile bar per input for offense and defense. Preseason vs now shows the prior, the current rating, the change, returning production and talent rank. There is no "Path to the playoff" module or empty space for one.
- [ ] AC-5: Furman shows C6c (schedule only, "no rating or rank"). A team with no games played shows the preseason state. An unknown id shows not-found, `loading.tsx` draws the skeleton at the loaded size, and a failed call draws the error state inside the shell.
- [ ] AC-6: At 390, 768 and 1440 px there's no horizontal scroll, tap targets in `main` are at least 44 px and `tokens-only.test.ts` passes. `web/e2e/team.spec.ts` checks AC-1 and AC-3 at 390 and 1440. `routes.mjs` gains a large instance (Ohio State) and a small one (Furman), with budgets from this PR's fixture run.

## Out of scope

- "Path to the playoff" and swing games (M9, M15).
- Last season's overlay on the trajectory (not drawn).
- Links to the Team page from the Teams index (TASK-103) and ⌘K (TASK-104).
- Résumé, model profile, computer rankings and history modules (M20–M22).

## Files likely touched

- `web/app/teams/[id]/page.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `team-header.tsx`, `trajectory.tsx`, `schedule.tsx`, `unit-profile.tsx`, `preseason.tsx` and component tests — new
- `web/lib/team.ts`, `team.test.ts` — new; `web/lib/api.ts` — `getTeam`
- `web/e2e/team.spec.ts` — new
- `scripts/perf/routes.mjs`, `scripts/perf/budget.json`, `docs/02-architecture.md` › Performance checks

## Verification

- Automated: `pnpm --dir web exec vitest run lib/team.test.ts app/teams lib/perf.test.ts`; `pnpm --dir web exec playwright test e2e/team.spec.ts`.
- Manual (ui-verifier, 390, 768 and 1440, against A5a and A5d): open Ohio State, then Furman → expected: the full page with no playoff module, then the schedule-only page.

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
