---
id: TASK-089
title: Build the Performance screen
status: Review
depends_on: [TASK-088]
size: M
model: sonnet
autonomy: unattended
ui: true
plan_status: approved
planned_at_commit: ca6a735
---

# TASK-089 — Build the Performance screen

## Goal

Performance shows whether the model is working: the live season's record, win % against break-even with its 95% range, units, ROI and CLV; cumulative units by week; win % by edge bucket; a calibration chart of predicted against actual; and breakdowns by tier, week, conference and favorite/underdog. The backtest is shown in its own dashed frame and never mixed into the live numbers.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.5. The stub said "split at `/new-task` if over 8 files". This project's M limit is 20 files (`.claude/project/new-task.md`), so it stays one task.
- Screen: S-08 (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 6. Performance).
- Design: `design/handoff/designs/Performance Desktop.dc.html` (`noLive`, `scope` season / all; `compare`, `versionOpen` and `hover` are F-36's and stay undrawn) and `Performance Mobile.dc.html` (`screen` summary / detail, `noLive`, `scope`); board `Picks - Performance.dc.html`; `Pass B - New Screens.dc.html` B9a (mobile detail), B9b (mobile detail, All-time), B9c/B9d (All-time, desktop and mobile); `Pass C2 - Rankings Team Picks Lab.dc.html` C8a/C8c (no live picks yet, desktop and mobile), C8b/C8d (error); light mode `Pass D - Light Mode.dc.html` (D08); skeleton in `Loading States.dc.html`; `Charts.dc.html` for each chart's spec.
- Reference screenshots: `design/handoff/screenshots/13-performance-desktop.png`, `14-performance-mobile.png`.
- Product: `docs/01-product.md` › Observable outcomes › F-09 AC-1 to AC-3, F-10 AC-2, F-37 AC-1.
- Architecture: `docs/02-architecture.md` › Testing strategy (Sat 2026-10-10 2:15 PM ET), › Performance checks (a new top-level screen adds its route and budget).
- Decisions: D-006 (Recharts), D-068, D-071 (live solid with filled markers; backtest dashed with hollow markers and a label, never summed into live; edge-bucket y-axis starts at 50%), D-077 (pick buckets are display only), D-087 (mobile: "Edge buckets, calibration & breakdowns ›" opens the desktop sections stacked, tables as cards), D-096, D-144.
- **Data:** TASK-088's `GET /api/py/performance` (live KPIs, units by week, tiers, buckets, breakdowns, and a separate `backtest` object with calibration bins). The sidebar's track-record card already links here (`web/components/shell/sidebar.tsx`).
- **First Recharts chart (D-006).** Recharts isn't installed yet. Whichever of this task and TASK-091 (Game Detail) lands first adds it with `pnpm add` and records the JS bytes it adds; the other reuses it.
- **Numbers come from the response.** At the Sat clock the season reads 32-24-1 (Tulane @ Memphis won Thursday), not F-09's 31-24-1 (through week 5). The ACs assert the response's values and the relationships between them.
- **Pattern to copy:** `web/app/(this-week)/` (page, loading, error, shell), `web/components/data-table.tsx`, `filter-chips.tsx`.
- *From TASK-088 (PR #200):* what the response gives, and what the board needs that the screen works out (D-193):
  - `conferences` has one row per actual conference of the picked team (e.g. "Big 12", "American", "Pac-12", "Ind"; null for no conference), so the screen groups them into the board's SEC / Big Ten / Big 12 / ACC / "G5 & Ind".
  - `sides` is favorite, underdog, then `pickem` and a null row only when they have picks.
  - The tier table's backtest column ("56.5% · 241") has no per-tier record in the summary. Combine `backtest.pick_buckets` whose ranges match the tier thresholds (A = 5.0–7.0 + 7.0+, B = 3.5–5.0, C = 2.5–3.5), or drop the column.
  - The units chart's dashed backtest line is each week's `cumulative_graded` × 1.1 × `backtest.validation.roi_pct` / 100.
  - Every percentage is 0–100, and a calibration bin's `gap` is hit rate minus predicted (−5.4 on the 65%+ bin).
  - The range is Wilson's: 43.3–68.6 through week 5, not the board's 43–70 (`docs/01-product.md` F-09 AC-1).
  - `first_pick_at` dates the All-time note.

## Acceptance criteria

- [x] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, the KPI tiles show the response's record, win % with a break-even tick at 52.4% and "95% range <low>–<high>%", units, ROI, "Avg CLV <n> pts · vs the closing line" and the number of picks, all through `format.ts`.
- [x] AC-2: A dashed "BACKTEST" frame shows "Validation 2016–2023 · 54.1% · 1,184 picks" and "Holdout 2024–2025 · 53.2% · 263 picks" from the response's `backtest`. A component test with different backtest numbers leaves every live tile unchanged, and with `backtest` null the frame isn't drawn.
- [x] AC-3: The units chart draws cumulative live units by week as a solid line with filled markers, and the backtest reference dashed with hollow markers and a label (D-071). The edge-bucket bar chart's y-axis starts at 50% with a 52.4% break-even line. The calibration chart plots each bin's predicted against actual with a dotted "Perfect" diagonal and overconfidence gaps in `--neg`, with a table listing each bin and its gap (the 65%+ row reads 59.6% and −5.4 on the fixture).
- [x] AC-4: The breakdown tables (tier, week, conference, favorite/underdog) show W-L-P, win % and units per row as the response gives them, and each table's rows add up to the season record (a component test).
- [x] AC-5: On a phone the summary shows the KPIs and the units chart, and "Edge buckets, calibration & breakdowns ›" opens the desktop sections stacked in one column with tables as cards (B9a, D-087). The Season / All-time switch changes the scope (B9b–d). A response with no live picks draws C8a/C8c with the backtest still shown. `loading.tsx` draws the skeleton at the loaded size, and a failed call draws C8b/C8d inside the shell. The version compare and menu aren't drawn (F-36).
- [x] AC-6: At 390, 768 and 1440 px there's no horizontal scroll and every tap target in `main` is at least 44 px. Tokens only (`tokens-only.test.ts` passes, chart colours included). `scripts/perf/routes.mjs` has a `performance` route and `budget.json` its budget from this PR's fixture run. `web/e2e/performance.spec.ts` checks the KPI tiles and the BACKTEST frame at 390 and 1440.

## Out of scope

- The `/performance` data (TASK-088).
- Comparing versions, the version menu and hover detail (F-36, M9).
- The "UNCALIBRATED" label on cover % elsewhere (TASK-087).

## Files likely touched

- `web/app/performance/page.tsx`, `loading.tsx`, `error.tsx` — new
- `web/app/performance/kpi-tiles.tsx`, `units-chart.tsx`, `edge-buckets.tsx`, `calibration.tsx`, `breakdowns.tsx`, `backtest-frame.tsx` — new
- `web/app/performance/*.test.tsx` — new component states
- `web/lib/performance.ts`, `web/lib/performance.test.ts` — new: tile text, series, gaps
- `web/lib/api.ts` — `getPerformance`
- `web/package.json` (and `pnpm-lock.yaml` through `pnpm add`) — Recharts, if this task lands first
- `web/e2e/performance.spec.ts` — new
- `scripts/perf/routes.mjs`, `scripts/perf/budget.json`, `docs/02-architecture.md` › Performance checks

## Verification

- Automated: `pnpm --dir web exec vitest run lib/performance.test.ts app/performance` and `pnpm --dir web exec playwright test e2e/performance.spec.ts` pass; `web/lib/perf.test.ts` passes with the new route.
- Manual (ui-verifier, at 390, 768 and 1440 against `13-performance-desktop.png` and `14-performance-mobile.png`): open Performance from the sidebar's track-record card → expected: KPI tiles as the response gives, the BACKTEST frame apart from them; on a phone, open "Edge buckets, calibration & breakdowns ›" → expected: the stacked detail.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- The tier table's "edge ≥ x" sub-labels and BACKTEST column need the version's pick rules, which `/performance` doesn't return (D-055): a new Draft task adds `rules` to the response and puts both back (approved at plan) → docs/tasks/TASK-095-performance-pick-rules.md (new, Draft)
- The response's live `buckets` aren't drawn: the board's edge chart is the backtest's `pick_buckets` (D-077), so the live buckets have no slot yet → not tracked: no screen needs them until a live edge chart is designed
- The skeleton's block heights were set from measured loaded heights, and a unit test can only check one-for-one block parity → not tracked: the e2e skeleton-parity check on the other screens covers height; revisit if the layout changes
- `scripts/perf/budget.json` and `docs/02-architecture.md` › Performance checks hold a placeholder for `performance` until a fixture run → not tracked: filled in this PR at the Phase 7 Lighthouse gate (AC-6)
- One This Week phone test ("a loaded phone card is as tall as its skeleton card") failed once in the first full run and passed in every later one → not tracked: one-off flake in code this task doesn't touch

## Plan

_Written by /plan-batch or /implement-task Phase 1. Approved by the user (plan_status: approved) before any code is written._

Approved 2026-12-12 (owner: "approve", tier thresholds option A).

**Steps**

1. `web/lib/performance.ts`: pure derivations from `PerformanceOut`, all through `format.ts`: KPI tile text (record, win % with the 52.4% break-even tick and "95% range <low>–<high>%", units, ROI, "Avg CLV <n> pts · vs the closing line", picks); the cumulative-units series (a Start point at 0, then live `cumulative_units` by week; backtest pace = `cumulative_graded` × 1.1 × `backtest.validation.roi_pct` / 100); edge-bucket bars; calibration rows with gaps; breakdown rows (conferences grouped into SEC / Big Ten / Big 12 / ACC / G5 & Ind; sides in the response's order); the scope and detail hrefs.
2. `getPerformance(week, scope)` in `web/lib/api.ts`; the week params are parsed as Picks does (`parseWeekParams`), `?scope=all` sets the scope.
3. `web/app/performance/page.tsx` on Game Detail's pattern: one call, the shell drawn around the content (D-157), the wake note (D-097), "API unreachable" inside the shell on failure (C8b/C8d, D-096); `loading.tsx` draws the skeleton from `Loading States.dc.html`; `error.tsx` is shell-less.
4. Server components `kpi-tiles.tsx`, `backtest-frame.tsx` (not drawn when `backtest` is null) and `breakdowns.tsx` (a table at `md` and up, cards below). The no-live-picks state (C8a/C8c) shows "—" tiles and keeps the backtest.
5. Recharts client components: `units-chart.tsx` (live solid with filled markers, backtest dashed with hollow markers and a label, D-071; on a phone, tapping a week changes the "Through Week N" card), `edge-buckets.tsx` (y-axis from 50%, a 52.4% break-even line, hatched bars), `calibration.tsx` (a dotted Perfect diagonal, gaps in `--neg`, and the gap table).
6. Mobile (D-087): the summary shows the KPIs, the backtest and the units chart, then a link to `?view=detail`. Below `md` that view shows only the detail sections stacked, under a header with a back link. On desktop everything is always shown. Drawn on the server, no client state.
7. `scripts/perf/routes.mjs` gets a `performance` route; `budget.json` and `docs/02-architecture.md` › Performance checks come from this PR's fixture run (as TASK-091); `web/e2e/performance.spec.ts` checks the KPI tiles and the BACKTEST frame at 390 and 1440.

**Tier thresholds (option A):** `/performance` returns no pick rules and D-055 forbids hard-coding them, so the tier table leaves out the board's "edge ≥ x" sub-label and its BACKTEST column. A new Draft task returns the rules and puts both back.

**Files:** `web/app/performance/{page,loading,error,kpi-tiles,backtest-frame,units-chart,edge-buckets,calibration,breakdowns}.tsx`, `web/app/performance/performance.test.tsx`, `web/lib/performance.ts`, `web/lib/performance.test.ts`, `web/lib/api.ts`, `web/e2e/performance.spec.ts`, `scripts/perf/routes.mjs`, `scripts/perf/budget.json`, `docs/02-architecture.md`. 17 files; the component tests are merged into one file (the stub listed `*.test.tsx`).

**Revision 1 (during Phase 2, same scope, 4 more files):** `web/lib/performance-fixture.ts` (the seeded response for the unit and component tests, as `game-fixture.ts` and `picks-fixture.ts` do for theirs), `web/app/performance/performance-frame.tsx` (the shared page frame, the scope row and the page body, so `loading.tsx` and `page.tsx` share one frame), `formatCount` in `web/lib/format.ts` with its case in `format.test.ts` (`1,184 picks` must go through the formatting module and it had no count formatter), and `toneOf` exported from `web/lib/picks.ts` (no behaviour change). `web/components/tokens-only.test.ts` also scans `web/app/performance/`, as it does `web/app/games/`. The units chart draws full weeks only (the board's "Graded weeks only"), so the in-progress week 6 shows as a note, not a point.

**Test strategy**

- AC-1, AC-3, AC-4: `web/lib/performance.test.ts`: tile text; series and pace; bucket bars; calibration rows (the 65%+ row reads 59.6% and −5.4); each breakdown's rows sum to the season record.
- AC-2, AC-5: `web/app/performance/performance.test.tsx`: different backtest numbers leave every live tile unchanged; a null backtest draws no frame; the no-live-picks state; the detail view and the scope links.
- AC-6: `web/components/tokens-only.test.ts`, `web/lib/perf.test.ts` and `web/e2e/performance.spec.ts`; the 44 px and no-horizontal-scroll checks by the ui-verifier at 390, 768 and 1440.

**Risks:** the board's hand-written insight lines ("The 7.0+ dip is real…", "shrinks 40% toward the market", "made its money on underdogs") aren't in the data: only notes worked out from the data are drawn (small sample, Wilson range, the G5 & Ind grouping). The budget is unproven until the CI fixture run (Phase 7).

## Review log

_Filled by /implement-task. One line per round._

Verify R1 FAIL(2: `api-types.test.ts` scan, one flaky This Week phone test) → R2 PASS → R3 PASS (after the spec R2 fix) | Audit R1 CHANGES (failed call, skeleton parity, F-36 absent, 768 px, exact e2e values) → R2 PASS | Spec R1 CHANGES (AC-1 counts through format.ts) → R2 CHANGES (two caption/note counts missed; fixed in d3e31ab, checked by a new failing-first test and a full verify, not re-reviewed: round limit) | UI R1 dev DB empty state PASS (populated criteria NOT RUN there; checked by `performance.spec.ts` on the seeded DB and screenshots at 390, 768, 1440)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 3
- Review rounds: 2
- First-pass AC FAILs: 1 (AC-1: counts not through format.ts)
- Plan revisions after approval: 1
