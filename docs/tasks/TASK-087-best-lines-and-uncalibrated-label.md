---
id: TASK-087
title: Build the Best lines board on Picks and This Week, with the UNCALIBRATED label
status: Ready
depends_on: [TASK-085, TASK-086]
size: M
model: sonnet
autonomy: unattended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-087 — Build the Best lines board on Picks and This Week, with the UNCALIBRATED label

## Goal

Picks and This Week each get a Best lines view: every upcoming game ranked by the model's cover % at the better of the market line and the contest's line, written as the bet, with a cutoff where the pick threshold falls. Until the shown version passes its calibration check, every cover % in the app carries an "UNCALIBRATED" label, and the label goes away everywhere at once when it passes.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.3.
- Screens: S-07 Picks (Best lines tab) and S-01 This Week (Slate · Best lines) (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 3. Picks).
- Design: `design/handoff/designs/Picks Desktop.dc.html` and `Picks Mobile.dc.html` (`tab` best, `source` both / splash, `calibration` uncalibrated / calibrated); `This Week Desktop.dc.html` / `This Week Mobile.dc.html` (`view` best, `week` bestEmpty / noLines); board `This Week.dc.html` frame 1b; `Pass C2 - Rankings Team Picks Lab.dc.html` C7c / C7g (Best lines empty); data in `picks-data.js` (`best`).
- Reference screenshots: `design/handoff/screenshots/11-picks-desktop.png`, `12-picks-mobile.png`, `01-this-week-desktop.png`, `02-this-week-mobile.png`.
- Product: `docs/01-product.md` › Observable outcomes › F-07 AC-1 to AC-3, F-04, F-37 AC-2.
- Architecture: `docs/02-architecture.md` › End-to-end journeys › 5 ("Picks › Best lines → the 'Splash only' chip drops Iowa, Kentucky, Northwestern and Utah"), › Test-only sign-in and clock (Thu 2026-10-08 10:00 PM ET is the Best lines clock; e2e's contest servers already run at it, `web/playwright.config.ts`).
- Model: `docs/04-model.md` § 9 (the calibration check); `docs/model-guide.md` § 11 (why v1 shows "uncalibrated").
- Decisions: D-061, D-063, D-068, D-071, D-077, D-144, D-159 (This Week's layout per width), D-174/D-175 (the contest the page reads).
- **Data:** TASK-085 serves best lines on `/picks` and `/slate` (each row has the market line and the contest line with their covers, so the source chips re-rank on the client), and puts `calibrated` with the quoted bin in every response's shell block. **The label reads only that flag.** One helper (e.g. in `web/lib/shell.ts` or a `web/components/cover-percent.tsx`) decides it, and every cover % renderer goes through it: This Week's slate rows and cards, the Contest slate (`web/app/contest/ranked-slate.tsx`), Picks › Week (TASK-086) and Best lines. Game Detail (TASK-091, TASK-092) uses the same helper.
- **Numbers come from the response.** F-07's "64%", "63%", "62%" and "MISS +3 (61%)" are sample values; the fixture and `engine.core` decide them (TASK-056 found 60.6% where the board drew 59%). The ACs cite order, sources and lines.
- **Pattern to copy:** `web/app/(this-week)/slate-filters.tsx` and `web/components/filter-chips.tsx` (chips), `data-table.tsx`, the contest slate's cutoff row ("MODEL'S TOP 4", `ranked-slate.tsx`) for the threshold line.
- *From TASK-084 (PR #195):* `web/e2e/contest.spec.ts:405` (TASK-081 AC-2, AC-3, desktop only) is flaky: in the loop over rows with a tier, a row's `[data-slot=model-cell]` `boundingBox()` is sometimes null, and the test fails with "Cannot read properties of null (reading 'x')" (2 of 3 runs with `--repeat-each=3` on 2026-12-07; it passed in an earlier full run the same day). TASK-084 changed no web, API or view code, so it predates it. This task edits `web/app/contest/ranked-slate.tsx`'s cover % and runs that spec: make the loop wait for each row's cells to be visible (or find what re-renders the rows) before relying on it.
- *From TASK-085 (PR #196):* the label's one source is the shell: `shell.calibrated` (false on the fixture and in production today) and `shell.calibration_bin` (`low`, `high`, `count`, `predicted`, `hit_rate` as fractions; fixture 0.625 → 0.589), on every screen's response (D-190). Best lines are `best_lines` on both `/slate` and `/picks` (`BestLinesOut`: `contest` {id, name}, `min_edge_pts`, ranked `rows`), each row with `best` (`market` or `contest`, a tie to the contest) and a quote per line (`spread_home`, `side`, `edge`, `cover_prob`, `tier`, `qualifies`), so the "Splash only" chip re-ranks on `contest` quotes without a second call; `qualifies`/`min_edge_pts` place the cutoff line. At Thu 10 PM the fixture's market line for Texas vs Oklahoma is OU +6 (the Thursday pull), not the design's +6.5.
- *From TASK-086 (feat/086-picks-week-and-past-weeks):* Picks' tab bar is URL-driven (`/picks?tab=…`, `parsePicksTab`, `picksTabs` in `web/lib/picks.ts`, rendered by `PicksTabs` in `web/app/picks/picks-page.tsx`), and `tab=best` is already routed to the Week view. The Best lines tab slots in as a third entry in `picksTabs` with its own panel; the page's single `getPicks` call already returns the best lines (TASK-085), so it needs no second call.

## Acceptance criteria

- [ ] AC-1: Given the seeded DB at Thu 2026-10-08 10:00 PM ET, Picks › Best lines lists the response's rows ranked by cover %, one per game, each written as the bet with a source tag (the contest's name or "Market"), cover %, edge and tier, and the other source's line and cover beside it. Row #1 is OU +7 tagged with the Splash contest, with "Market OU +6.5" and its cover alongside.
- [ ] AC-2: A dashed "Pick threshold · edge ≥ <min edge>" line, with the value from the response's rules (2.5 on the fixture), sits between the last row that clears the rules and the first that doesn't.
- [ ] AC-3: The source chips default to the contest plus Market. Choosing the contest's chip alone ("Splash only") leaves exactly the games with a contest line, each at its contest line and re-ranked: Ole Miss @ LSU now reads MISS +3, and Iowa @ Wisconsin, Kentucky @ Georgia, Michigan @ Northwestern and Kansas State @ Utah are gone. `web/e2e/picks.spec.ts` runs journey 5 at 390 and 1440.
- [ ] AC-4: This Week's Slate / Best lines switch shows the same rows for the week. Its "nothing above the threshold" state (`week` bestEmpty; C7c / C7g on Picks) and "lines not posted yet" state (`week` noLines) are drawn, each with a component test.
- [ ] AC-5: With the shell's `calibrated` false, every cover % on This Week, Picks (Week and Best lines) and the Contest slate carries the "UNCALIBRATED" badge and a dotted underline, and Best lines shows the banner quoting the response's bin ("<predicted>% predicted, <hit>% hit"). With `calibrated` true, none of them shows the badge, the underline or the banner. A test renders each screen's cover % both ways, and the badge comes from one helper (a test fails if a cover % renders without it).
- [ ] AC-6: At 390, 768 and 1440 px there's no horizontal scroll and every tap target in `main` is at least 44 px. Tokens only (`tokens-only.test.ts` passes). The fixture Lighthouse runs for `this-week`, `picks` and `contest` are within budget; a raised budget carries its reason in `docs/02-architecture.md` › Performance checks.

## Out of scope

- The `/picks` and `/slate` best-lines data and the calibration flag (TASK-085).
- Game Detail's cover % (TASK-091 and TASK-092 apply the helper).
- More than one contest or a default-contest setting (M8.7); multi-book best lines (Later).
- Total and moneyline best lines (F-11).

## Files likely touched

- `web/app/picks/best-lines.tsx`, `best-lines.test.tsx` — new
- `web/app/picks/page.tsx` — the Best lines tab
- `web/app/(this-week)/page.tsx`, `slate.tsx` — the Slate / Best lines switch
- `web/components/cover-percent.tsx` (or `uncalibrated-badge.tsx`), with a test — the one helper
- `web/app/contest/ranked-slate.tsx`, `web/app/picks/week-picks.tsx` — cover % through the helper
- `web/lib/best-lines.ts`, `best-lines.test.ts` — new: source chips, re-ranking, threshold row
- `web/e2e/picks.spec.ts` — journey 5
- `scripts/perf/budget.json`, `docs/02-architecture.md` › Performance checks — only if a budget must rise

## Verification

- Automated: `pnpm --dir web exec vitest run lib/best-lines.test.ts app/picks app/contest components` and `pnpm --dir web exec playwright test e2e/picks.spec.ts e2e/this-week.spec.ts e2e/contest.spec.ts` pass.
- Manual (ui-verifier, at 390, 768 and 1440 against `11-picks-desktop.png` and `01-this-week-desktop.png`): at Thu 10:00 PM open Picks › Best lines → expected: OU +7 (Splash) first, the threshold line, the UNCALIBRATED banner; tap "Splash only" → expected: the four market-only games drop and Ole Miss reads MISS +3.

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
