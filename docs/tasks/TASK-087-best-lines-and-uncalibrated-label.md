---
id: TASK-087
title: Build the Best lines board on Picks and This Week, with the UNCALIBRATED label
status: Review
depends_on: [TASK-085, TASK-086]
size: M
model: sonnet
autonomy: unattended
ui: true
plan_status: approved
planned_at_commit: df3207e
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
- *From TASK-086 (PR #197):* Picks' tab bar is URL-driven (`/picks?tab=…`, `parsePicksTab`, `picksTabs` in `web/lib/picks.ts`, rendered by `PicksTabs` in `web/app/picks/picks-page.tsx`), and `tab=best` is already routed to the Week view. The Best lines tab slots in as a third entry in `picksTabs` with its own panel; the page's single `getPicks` call already returns the best lines (TASK-085), so it needs no second call.

## Acceptance criteria

- [x] AC-1: Given the seeded DB at Thu 2026-10-08 10:00 PM ET, Picks › Best lines lists the response's rows ranked by cover %, one per game, each written as the bet with a source tag (the contest's name or "Market"), cover %, edge and tier, and the other source's line and cover beside it. Row #1 is OU +7 tagged with the Splash contest, with "Market OU +6.5" and its cover alongside.
- [x] AC-2: A dashed "Pick threshold · edge ≥ <min edge>" line, with the value from the response's rules (2.5 on the fixture), sits between the last row that clears the rules and the first that doesn't.
- [x] AC-3: The source chips default to the contest plus Market. Choosing the contest's chip alone ("Splash only") leaves exactly the games with a contest line, each at its contest line and re-ranked: Ole Miss @ LSU now reads MISS +3, and Iowa @ Wisconsin, Kentucky @ Georgia, Michigan @ Northwestern and Kansas State @ Utah are gone. `web/e2e/picks.spec.ts` runs journey 5 at 390 and 1440.
- [x] AC-4: This Week's Slate / Best lines switch shows the same rows for the week. Its "nothing above the threshold" state (`week` bestEmpty; C7c / C7g on Picks) and "lines not posted yet" state (`week` noLines) are drawn, each with a component test.
- [x] AC-5: With the shell's `calibrated` false, every cover % on This Week, Picks (Week and Best lines) and the Contest slate carries the "UNCALIBRATED" badge and a dotted underline, and Best lines shows the banner quoting the response's bin ("<predicted>% predicted, <hit>% hit"). With `calibrated` true, none of them shows the badge, the underline or the banner. A test renders each screen's cover % both ways, and the badge comes from one helper (a test fails if a cover % renders without it).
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

- AC-1's "Market OU +6.5" is the design's Saturday line; at Thu 10 PM the fixture's market line is OU +6 (TASK-085's `test_best_lines_at_the_contest_time`). The owner ruled at the plan gate (2026-12-08): the test asserts the response's value, "Market OU +6". (approved at plan) → not tracked: owner's ruling, recorded in this file and the PR
- `BestContestOut` carries only `id` and `name`, so the short source label ("Splash") comes from the contest name's first word. Sending the contest's `platform` (as `ContestOut` does) would remove the guess; that fits the default-contest work (M8.7). (approved at plan) → docs/owner-checklist.md § Approvals
- This Week's All / Picks only filter chips are 32 px tall at 768 and 1440 px: a TASK-057 control this task didn't touch, under the 44 px AC-6 holds new controls to. → docs/owner-checklist.md § Approvals
- Picks › Week shows the UNCALIBRATED strip where its board draws a header badge (Revision 1); the owner may prefer the board's. → docs/owner-checklist.md § Approvals
- The `contest.spec.ts` TASK-081 loop flaked on a box read before the cell rendered; the fix (await `toBeVisible()` first) is judged on its diff, as the flake could not be reproduced. → not tracked: fixed in this PR, nothing left to do
- The Lighthouse fixture budgets (`scripts/perf/budget.json`) were not run locally: the new views render only under `?view=best` and `?tab=best`, and the CI Lighthouse gate measures them. → not tracked: checked by the PR's Lighthouse gate

## Plan

_Written by /plan-batch or /implement-task Phase 1. Approved by the user (plan_status: approved) before any code is written._

Approved by the owner in the `/next-task` session of 2026-12-08 (the args pre-approved the plan), at `df3207e`. Planned on Opus; build on Sonnet (`model: sonnet`, `.claude/project/implement-task.md`).

**Design choices made at planning**
- **The one helper** is `web/components/cover-percent.tsx`: `CoverPercent` (the value, dotted underline when uncalibrated, `data-cover-pct`, `data-calibrated`), `CoverLabel` ("Cover" / "Cover %" plus the `UNCALIBRATED` badge), and `CalibrationBanner` (Best lines' note). Each takes `calibrated: boolean` (and the banner `bin: ShellBinOut | null`) as props; pages read `data.shell.calibrated` once and pass it down. Props, not context: most renderers are server components. The strings stay in `lib/*` (`formatCoverPct`); only the rendering moves.
- **Badge placement follows the boards:** on the Cover column header from 768, and on each card's "Cover" label below 768. The dotted underline goes on every value. Best lines also shows the banner (desktop: the muted strip inside the table; mobile: the dashed box with the badge). The banner reads `shell.calibration_bin`: "In the backtest, games the model rated <predicted>% covered <hit>%." (`formatCoverPct`-style one-decimal percents; the board's second "65%+" clause is dropped because the response has one bin). With a null bin, it shows the sentence without the numbers.
- **Source chips** are a two-option single-select (the board's segmented `srcChips`): "<short> + Market" (default) and "<short> only", where `<short>` is the contest name's first word ("Splash work league" → "Splash"). The row's source tag is `<short>` (trophy icon) or "Market" (activity icon) plus "Not in <short>". The note under the chips uses the full name. With no contest (`best_lines.contest` null) there are no chips and every row is Market.
- **"Splash only"** re-ranks on the client from the `contest` quotes. Rows without a contest quote drop and are listed in the "Not in the contest, so hidden: …" line. Order: cover_prob desc, then edge desc, then the response's order (stable), mirroring `best_lines.ranked`; quotes with no model go last. The other-source cell then shows the market quote, with "better, not in contest" when its cover is higher.
- **Threshold line:** rows whose chosen quote `qualifies` come above "Pick threshold · edge ≥ <min_edge_pts>" (`formatThreshold`); the rest go below it, with "<n> below · shown for comparison". If `min_edge_pts` is null, no line is drawn. Above the line: edge pill and tier badge. Below it: muted edge text and "—".
- **This Week:** a "Slate | Best lines · n" segmented link pair driven by `?view=best` (parsed in `lib/slate.ts`, kept with the week params), so rows stay server-rendered and the page keeps its one call. The Best lines view renders the same `BestLines` board (the same rows and component as Picks) under the board's heading "Best lines to bet now". The This Week board's older Market · Model / Move columns and "spread and total together" are not built: totals are F-11 (out of scope), and the Picks board is the newer pass. The record strip stays; the All / Picks only chips hide in the Best lines view.
- **Empty states** (one component, used on both screens): rows exist but none qualifies → `bestEmpty` / C7c / C7g, the scale icon, "Nothing clears <t> pts right now" plus body and meta, with the rows still listed below the threshold. `rows` empty → `noLines`, the clock icon, "No lines to rank yet" plus body and meta. Copy is from `This Week Desktop.dc.html` (bestNone*) and the Picks board. Sample values are replaced by the response's threshold and model version (`shell.model.version`).
- **Picks tab:** `PicksTab` gains `"best"` (`?tab=best`; `parsePicksTab`, `picksHref`, `picksTabs` returns `best: "Best lines · <rows>"`), with `PicksTabs` rendering three links in the board's order (Week, Best lines, Past weeks).

**Steps**
1. `lib/best-lines.ts` (+ `best-lines.test.ts`): types from `BestLinesOut`; `shortContestName`; `bestRows(best, source)` (choose the quote per source, re-rank, the hidden list); `splitAtThreshold`; `bestRowView` (bet text via `formatBet`/`formatLineNumber` from `spread_home` and `side` with the team abbreviation, the other-source text, edge text, cover text, tier); `bannerText(bin)`. Unit tests use a TASK-085-shaped fixture, including the Ole Miss case (market best under both sources, contest MISS +3 under "only").
2. `components/cover-percent.tsx` (+ `cover-percent.test.tsx`): the three pieces, plus a static test. Under `web/app` and `web/components`, `UNCALIBRATED` and `decoration-dotted` appear only in `cover-percent.tsx`, and every `data-cell="cover"` element renders a `CoverPercent`.
3. `app/picks/best-lines.tsx` (client; + `best-lines.test.tsx`): the chips, banner, desktop grid (board columns: #, Pick, Best line, Source, Other source, Edge, Cover %, Tier, chevron; each row links to `/games/{id}` like the other screens, or is not a link if those rows aren't links today: copy `week-picks.tsx`), the cards below 768, the threshold row, the hidden line, the footer note, and the empty states. Component tests cover AC-1 (order and tags), AC-2 (the threshold position), AC-3 (re-rank and drops), AC-4 (both empty states) and AC-5 (both ways).
4. Picks: `lib/picks.ts` (tab), `app/picks/picks-page.tsx` (three tabs), `app/picks/page.tsx` (best panel; pass `calibrated` to `WeekPicks` too). Update `lib/picks.test.ts` for the tab parsing.
5. `app/picks/week-picks.tsx`: the Cover header, card label and value through the helper (+ `week-picks.test.tsx` both ways).
6. This Week: `lib/slate.ts` (`view` parse/href, + test), `app/(this-week)/page.tsx` (read `view`), `slate.tsx` (switch, Best lines panel, `CoverLabel` in `SlateColumnHeader`, `CoverPercent` in the row, `calibrated` threaded) (+ `slate.test.tsx` both ways and the switch).
7. Contest: `app/contest/ranked-slate.tsx` (header, card label and value through the helper; `calibrated` from the page's shell) (+ `ranked-slate.test.tsx` both ways). Also `app/contest/page.tsx` if it has to pass the flag.
8. e2e: `web/e2e/picks.spec.ts` › "Best lines (journey 5)" against the contest-clock server (Thu 10 PM) at 390 and 1440. It checks row #1 "OU +7" tagged Splash with "Market OU +6" (owner's ruling) and its cover, the threshold line between the last qualifying row and the next, "Splash only" removing Iowa, Kentucky, Northwestern and Utah, Ole Miss reading "MISS +3", and the UNCALIBRATED banner. AC-6 checks (no side scroll, 44px targets) run at 390/768/1440 on Picks › Best lines and This Week › Best lines. `this-week.spec.ts`: the view switch shows the same first row. `contest.spec.ts:405`: fix the flake per the Context note (wait for each row's model cell to be visible before `boundingBox()`).
9. Lighthouse: run the fixture budgets. Raise `scripts/perf/budget.json` only with a reason in `docs/02-architecture.md` › Performance checks.

**Test strategy**
AC-1: `best-lines.test.ts`, `best-lines.test.tsx` and e2e journey 5. AC-2: the component test for the threshold position and e2e. AC-3: the unit re-rank test, the component chip test and e2e at 390 and 1440. AC-4: `slate.test.tsx` (switch, same rows) and the `best-lines.test.tsx` bestEmpty and noLines cases. AC-5: the both-ways tests in `cover-percent.test.tsx`, `best-lines.test.tsx`, `week-picks.test.tsx`, `slate.test.tsx` and `ranked-slate.test.tsx`, plus the static one-helper test. AC-6: e2e scroll and tap checks at three widths, `tokens-only.test.ts` and the Lighthouse workflow on the PR.

**Files** (about 23, no schema; the owner allowed this past the 20-file M limit at the plan gate, 2026-12-08, so AC-5's label lands on every screen at once): the "Files likely touched" list, plus `lib/picks.ts`, `lib/picks.test.ts`, `lib/slate.ts`, `lib/slate.test.ts`, `app/picks/picks-page.tsx`, `app/picks/week-picks.test.tsx`, `app/(this-week)/slate.test.tsx`, `app/contest/ranked-slate.test.tsx`, `app/contest/page.tsx` and the client component between it and `RankedSlate` (to pass `calibrated`), `e2e/this-week.spec.ts`, and `e2e/contest.spec.ts` (the flake fix the Context asks for).

**Revisions after approval** (found while building; each is the smaller change, flagged in the PR for the owner)
1. **Badge placement.** The boards draw the UNCALIBRATED badge on Picks › Best lines (the Cover % header and the banner) and on Picks › Week's table header (a 212 px column there); the This Week and Contest boards draw none. The built columns are narrower than the boards' (Picks › Week's Cover is 130 px at 1440 and 64 px at 768, This Week's 92 and 48, the phone cards' grids about 80), so This Week, Picks › Week and the Contest slate get one `CalibrationNote` strip (the badge and "Cover % ranks games; it isn't proven odds yet.") at the top of the table, and each cover value keeps the dotted underline. Picks › Week therefore differs from its board at 1440 (strip, not the header badge); the owner may prefer the board's there. The helper also exports `CoverLabel` (Best lines' header) and `UncalibratedBadge`. Best lines keeps the header badge and the banner as planned.
2. **Banner wording.** AC-5 quotes "<predicted>% predicted, <hit>% hit", so the banner reads "In the backtest: 62.5% predicted, 58.9% hit." (the plan's sentence, "games the model rated … covered …", is dropped).
3. **Best lines layout breakpoint.** A card below 1440 and the board's table from 1440 (the plan said cards below 768): the board's nine columns need about 850 px and there is no tablet board. One banner above the board at every width.
4. **This Week › Best lines hides the record strip** as well as the All / Picks only chips: the strip is the Picks only filter's button, which does nothing there.
5. **`e2e/this-week.spec.ts` is unchanged.** The Slate / Best lines switch check needs the Thursday 10 PM servers, so it is journey 5's AC-4 test in `picks.spec.ts`.
6. **Every cover % goes through the helper**, not only the cover cells: Picks › Week's "was NN%", the Contest cutoff's "Next best" and the re-paste diff's before and after. That adds `paste-flow.tsx`, `repaste-diff.tsx`, `paste-flow.test.tsx` and `app/contest/page.tsx` (the flag's path to the diff) to the files, and the one-helper test now scans every file that reads a formatted cover value.
7. **Order on This Week:** the record strip, then the Slate / Best lines switch, then the chips, as the board has them.
8. **AC-1's "+6.5" is left as written**: the owner's ruling at the plan gate (the test asserts the response's "Market OU +6") is recorded in Follow-ups, and a task's ACs are never rewritten by Claude.
9. **The Contest pick tray's cover %** ("Model's #1 pick · 64% to cover") also goes through the helper: `trayCard` returns `whyParts` (before, cover, after) beside `why`, `PickTray` takes `calibrated`, and the one-helper test now lists `pick-tray.tsx` among the readers. Found by spec review round 2.

**Risks**
- The badge on every phone card label adds weight; the boards show it on headers and banners. If the ui-verifier or owner finds it noisy, the card label can carry the "Cover*" marker instead (the Picks Mobile board). The dotted underline stays on every value either way.
- Lighthouse on `/` and `/picks`: the Best lines view is only rendered under `?view=best` and `?tab=best`, so the default routes' budgets should not move.

## Review log

Verify R1 PASS (all six steps; lint, typecheck and the web suites re-run after each review fix) | Audit R1 PASS | Spec R1 CHANGES ("was NN%", re-paste diff, cutoff, header wrap, switch order) → R2 CHANGES (pick tray cover %, fixed after R2; no round 3) | UI R1 CHANGES (32 px This Week chips, pre-existing, follow-up)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 1
- Review rounds: 2
- First-pass AC FAILs: 1 (AC-5, "was NN%" unlabeled)
- Plan revisions after approval: 9
