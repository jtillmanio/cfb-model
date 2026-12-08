---
id: TASK-091
title: Build Game Detail: The Number, line movement and status states
status: Ready
depends_on: [TASK-090, TASK-087]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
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
- *From TASK-090 (feat/090-games-endpoint):* the large Game Detail instance for the Lighthouse route is NC State @ Michigan State (`source_id` `2026-w6-ncst-msu`, still to play at the fixture time): 20 line pulls and six pick-history rows (C, B, A, B, C, then a pass), from `python/db/seeds/fixture/week6_detail.json`. Texas vs Oklahoma (`2026-w6-tex-ou`) is the small one.
- *From TASK-090 (feat/090-games-endpoint):* the Game Detail header in the design shows an ATS record beside the straight-up record; `/games/{id}` serves only each team's W-L before the game (`away.wins`/`losses`, `home.wins`/`losses`, D-192). Drawing ATS needs the endpoint extended (a per-team read of `game_market` over the season's finals) or the header trimmed; the plan decides with the owner.

## Acceptance criteria

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, tapping Texas vs Oklahoma on This Week opens `/games/<id>`. At 1440 and 390 px, The Number is above the fold and shows Market TEX −6.5 (opened TEX −7, with a sparkline), Model TEX −1.3, Edge +5.2 OU with tier A, the cover %, Win TEX n% · OU n%, and "Picked at OU +6.5 · now OU +6.5 · CLV 0.0", each from the response through `format.ts`. `web/e2e/game-detail.spec.ts` runs journey 2 at 390 and 1440.
- [ ] AC-2: The Line movement card is a Recharts step chart through every snapshot in the response, in order (Sun −7 → … → Sat −6.5), with a kickoff marker and the pick's point marked. A past-season game shows only two dots, open and close, joined by a dashed line and labelled as such, not as an error (component test).
- [ ] AC-3: Purdue @ Ohio State shows the live status band (score, Q3 9:12) and The Number reads "Pregame · frozen at kickoff". UNLV @ Boise State shows the final band with 24–31 and its pick's result. Furman @ Clemson shows "No line yet" with the model's line and no edge or tier. Michigan @ Northwestern shows its edge as plain muted text with no tier (not a pick). Each matches its C3 frame.
- [ ] AC-4: With the shell's `calibrated` false, The Number's cover % carries the UNCALIBRATED badge and dotted underline from TASK-087's helper. With it true, it doesn't.
- [ ] AC-5: `loading.tsx` draws the skeleton at the loaded size, a failed call draws the error state inside the shell with no saved copy (D-096), and an unknown game id shows a not-found page inside the shell, not a 500.
- [ ] AC-6: At 390, 768 and 1440 px there's no horizontal scroll and every tap target in `main` is at least 44 px. Tokens only (`tokens-only.test.ts` passes, chart colours included). `scripts/perf/routes.mjs` has a small and a large Game Detail route, and `budget.json` their budgets from this PR's fixture run.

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
