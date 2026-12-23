---
id: TASK-096
title: Bring Game Detail's panels closer to the boards
status: Review
depends_on: [TASK-092]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: approved
planned_at_commit: ad0a693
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
- *From TASK-094 (PR #221), ui-verifier:* on `next dev`, a page opened at `http://127.0.0.1:{port}` (kit.json `ui.baseUrl`) never hydrated, so its charts and toggles were dead; `http://localhost:{port}` on the same server worked. Verify at `localhost`.

## Acceptance criteria

- [x] AC-1: Given Texas vs Oklahoma at 390 and 1440 px, the curve shows each side's cover % inside the curve and the axis title the board draws, and the numbers are the response's (a component test asserts both).
- [x] AC-2: Given the same game, the waterfall has a Matchup / Side / Pts / Running header, and the owner's chosen row order (response order or by size) holds in a test.
- [x] AC-3: Given the same game, every disabled adjustment control has its own accessible name, and the Show the math text names which side is positive (a test asserts both).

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

- (approved at plan) The boards' explosiveness bars and raw EPA/play values need data `/games/{id}` doesn't serve (its unit values are points ratings, and explosiveness isn't rated) → `docs/08-tasklist.md` § M18.6
- Decision amending D-195: rows by size, the math text from the favourite's side, in-curve cover labels and axis title, and the board details dropped (hatching, "Offense, all plays") → `docs/decisions.md` § D-199
- The drivers' "Helps …" legend sits on its own row; the boards put team-colour chips in the column header row → not tracked: no AC names it, and the header the AC asks for is there

## Plan

_Approved by the owner on 2026-12-23, with the four choices below._

**Owner's choices**

- Row order (AC-2): **by size**, as the boards and `docs/01-product.md` have it.
- At 390 px the axis title and the column header are drawn too, though the mobile board has neither (AC-1 names both widths).
- Hatched shading is dropped: elsewhere in the app hatching marks backtest numbers (`web/app/performance/edge-buckets.tsx`, `backtest-frame.tsx`), and this curve is a live prediction. The solid tint stays.
- Unit matchup is unchanged: the API serves no explosiveness or raw EPA/play, and an "Offense, all plays" group would drop success rate's defense bars.

**Steps**

1. **Curve labels (AC-1).** `distributionView` gives each side's label: `<ABBR> covers` and its %. The model's side uses The Number's cover % (`cover.text`, from `model.cover_prob`). The other side uses the response's `outcomes`: `favorite_covers`, or `underdog_wins + favorite_wins_without_covering` for the underdog. With no line or no model side there are no labels. `margin-distribution.tsx` draws them low inside the curve, each in its own side of the market line; a side too narrow for its label is left to the split bar.
2. **Axis title (AC-1).** `Final margin · <negative side> wins ← → <positive side> wins`, school names, under the ticks at every width, inside the chart's `h-59` box.
3. **Row order (AC-2).** `driversView` sorts by unrounded absolute points, largest first, ties in the response's order, then computes the running totals. "Biggest push / best answer" must stop pairing `rows[i]` with `game.drivers[i]`, which only works in response order.
4. **Column header (AC-2).** Matchup / Side / Pts / Running on the rows' grid. "Running" is blank in Bars mode.
5. **Math text (AC-3).** Terms from the favourite's side in row order, saying which side is positive: "Positive helps Texas, negative helps Oklahoma: 3.8 − 2.4 − 1.6 + 0.9 + 0.4 + 0.2 + 0.0 = +1.3".
6. **Adjustment (AC-3).** `aria-label` on each control, each containing its visible label: "Team to adjust", "Points to adjust", "Reason for adjustment", "Apply adjustment".
7. **Docs.** The two follow-ups above.

**Files**

- `web/lib/game.ts`: view data for steps 1–3 and 5
- `web/app/games/[id]/margin-distribution.tsx`: labels and axis title
- `web/app/games/[id]/drivers.tsx`: header; its opening comment says "in the order the response gives"
- `web/app/games/[id]/manual-adjustment.tsx`: accessible names
- `web/lib/game.test.ts`, `web/app/games/[id]/margin-distribution.test.tsx`, `drivers.test.tsx`, `panels.test.tsx`: tests
- `web/e2e/game-detail.spec.ts`: not in "Files likely touched"; the TASK-092 AC-1 test asserts `nth(2)` and the old math text
- `docs/decisions.md`, `docs/08-tasklist.md`: not in "Files likely touched"; follow-ups

**Test strategy**

- AC-1: `margin-distribution.test.tsx` (both labels, their numbers against the response, the axis title; none with no line; a narrow side leaves its label out) and `game.test.ts` (the label data, favourite and underdog picks). `game-detail.spec.ts` at 390 and 1440: labels and title visible, inside the card, not overlapping each other or the ticks.
- AC-2: `drivers.test.tsx` (header text in both modes, row order) and `game.test.ts` (size order, ties, running totals landing on the margin).
- AC-3: `panels.test.tsx` (each control found by its exact, distinct name) and `game.test.ts` (the math text names the positive side, for an away and a home favourite).
- Each new test is shown failing on the old code first.

**Risks**

- The label % and the split bar can differ by a point: the bar uses largest-remainder rounding (D-195). The label follows the caption and The Number.
- Verify the UI at `localhost`, not `127.0.0.1` (Context, PR #221).

## Review log

Verify R1 PASS (66fc49b) → R2 PASS (8135c01) | Audit R1 PASS | Spec R1 APPROVE | UI R1 PASS, labels crossed by the model's line → fixed, checked by the implementer (screenshots, unit and e2e tests) | Follow-ups check R1 CHANGES (D-199 missing three cells) → R2 APPROVE

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 2
- Review rounds: 1
- First-pass AC FAILs: 0
- Plan revisions after approval: 0
