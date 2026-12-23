---
id: TASK-096
title: Bring Game Detail's panels closer to the boards
status: Ready
depends_on: [TASK-092]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-096 — Bring Game Detail's panels closer to the boards

## Goal

The drivers, projected-margin and unit-matchup panels carry the details the Game Detail boards draw and TASK-092 left out, or the owner decides which of them to drop.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.12.
- Screen: S-03 (`docs/05-ui-design-brief.md` › Screen inventory).
- Design: `design/handoff/designs/Game Detail Desktop.dc.html` and `Game Detail Mobile.dc.html`; references `design/handoff/screenshots/05-game-detail-desktop.png` and `06-game-detail-mobile.png`.
- Decisions: D-195 (how the panels are built and when they show), D-071, D-073.
- *From TASK-092 (PR #203), ui-verifier R1:* the deviations it found against the boards, none of which the task's acceptance criteria required:
  - The curve draws solid shading and no "OU covers 63% / TEX covers 37%" labels inside the curve; the board hatches the shading, labels each side inside the curve and titles the axis "Final margin · Oklahoma wins ← → Texas wins".
  - The waterfall has no Matchup / Side / Pts / Running column header and keeps the response's order; the board sorts rows by size.
  - The unit matchup has Rush EPA, Pass EPA and Success rate; the board adds explosiveness and "Offense, all plays", and shows the EPA/play value under Pass and Rush.
  - The disabled adjustment's select and inputs have no `aria-label` of their own (the group has one).
  - The Σ Show the math text reads "…= −1.3 (home − away)" beside a headline of "TEX +1.3", which reads confusingly.
- Open question for the plan: which of these does the owner want, given that the seeded API serves only three unit inputs and no explosiveness? A deviation the API can't feed is a question for the API, not for the panel.
- *From TASK-094 (feat/task-094-game-detail-ats-form), ui-verifier:* on `next dev`, a page opened at `http://127.0.0.1:{port}` (kit.json `ui.baseUrl`) never hydrated, so its charts and toggles were dead; `http://localhost:{port}` on the same server worked. Verify at `localhost`.

## Acceptance criteria

- [ ] AC-1: Given Texas vs Oklahoma at 390 and 1440 px, the curve shows each side's cover % inside the curve and the axis title the board draws, and the numbers are the response's (a component test asserts both).
- [ ] AC-2: Given the same game, the waterfall has a Matchup / Side / Pts / Running header, and the owner's chosen row order (response order or by size) holds in a test.
- [ ] AC-3: Given the same game, every disabled adjustment control has its own accessible name, and the Show the math text names which side is positive (a test asserts both).

## Out of scope

- ATS and Recent form (TASK-094), weather, head-to-head.
- Any change to what `/games/{id}` returns beyond what AC-1 to AC-3 need.

## Files likely touched

- `web/app/games/[id]/margin-distribution.tsx`, `drivers.tsx`, `manual-adjustment.tsx` and their tests
- `web/lib/game.ts`, `web/lib/game.test.ts`

## Verification

- Automated: `pnpm --dir web exec vitest run lib/game.test.ts app/games`; `pnpm --dir web exec playwright test e2e/game-detail.spec.ts`.
- Manual: open Texas vs Oklahoma at 390 and 1440 → expected: the panels match `05-game-detail-desktop.png` and `06-game-detail-mobile.png` in the details AC-1 to AC-3 name.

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
