---
id: TASK-092
title: Build Game Detail: drivers, margin distribution and unit matchup
status: Review
depends_on: [TASK-091]
size: M
model: sonnet
autonomy: unattended
ui: true
plan_status: approved
planned_at_commit: ab1fdd8
---

# TASK-092 — Build Game Detail: drivers, margin distribution and unit matchup

## Goal

Game Detail answers "why does the model like this?": a waterfall of what moved the model's margin, step by step, to its final number; the spread of likely margins, with the market line marked and the share of outcomes each side covers; and each team's offense against the other's defense, unit by unit, as percentiles.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.8.
- Screen: S-03 (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 2. Game Detail). The inventory's open item: the boards draw only the header and The Number for the live, final, no-line and not-a-pick states.
- Design: `design/handoff/designs/Game Detail Desktop.dc.html` and `Game Detail Mobile.dc.html` (`drivers` waterfall / bars, `showMath`); board `Game Detail.dc.html`; `Charts.dc.html` (waterfall, distribution curve, percentile bars); `Pass C1 - Slate Contest Game.dc.html` C3a–j; light mode `Pass D - Light Mode.dc.html` (D03); data in `game-detail-data.js`.
- Reference screenshots: `design/handoff/screenshots/05-game-detail-desktop.png`, `06-game-detail-mobile.png`.
- Product: `docs/01-product.md` › Observable outcomes › F-05 AC-2 and AC-3.
- Model: `docs/04-model.md` § 6 (drivers), § 10.2 (units in points); `docs/model-guide.md` (how a driver is computed, for "Show the math").
- Decisions: D-006 (Recharts), D-053, D-071 (driver bars are neutral, `--chart-5`), D-073 (unit profile uses percentile bars), D-139 (drivers' labels and the distribution), D-068.
- **Data:** TASK-090's response (`drivers` with each side's team resolved, the distribution's points and outcome split, unit percentiles). The page, loading and error states come from TASK-091. The UI never computes model math: the curve's points and the split come from the API.
- **Numbers come from the response.** F-05's "+3.8, −2.4, −1.6, +0.9, +0.4, +0.2, 0.0", "46% / 17% / 37%" and "TEX offense 96th" are sample values. The fixture's drivers keep §2's points (TASK-090 relabels them), so the waterfall should land on +1.3 TEX, but the ACs assert what the response gives.
- **States without panels on the board.** For live and final games, TASK-090 returns the pregame prediction, so the three panels show it under the frozen Number. For a game with a prediction and no line (Furman @ Clemson), the distribution draws no market line and no cover split. A game with no prediction shows none of the three panels. The plan confirms these rules with the owner, since the boards don't draw them.
- **Pattern to copy:** TASK-091's Game Detail files and its Recharts chart; `web/components/` for tokens-only colours.
- *From TASK-090 (PR #199):* the response's shapes for these panels (D-192). `distribution.outcomes` is split from the **favourite's** side (`favorite` is `home` or `away`; home on a pick'em): `underdog_wins`, `favorite_wins_without_covering`, `favorite_covers`, `push`, summing to 1; null when there's no line. `distribution.center` is the displayed margin the cover % reads, so the curve's peak sits there, not necessarily at `model.pred_margin` (equal under v1.0). Each driver has `kind` (`home_field`, `unit`, `other`), `input`, `offense`/`defense` (`home`/`away`) and their team ids; each unit row has `home` and `away` sides, either null for an unrated team (Furman). Percentiles are 0–100, higher better for both offense and defense.

## Acceptance criteria

- [x] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, Texas vs Oklahoma's Prediction drivers panel draws one neutral (`--chart-5`) bar per driver in the response's order, each with its points and a running total, landing on "Model margin" equal to the response's margin (+1.3 TEX on the fixture). Each label names the teams ("Oklahoma pass offense vs Texas pass defense" style, from the response's resolved sides). Plain English / Show the math switches the explanation text, and the bars don't change.
- [x] AC-2: Projected margin draws the response's distribution as a curve with σ printed, the market line marked and the covering side's area shaded. The caption reads "<Team> covers in <n>% of outcomes", with n equal to The Number's cover %. A three-part bar shows the response's outcome split, its parts adding up to 100%.
- [x] AC-3: Unit matchup shows one row per input, each team's offense against the other's defense as percentile bars with ordinal labels (e.g. "TEX offense 96th"), from the response.
- [x] AC-4: The manual adjustment control is drawn disabled with "Coming later": not focusable as an action, `aria-disabled`, and it changes nothing.
- [x] AC-5: A game with a prediction draws the three panels from it, live (Purdue @ Ohio State) and final (UNLV @ Boise State) included. A prediction with no stored drivers shows the Prediction drivers card with "This prediction has no driver breakdown." (the seeded DB stores drivers for Texas vs Oklahoma only). Furman @ Clemson draws a curve with no market line or cover split. A game with no prediction shows none of the three (component tests). (Reworded with the owner's approval in session after the Review R1 spec gap; the original named drivers for the three games.)
- [x] AC-6: At 390, 768 and 1440 px there's no horizontal scroll and every tap target in `main` is at least 44 px. Tokens only (`tokens-only.test.ts` passes, chart colours included). `web/e2e/game-detail.spec.ts` checks AC-1's landing value at 390 and 1440. Both Game Detail Lighthouse routes are within budget, or the raised budget's reason is in `docs/02-architecture.md` › Performance checks.

## Out of scope

- The Number, line movement and the status band (TASK-091).
- A working manual adjustment (F-13, M10).
- Weather, head-to-head and recent form.
- The model profile behind each unit (F-55, M21).

## Files likely touched

- `web/app/games/[id]/drivers.tsx`, `margin-distribution.tsx`, `unit-matchup.tsx`, `manual-adjustment.tsx` — new
- `web/app/games/[id]/drivers.test.tsx`, `margin-distribution.test.tsx`, `unit-matchup.test.tsx` — new
- `web/app/games/[id]/page.tsx` — the panels under The Number
- `web/lib/game.ts`, `web/lib/game.test.ts` — running totals, labels, ordinals
- `web/e2e/game-detail.spec.ts` — AC-1's landing value
- `scripts/perf/budget.json`, `docs/02-architecture.md` › Performance checks — only if a budget must rise

## Verification

- Automated: `pnpm --dir web exec vitest run lib/game.test.ts app/games` and `pnpm --dir web exec playwright test e2e/game-detail.spec.ts` pass.
- Manual (ui-verifier, at 390, 768 and 1440 against `05-game-detail-desktop.png` and `06-game-detail-mobile.png`): open Texas vs Oklahoma → expected: the waterfall lands on the model margin; the curve's caption matches The Number's cover %; toggle Show the math → expected: the text changes, the bars don't.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- The panels' state rules (live and final games show the pregame prediction's panels; a prediction with no stored drivers shows the "no driver breakdown" card; a game with no line draws the curve only; a game with no prediction shows none) are a candidate decision, recorded with how the panels are built (two reference sides, Waterfall | Bars, the thinned axis, the disabled adjustment with no preview) → docs/decisions.md § D-195 (approved at plan; the no-drivers state approved in session at Review R1)
- The S-03 inventory row's open item (the boards draw only the header and The Number for these states) needs a note of the same rules → docs/05-ui-design-brief.md § Screen inventory (approved at plan; the no-drivers state approved in session at Review R1)
- Board details the ACs didn't name (in-curve cover labels and axis title, the waterfall's column header and size order, explosiveness and EPA values in the unit matchup, accessible names on the disabled fields, the Show-the-math sign wording) → docs/tasks/TASK-096-game-detail-panel-design-polish.md (new, Draft) and docs/08-tasklist.md § M7 › M7.12
- The Next dev server's HMR socket rejects 127.0.0.1, so the ui-verifier had to use localhost to see the page hydrate → docs/owner-checklist.md § Actions (already there: "Decide how UI verification reaches the dev server")
- The dev database sat at migration 0005 while the code expects 0009, so Game Detail errored on `g.period` against it; the ui-verifier ran on the seeded test DB instead → not tracked: already in docs/owner-checklist.md § Actions ("Migrate the development database")
- Header weather line, star, ATS record and "Recent form vs the spread" are out of scope here → not tracked: already tracked in TASK-094 (ATS and recent form); weather and the star are listed out of scope in this task

## Plan

_Written by /plan-batch or /implement-task Phase 1. Approved by the user (plan_status: approved) before any code is written._

Approved by the owner in session (attended), with both open questions answered by approval of the recommendations: include the Waterfall | Bars switch; the waterfall's positive side is the model's favourite and the curve's is the market's favourite (the model's when there is no line).

**Steps** (test first for each):
1. `web/lib/game.ts`: `driversView`, `distributionView`, `unitsView`, `panelsShown`, and the Plain / Math texts, every number through `format.ts`.
   - Waterfall: positive = the model's favourite (home on an even model line); each row is the response's points flipped to that side, with a running total from the unrounded sum; the landing row is `formatMargin(model.pred_margin)`. Labels name the resolved schools ("Oklahoma pass offense vs Texas pass defense"); only one-word unit names (Pass, Rush) go in the label, else "Texas offense vs Oklahoma defense · success rate".
   - Curve: positive = the market favourite (the model's with no line); market line at |spread|; shaded area = the `model.side` cover region with the push bucket left out; x-domain centre ±2.5σ rounded to 10s. Caption n = `formatCoverPct(model.cover_prob)` (The Number's own value).
   - Outcome bar: largest-remainder rounding so the parts add to 100; a fourth push part only when ≥ 0.5%.
   - Unit rows: one per response unit, ordinals through `formatOrdinal`; a null side reads "Not rated".
2. `math-mode.tsx`: client context and the Plain English / Show the math toggle in the header; only the explanation text switches.
3. `drivers.tsx`: CSS-positioned neutral `--chart-5` bars, Waterfall | Bars switch.
4. `margin-distribution.tsx`: Recharts AreaChart (D-006), model and market reference lines, σ in the subtitle, the outcome bar.
5. `unit-matchup.tsx`: percentile bars in two columns ("When TEX has the ball" / "When OU has the ball").
6. `manual-adjustment.tsx`: disabled fields and button, `aria-disabled`, "Coming later", nothing focusable.
7. `panels.tsx`: the grid (drivers, curve, Line movement, unit matchup, adjustment); no panels without a prediction; no unit panel with empty `units`. `page.tsx` calls it.
8. `game-fixture.ts` filled from the real seeded API for the six games; extend `e2e/game-detail.spec.ts`.

**Files (17):** `web/lib/game.ts`, `web/lib/game.test.ts`, `web/lib/game-fixture.ts`; in `web/app/games/[id]/`: `math-mode.tsx`, `drivers.tsx`, `margin-distribution.tsx`, `unit-matchup.tsx`, `manual-adjustment.tsx`, `panels.tsx`, `page.tsx`, `game-header.tsx` (toggle slot) and tests `drivers.test.tsx`, `margin-distribution.test.tsx`, `unit-matchup.test.tsx`, `panels.test.tsx` (AC-4, AC-5); `web/e2e/game-detail.spec.ts`; `scripts/perf/budget.json` and `docs/02-architecture.md` › Performance checks only if a budget must rise. Not in "Files likely touched": `panels.tsx`, `math-mode.tsx`, `game-header.tsx`, `panels.test.tsx`.

**Plan revisions after approval (2):**
1. `web/app/games/[id]/loading.tsx` added to the files: `.claude/rules/web.md` requires the skeleton drawn at the loaded size, and the panels change that size.
2. An empty-drivers card ("This prediction has no driver breakdown.") added to `panels.tsx` and AC-5 reworded: the seeded DB stores drivers for Texas vs Oklahoma only. Approved by the owner in session (Review R1 spec gap).

**Test strategy:**
- AC-1: `game.test.ts` (order, running totals, landing = `formatMargin`, labels); `drivers.test.tsx` (bar count, `bg-chart-5`, the toggle swaps text but not the bars); e2e landing value at 390 and 1440.
- AC-2: `margin-distribution.test.tsx` (σ, market line, shaded side, caption n = The Number's, parts sum to 100).
- AC-3: `unit-matchup.test.tsx`.
- AC-4: `panels.test.tsx` (disabled, `aria-disabled`, not tabbable).
- AC-5: `panels.test.tsx` for Purdue @ Ohio State, UNLV @ Boise State, Furman @ Clemson and a no-prediction game.
- AC-6: the e2e no-scroll and 44px checks at 390, 768 and 1440; `tokens-only.test.ts`; Lighthouse in CI.

**Risks:** the Game Detail jsBytes budget (360000) may not hold with a second chart; `tokens-only.test.ts` scans only `web/components/`, so `app/games/` files are checked by hand.

## Review log

Verify R1 PASS | Audit R1 PASS | Spec R1 CHANGES (AC-5 SPEC GAP, owner reworded AC-5) → R2 APPROVE | UI R1 CHANGES (axis end labels clipped; split labels overlapped at 390) → R2 CHANGES (the fix made the axis labels overprint at 390) → fixed (axis thinned to four ticks, e2e overlap check added; not re-run by ui-verifier because the round limit was reached, the new e2e check fails on the old code and passes now) | CI R1 FAIL (Lighthouse document bytes 91 and 213 over budget; budgets raised with the reason in docs/02) → R2 PASS | Verify R2 FAIL (1: `tokens-only.test.ts` matched the array index in the new axis tick; destructured) → R3 PASS

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 3, plus 1 CI fix round (R1 PASS; R2 FAIL on the tokens scan; R3 PASS)
- Review rounds: 2 (spec 2, ui 2)
- First-pass AC FAILs: 0 (AC-5 was a spec gap, not a failure; the UI findings were layout defects)
- Plan revisions after approval: 2 (`loading.tsx` added; the empty-drivers card with AC-5 reworded)
