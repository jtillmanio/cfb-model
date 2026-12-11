---
id: TASK-091
title: Build Game Detail: The Number, line movement and status states
status: Review
depends_on: [TASK-090, TASK-087]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: approved
planned_at_commit: e79aa34
---

# TASK-091 — Build Game Detail: The Number, line movement and status states

## Goal

Tapping a game opens its detail page. Above the fold is The Number: the market line and where it opened, the model's line, the edge, cover and win chances, the tier, and how the pick has done since it was made. Below it, a chart steps through every line move up to kickoff. A live, final, no-line or not-a-pick game says so plainly.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.7.
- Screen: S-03 (`docs/05-ui-design-brief.md` › Screen inventory; › Screens › 2. Game Detail).
- Design: `design/handoff/designs/Game Detail Desktop.dc.html`, `Game Detail Mobile.dc.html`, `Game Detail States.dc.html` (`layout`, `game` texou / furclem / minw, `status` upcoming / live / final); board `Game Detail.dc.html`; `Pass C1 - Slate Contest Game.dc.html` C3a/C3e (live), C3b/C3f (final), C3c/C3g (no line yet, FCS), C3d/C3h (not a pick); light mode `Pass D - Light Mode.dc.html` (D03); skeleton in `Loading States.dc.html`, failed panel in `Empty and Error States.dc.html`; the GameStatusBand component (Components board, "Added in pass 2026-10-07"); the past-season open/close cell in `Market Extras.dc.html`; data in `game-detail-data.js`.
- Reference screenshots: `design/handoff/screenshots/05-game-detail-desktop.png`, `06-game-detail-mobile.png`.
- Product: `docs/01-product.md` › Observable outcomes › F-05 AC-1, F-06 AC-2, F-10 AC-1.
- Architecture: `docs/02-architecture.md` › End-to-end journeys › 2 ("This Week → Texas vs Oklahoma: The Number reads 'TEX −6.5 · TEX −1.3 · +5.2 OU · 63%'"), › Performance checks (Game Detail adds a small and a large instance, each its own route, D-101/D-125).
- Decisions: D-006 (charts are Recharts), D-061, D-063, D-068, D-071, D-096, D-140, D-157, D-163 (past-season cell), D-187 (how a game in progress reads).
- **Data:** TASK-090's `GET /api/py/games/{id}`. This Week's rows already link to `/games/<id>` (`web/lib/slate.ts`). The cover % goes through TASK-087's UNCALIBRATED helper.
- **Numbers come from the response.** Journey 2's "63%" is the board's. The screen prints the API's cover %. If the fixture gives another number (TASK-056 found 60.6% where the board drew 59%), fix journey 2's text in `docs/02-architecture.md` in this PR (02 ranks below the task file).
- **First Recharts chart (D-006).** Recharts isn't installed yet (`web/package.json`). Whichever of this task and TASK-089 (Performance) lands first adds it with `pnpm add` (the lockfile changes only through pnpm) and records the JS bytes it adds; the other reuses it.
- **Lighthouse route ids** need a stable path. Game ids are database ids and are never derived from load order (hard rule 3), so the plan decides how `routes.mjs` names the small and large games (e.g. resolve the id by the fixture's `source_id` when measuring).
- **Pattern to copy:** This Week's page, loading and error handling (`web/app/(this-week)/`), `web/components/market-cell.tsx` and `sparkline.tsx`, `edge-pill.tsx`, `tier-badge.tsx`, `team-chip.tsx`.
- *From TASK-090 (PR #199):* the large Game Detail instance for the Lighthouse route is NC State @ Michigan State (`source_id` `2026-w6-ncst-msu`, still to play at the fixture time): 20 line pulls and six pick-history rows (C, B, A, B, C, then a pass), from `python/db/seeds/fixture/week6_detail.json`. Texas vs Oklahoma (`2026-w6-tex-ou`) is the small one.
- *From TASK-090 (PR #199):* the Game Detail header in the design shows an ATS record beside the straight-up record; `/games/{id}` serves only each team's W-L before the game (`away.wins`/`losses`, `home.wins`/`losses`, D-192). Drawing ATS needs the endpoint extended (a per-team read of `game_market` over the season's finals) or the header trimmed; the plan decides with the owner.

## Acceptance criteria

- [x] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, tapping Texas vs Oklahoma on This Week opens `/games/<id>`. At 1440 and 390 px, The Number is above the fold and shows Market TEX −6.5 (opened TEX −7, with a sparkline), Model TEX −1.3, Edge +5.2 OU with tier A, the cover %, Win TEX n% · OU n%, and "Picked at OU +6.5 · now OU +6.5 · CLV 0.0", each from the response through `format.ts`. `web/e2e/game-detail.spec.ts` runs journey 2 at 390 and 1440.
- [x] AC-2: The Line movement card is a Recharts step chart through every snapshot in the response, in order (Sun −7 → … → Sat −6.5), with a kickoff marker and the pick's point marked. A past-season game shows only two dots, open and close, joined by a dashed line and labelled as such, not as an error (component test).
- [x] AC-3: Purdue @ Ohio State shows the live status band (score, Q3 9:12) and The Number reads "Pregame · frozen at kickoff". UNLV @ Boise State shows the final band with 24–31 and its pick's result. Furman @ Clemson shows "No line yet" with the model's line and no edge or tier. Michigan @ Northwestern shows its edge as plain muted text with no tier (not a pick). Each matches its C3 frame.
- [x] AC-4: With the shell's `calibrated` false, The Number's cover % carries the UNCALIBRATED badge and dotted underline from TASK-087's helper. With it true, it doesn't.
- [x] AC-5: `loading.tsx` draws the skeleton at the loaded size, a failed call draws the error state inside the shell with no saved copy (D-096), and an unknown game id shows a not-found page inside the shell, not a 500.
- [x] AC-6: At 390, 768 and 1440 px there's no horizontal scroll and every tap target in `main` is at least 44 px. Tokens only (`tokens-only.test.ts` passes, chart colours included). `scripts/perf/routes.mjs` has a small and a large Game Detail route, and `budget.json` their budgets from this PR's fixture run.

## Out of scope

- Drivers, the margin distribution, unit matchup and the disabled manual adjustment (TASK-092).
- Weather, the star, head-to-head and recent form.
- Panels below The Number for the live, final, no-line and not-a-pick states (TASK-092 decides those).

## Files likely touched

- `web/app/games/[id]/page.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx` — new
- `web/app/games/[id]/the-number.tsx`, `line-movement.tsx`, `status-band.tsx` — new
- `web/app/games/[id]/the-number.test.tsx`, `line-movement.test.tsx` — new component states
- `web/lib/game.ts`, `web/lib/game.test.ts` — new: the panel's text, the chart's steps
- `web/lib/api.ts` — `getGame`
- `web/package.json` (and `pnpm-lock.yaml` through `pnpm add`) — Recharts, if this task lands first
- `web/e2e/game-detail.spec.ts` — new: journey 2
- `scripts/perf/routes.mjs`, `scripts/perf/budget.json`, `docs/02-architecture.md` › Performance checks (and › End-to-end journeys › 2, if its cover % differs)

## Verification

- Automated: `pnpm --dir web exec vitest run lib/game.test.ts app/games` and `pnpm --dir web exec playwright test e2e/game-detail.spec.ts` pass; `web/lib/perf.test.ts` passes with the new routes.
- Manual (ui-verifier, at 390, 768 and 1440 against `05-game-detail-desktop.png` and `06-game-detail-mobile.png`): open Texas vs Oklahoma from This Week → expected: The Number as in AC-1; then Purdue @ Ohio State → expected: the live band and "Pregame · frozen at kickoff".

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- The header's ATS records and the "Recent form vs the spread" card need each team's results against the line before the game, which `/games/{id}` doesn't serve; the header shows W-L only (approved at plan). The "Backtest check" sentence, first listed here too, was built from `shell.calibration_bin` (plan revision) → docs/tasks/TASK-094-game-detail-ats-and-recent-form.md (new, Draft), stub in docs/08-tasklist.md § M7 › M7.10
- "Plain English / Show the math" and its formula lines → not tracked: TASK-092 AC-1 owns them (approved at plan)
- The Market cell's sparkline has no day labels under it (the board draws Sun / Tue / Thu / Sat; ui-verifier nit) → docs/tasks/TASK-094-game-detail-ats-and-recent-form.md § Context
- Recharts added and the Game Detail build choices (sizing, token colours, labelling, fixed Lighthouse ids guarded by e2e, W-L-only header) → docs/decisions.md § D-194
- UNLV @ Boise State, the fixture's only final, has no pick, so AC-3's "its pick's result" can't show on the seeded DB: the page reads "UNLV 24 · BSU 31" under FINAL and "No pick · UNLV +10 covered". The final band with a graded pick (✓ Covered, Final CLV, Units; board C3b) is proven by `game.test.ts` (`bandView`) and the `StatusBand` render test in `the-number.test.tsx`, both on the UNLV game with a won pick added → not tracked: accepted as is by the owner (2026-12-11), AC-3 met by the e2e no-pick final plus those tests

## Plan

_Approved 2026-12-11 by the owner, with both recommendations: the header shows W-L only (ATS goes to a new Draft task), and the Lighthouse routes use the fixture's fixed game ids, guarded by the e2e spec._

**Steps**
1. `web/lib/api.ts`: `getGame(id)`; a 404 returns `null`. `web/lib/game.ts` (+ `game.test.ts`, written first): the response type, The Number's text (market, opener, model line, edge, cover, win split, "Picked at … · now … · CLV …", frozen/no-line/not-a-pick variants), the status band's facts (live covering-by from score and line, final result, CLV, units, straight up), the explainer sentence, the gap line's positions, and the line chart's steps (favourite's side, change points, pick point, kickoff; past season = open and close only). All text through `format.ts`.
2. `web/app/games/[id]/page.tsx`: This Week's pattern: one call, `raceWakeNote`, a failed call → `AppShell state="error"` + `ApiUnreachable`; nav marks This Week. A non-numeric id or a 404 → `notFound()` → `not-found.tsx` inside the shell. `loading.tsx` at the loaded size (pulse off under reduced motion); `error.tsx` the shell-less fallback.
3. Header (in the page): breadcrumb, teams with rank and W-L, `vs`/`@` with the neutral `N`, kickoff, venue. No ATS, weather, star or Math toggle.
4. `the-number.tsx`: the panel and its gap line (model vs market on one axis, the edge as a bar) and the explainer; cover % through `CoverPercent`/`CoverLabel` (TASK-087); edge pill + `TierBadge` only for a pick; muted text otherwise.
5. `status-band.tsx`: live (LIVE · clock, away-first score, … Covering/Not covering) and final (FINAL, score, ✓/✗ result, CLV, units, straight up), per Game Detail States / C3.
6. `line-movement.tsx` (client): `pnpm --dir web add recharts`; a step line through every snapshot, labels where the line changed, kickoff `ReferenceLine`, the pick's `ReferenceDot`; past season: two dots joined by a dashed line, captioned as open and close only. Colours are `var(--…)` tokens. At 1440 the card sits in the board's right column.
7. Tests: `the-number.test.tsx` (states, AC-4 calibrated on/off), `line-movement.test.tsx` (steps in order, kickoff, pick point, past season); `web/e2e/game-detail.spec.ts` at 390 and 1440 (journey 2 tapped from This Week, the four C3 games, unknown id, failed call, no side scroll, 44 px targets, and the two Lighthouse paths land on their games).
8. `scripts/perf/routes.mjs`: `game-detail` (Texas vs Oklahoma) and `game-detail-large` (NC State @ Michigan State) at the fixture's ids; `budget.json` and `docs/02-architecture.md` › Performance checks from this PR's fixture run; › End-to-end journeys › 2 corrected if the fixture's cover % isn't 63%.

**Files:** `web/lib/{api,game,game.test}.ts`; `web/app/games/[id]/{page,loading,error,not-found,the-number,status-band,line-movement}.tsx` and `{the-number,line-movement}.test.tsx`; `web/package.json`, `pnpm-lock.yaml` (via pnpm); `web/e2e/game-detail.spec.ts`; `scripts/perf/{routes.mjs,budget.json}`; `docs/02-architecture.md`. About 19 with the lockfile.

**Test strategy:** AC-1 → e2e journey 2 + `game.test.ts`; AC-2 → `line-movement.test.tsx`; AC-3 → `the-number.test.tsx` + e2e; AC-4 → `the-number.test.tsx`; AC-5 → e2e (unknown id, failed call) + loading at size by ui-verifier; AC-6 → e2e widths/targets, `tokens-only.test.ts`, `perf.test.ts`.

**Risks:** Recharts adds client JS (recorded with the budget). The board's backtest-check sentence is left out (no data). "Kicks off in …" follows whatever clock This Week uses.

**Revisions after approval:** (1) the backtest-check sentence is built after all, from `shell.calibration_bin`, when the cover % falls in the bin; (2) the header moved to `game-header.tsx`; (3) `web/lib/game-fixture.ts` holds the API's responses for the component tests; (4) `TierBadge` gained an `lg` size; (5) `tokens-only.test.ts` scans `web/app/games/` and `cover-percent.test.tsx` lists `the-number.tsx`; (6) `e2e/shell.spec.ts` gained the one-call and API-down tests for `/games/9`; (7) `format.ts` gained `formatMargin` and `formatPercent` so every number on the page goes through it (spec review R1). There is no "kicks off in …": the web side has no clock (D-192).

## Review log

_Filled by /implement-task. One line per round._

- Verify R1 PASS → R2 PASS (after review fixes) | Audit R1 PASS but AC-6 budgets UNPROVEN (filled from the CI fixture run, Phase 7) | Spec R1 CHANGES (numbers not through format.ts, AC-3 SPEC GAP, D-194 cells, bullet 4) → R2 APPROVE (AC-6 budgets pending) | UI R1 NOT RUN (dev DB at migration 0005, behind the code) → R2 PASS on the production build against the seeded test DB (3 nits fixed, 1 to TASK-094)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 2
- Review rounds: 2
- First-pass AC FAILs: 1 (AC-1: the win split not through format.ts); AC-3 a spec gap the owner accepted; AC-6 budgets filled from the PR's fixture run (Phase 7)
- Plan revisions after approval: 7 (listed under Plan › Revisions after approval)
