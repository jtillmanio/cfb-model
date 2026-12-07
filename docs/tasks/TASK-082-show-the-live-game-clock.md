---
id: TASK-082
title: Show the live game clock on This Week and the Contest slate
status: Review
depends_on: [TASK-074]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: approved
planned_at_commit: 29c1f5e
---

# TASK-082 — Show the live game clock on This Week and the Contest slate

## Goal

A game in progress shows its score and the clock ("Live: OSU 24, PUR 3 · Q3 9:12") wherever the design draws a live row, so you can follow a pick while it's being played.

## Context

- Task list: `docs/08-tasklist.md` › M6 › M6.14.
- Data model: `docs/03-data-model.md` › Games & market: `games.period` and `games.clock` (migration `0009`), set by the `scores` job while a game is `in_progress` and NULL otherwise (D-178).
- Design: `design/sample-data.md` § 1 (the live row "Live: OSU 24, PUR 3 · Q3 9:12"); `design/handoff/designs/This Week Wireframe.dc.html`, `Contest Mobile.dc.html`, `Team Desktop.dc.html` and `Team Mobile.dc.html` draw live rows. The plan confirms which screens are in scope against the `Pass … .dc.html` boards.
- Decisions: D-158 (`/slate`), D-171/D-174 (the contest page's response), D-178 (the clock columns: `clock` is CFBD's string as given, e.g. `09:12`, so the API passes it through; overtime periods are 5 and up).
- *From TASK-074 (PR #171):* the clock columns are filled during game windows, but no API response carries them: `/slate`'s `status` is there (`api/slate.py`), `period` and `clock` aren't, and the contest page has neither. Showing them is this task.
- Product: `docs/01-product.md` › F-32 AC-2 (a live pick that's behind shows as live, never as lost, until final).

## Acceptance criteria

Each item names an observable result and an expected value or state.

- [x] AC-1: `GET /api/py/slate` returns `period` and `clock` for each game: on the fixture's in-progress Ohio State–Purdue row `3` and `"09:12"`, and `null` on a final or scheduled game (API test).
- [x] AC-2: The contest page's response carries the same two fields for each slate game (API test on a contest game in progress).
- [x] AC-3: This Week's row for an in-progress game reads "Live: OSU 24, PUR 3 · Q3 9:12" (the design's copy), a final one "Final", and a period of 5 or more shows "OT" (Vitest on the formatter, and the This Week e2e on the fixture row).
- [x] AC-4: The Contest slate shows the same live text on an in-progress game, and a pick on it that's behind shows as live, never as lost (F-32 AC-2; e2e on the fixture).
- [x] AC-5: The generated API types (`web/` openapi types, D-155) include the new fields, and the `api-types` Vitest check passes.

## Out of scope

- Filling the clock (the `scores` job, TASK-074).
- Game Detail's live view (M7.7 builds Game Detail's live/final status band, from the same columns), play-by-play or a win-probability chart.
- Refreshing a page by itself while games are live (the page shows what the last load fetched).

## Files likely touched

- `python/api/src/api/slate.py`, `python/api/src/api/contest.py` — the fields
- `python/api/tests/test_api_slate.py`, `python/api/tests/test_api_contest.py`
- `python/db/seeds/fixture/…` — the fixture's live rows get their period and clock
- `web/` — the generated types, the live-text formatter, This Week's and the Contest slate's row
- `web/e2e/…` — the This Week and Contest journeys

## Verification

- Automated: the API tests and the Vitest and e2e cases named in the ACs.
- Manual: `pnpm dev` with the fixture clock on Saturday of week 6 → This Week shows "Live: OSU 24, PUR 3 · Q3 9:12" on the Ohio State–Purdue row.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- Record the live line's copy (leader first, away first on a tie; `OT`/`2OT` with no clock) as a decision (approved at plan) → docs/decisions.md § D-187
- The Contest slate's model pick state follows the page's ranking now, not the top N `contest_results` fixed at the week's first kickoff (D-171); an API flag would be needed to follow the latter → docs/decisions.md § D-187 (Revisit if)
- ui-verifier saw differences from the This Week boards that predate this task (the TV sub-label under the clock, the star and TV columns, the Slate/Best lines tabs) → not tracked: not part of this task's ACs, and the owner can raise them
- One full-suite e2e run failed `web/e2e/contest.spec.ts` TASK-081 AC-2, AC-3 on the desktop project (`model-cell` bounding box null); it passed when that one test was rerun and in three later full runs → not tracked: not reproduced, cause not found; if it recurs it belongs to TASK-081's test

## Plan

Approved 2026-12-04 with option A (the boards' layout; the AC-3 string is the status cell's accessible text).

**Design reading.** `design/sample-data.md` § 1 writes the live row as one string, "Live: OSU 24, PUR 3 · Q3 9:12". The boards draw it apart: This Week Desktop and Mobile put a live dot and `Q3 9:12` in the status cell (`r.clock`), This Week Tablet puts `Live` above `Q3 9:12`, and the scores stay in the team lines. Contest Mobile draws `● Q3 9:12 · OSU 24, PUR 3` with "Behind by 6 · needs 28+". The design rules layout, so the rows follow the boards; the AC-3 string is built by the formatter and is the status cell's accessible text (owner, option A). Both copies put the leader first (`OSU 24, PUR 3`, `IOWA 10, WIS 7`).

**Steps**
1. API: `SlateGameOut` and `ContestGameOut` gain `period: int | None` and `clock: str | None`, read from `g.period` and `g.clock` in each `GAMES_SQL`; `clock` passes CFBD's string through (D-178).
2. Fixture: `week6.json` gives OSU–Purdue `period: 3, clock: "09:12"` and Iowa–Wisconsin `period: 2, clock: "02:41"`; `engine/fixture.py` `_upsert_games` passes them to `upsert_games` (absent keys stay NULL).
3. Types: regenerate `web/lib/api-types.ts` (`pnpm --dir web api:types`); add the fields to the web test fixtures.
4. Formatter (`web/lib/format.ts`): the clock string `MM:SS` or `H:MM:SS` → `Q3 9:12`; period 5 `OT`, 6 `2OT`, … with no clock (college overtime is untimed); anything unparsable shown as given; the score leader first, away first on a tie; the full line `Live: OSU 24, PUR 3 · Q3 9:12`, and plain `Live` with no period.
5. This Week (`web/lib/slate.ts`, `(this-week)/slate.tsx`): the row carries the clock text and the live line; the status cell draws the dot + `Q3 9:12` at phone and desktop and `Live` above `Q3 9:12` at tablet, as the boards do, with the full line as its accessible text; `Final` unchanged.
6. Contest slate (`web/lib/contest.ts`, `contest/ranked-slate.tsx`): a locked in-progress game shows `● Q3 9:12 · OSU 24, PUR 3` in place of "Locked"; with your entry, else the model's top-N side, on it, the pick's live state: `Behind by 6 · needs 28+`, `Covering` or `On the number`, never lost (F-32 AC-2).
   - *Revised during implementation (plan revision 1):* "Locked" stays in the Locks-in cell and the live text is a strip below the row, as Contest Mobile draws it (the clock and score on the left, `Behind by 6` / `needs 28+` on the right). The wide table has no column that fits `● Q3 9:12 · OSU 24, PUR 3`, and "Locked" is still true of the row.
   - *Revised during implementation (plan revision 2):* the model's side counts when fewer than `picks_per_period` games *with a model* rank above the game by D-174's order (cover probability, edge size, kickoff, game), over the week's games, counting only games both of whose teams are FBS (D-047, as the API's `_pickable`). Spec review found that `rank <= picks` was wrong: `rank` counts NFL rows on their market-implied % and FBS-vs-FCS games the model never picks, and a locked game's `top_n` is always false. This is the page's ranking now, which can differ from the top N `contest_results` fixed at the first kickoff (D-171).

**Files**
- `python/api/src/api/slate.py`, `python/api/src/api/contest.py`: the fields
- `python/api/tests/test_api_slate.py`, `python/api/tests/test_api_contest.py`: AC-1, AC-2
- `python/db/seeds/fixture/week6.json`: the live rows' period and clock
- `python/engine/src/engine/fixture.py`: pass period and clock to `upsert_games` (not in "Files likely touched")
- `web/lib/api-types.ts`: regenerated
- `web/lib/format.ts`, `web/lib/format.test.ts`: the live-line formatter
- `web/lib/slate.ts`, `web/lib/slate.test.ts`, `web/app/(this-week)/slate.tsx`: This Week's status cell
- `web/lib/contest.ts`, `web/lib/contest.test.ts`, `web/lib/contest-fixture.ts`, `web/app/contest/ranked-slate.tsx`, `web/app/contest/ranked-slate.test.tsx`: the Contest slate's live row
- `web/e2e/this-week.spec.ts`, `web/e2e/contest.spec.ts`: the journeys

**Test strategy**
- AC-1: `test_api_slate.py`: OSU–Purdue `3` / `"09:12"`; a final and a scheduled game `null`.
- AC-2: `test_api_contest.py`: OSU–Purdue on the contest week `3` / `"09:12"`; a scheduled game `null`.
- AC-3: `format.test.ts` (live, final, OT, 2OT, no clock, tie); `this-week.spec.ts` on the Purdue row (visible `Q3 9:12`, accessible "Live: OSU 24, PUR 3 · Q3 9:12").
- AC-4: `contest.test.ts` (behind → "Behind by 6 · needs 28+", never lost); `contest.spec.ts` on OSU–Purdue.
- AC-5: the existing `web/lib/api-types.test.ts`.

**Risks / open questions**
- AC-4 rests on the model's top-N pick on OSU–Purdue (the fixture has no entry of yours there; adding one would break the "2 of 4" checks). Confirm the fixture ranks OSU in the top N before building on it.
- CFBD's clock format is undocumented; the parser takes `MM:SS` and `H:MM:SS` and shows anything else as given.

**Size check:** 19 files, no schema change (migration `0009` added the columns). Within the project's 20-file limit.

**Follow-ups (approved at plan):** the leader-first score order and the OT copy, as a candidate decision for `docs/decisions.md` at close-out.

## Review log

Verify R1 FAIL(2: ruff E501 in a test docstring; one e2e flake) → R2 PASS → R3 PASS | Audit R1 PASS (AC-5's drift check discriminates only with `api-types.ts` reverted alone; the status cell's markup got a component test) | Schema R1 APPROVE | UI R1 PASS for AC-3 at phone, tablet and desktop; AC-4 NOT RUN (the dev sign-in user has no contest on the dev server; the e2e covers it at phone and desktop) | Spec R1 CHANGES(2: model side by `rank`; plan step 6 unrecorded) → R2 CHANGES(1: FBS-vs-FCS games counted) → R3 APPROVE (round 3 allowed by the owner)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 3
- Review rounds: 3 (spec; schema 1, UI 1; the limit is 2, round 3 allowed by the owner)
- First-pass AC FAILs: 0
- Plan revisions after approval: 2 (step 6: the live strip's placement; the model-pick rule)
