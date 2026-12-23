---
id: TASK-095
title: Return pick rules from /performance
status: Review
depends_on: [TASK-089]
size: M
model: sonnet
autonomy: attended
ui: true
plan_status: approved
planned_at_commit: ad0a693
---

# TASK-095 — Return pick rules from /performance

## Goal

The Performance screen's tier table shows each tier's edge threshold ("edge ≥ x") under its letter and a BACKTEST column with that tier's backtest record, both read from the model version's pick rules that `/performance` returns.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.11.
- Screen: S-08 (`docs/05-ui-design-brief.md` › Screens › 6. Performance).
- Design: `design/handoff/designs/Performance Desktop.dc.html` (the tier table's sub-label and BACKTEST column, e.g. "56.5% · 241").
- Decisions: D-055 (no hard-coded pick rules), D-077 (pick buckets are display only), D-193.
- *From TASK-089 (PR #202):* `/performance` returns no pick rules, so TASK-089 left the tier table without the board's "edge ≥ x" sub-label and BACKTEST column (approved at its plan, option A). The tier backtest record isn't in the summary either: it comes from combining `backtest.pick_buckets` whose ranges match the tier thresholds (A = 5.0–7.0 + 7.0+, B = 3.5–5.0, C = 2.5–3.5, from TASK-088's notes), so the thresholds must come from the response, not the screen. The tier rows live in `web/lib/performance.ts` (`breakdownTables`) and `web/app/performance/breakdowns.tsx`.

## Acceptance criteria

- [x] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/performance` returns the live model version's tier thresholds in a `rules` object, read from the version's stored rules and not constants in the endpoint (pytest asserts the values equal the stored ones).
- [x] AC-2: The tier table shows "edge ≥ <threshold>" under each tier letter, and a BACKTEST column with each tier's record and pick count from `backtest.pick_tiers`, both through `format.ts`, at 390 and 1440 px.
- [x] AC-3: With `rules` missing, no threshold is drawn; with `backtest` or its `pick_tiers` null, no BACKTEST column is drawn (never an empty column). With both missing, the table is drawn as before this task. (Reworded with the owner 2026-12-23: each addition shows on its own.)
- [x] AC-4: Still one API call per page; tokens only (`tokens-only.test.ts`); no hard-coded threshold in `web/` (a test scans for the tier edge values).

## Out of scope

- Changing what a tier means or the pick rules themselves.
- Showing pick rules anywhere other than the tier table.

## Files likely touched

- `python/api/` — `rules` on the performance response and its test
- `web/lib/api-types.ts` (regenerated), `web/lib/performance.ts`, `web/lib/performance.test.ts`
- `web/app/performance/breakdowns.tsx`, `web/app/performance/performance.test.tsx`
- `web/e2e/performance.spec.ts`

## Verification

- Automated: the API test for AC-1; `pnpm --dir web exec vitest run lib/performance.test.ts app/performance`; `pnpm --dir web exec playwright test e2e/performance.spec.ts`.
- Manual: open `/performance` at 390 and 1440 → expected: the tier table shows each tier's threshold and BACKTEST record.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- Record how a tier's backtest record reaches the app: `pick_tiers` in the published summary, not a sum of `pick_buckets` (their ranges fit only the seeded model's tiers) → docs/decisions.md § D-200 (approved at plan)
- Publish v1.1's backtest only after this task merges and is released: publishing the same runs again writes nothing, so an earlier summary would have no `pick_tiers` → docs/owner-checklist.md § Actions (approved at plan)
- `next dev` writes an untracked `web/AGENTS.md` (Next's agent-upgrade reminders) despite `agentRules: false` → not tracked: tooling noise in one dev-server run; by-path staging keeps it out

## Plan

Approved by the owner 2026-12-23 (option A: publish real per-tier records, rather than adding up `pick_buckets`). The approval covers the `pick_tiers` JSON field (no migration), the AC-2 change and the two follow-ups.

**Why not the buckets.** `pick_buckets` are 2.5–3.5, 3.5–5.0, 5.0–7.0 and 7.0+. They add up to tiers only for the seeded model (5.0 / 3.5 / 2.5). The live `efficiency v1.1` has tiers 11 / 9 / 6, so no bucket falls inside a tier. The backtest already gives each pick its tier (`Graded.pick.tier`), so the summary publishes those records.

### Steps

1. **Engine.** `core/backtest_summary.py`: a `PickTier(Tally)` with `tier: A | B | C`, and an optional `pick_tiers: tuple[PickTier, ...] | None = None` on `BacktestSummary` (None: published before the field; `summary_version` stays 1, so stored rows still parse; a tier may not appear twice). `backtest/metrics.py`: each tier's record over the picks `compute` already graded, in A, B, C order; an untiered pick is in none. `publish/backtest.py`: write them. Update the report golden file only if the new `Metrics` field shows up in it.
2. **Seed.** `python/db/seeds/fixture/models.json`: `pick_tiers` for v1.0 and v1.1, consistent with their buckets (v1.0: A 135-105-1 on 241, B 233-196-2 on 431, C 270-240-2 on 512). Re-run `pnpm db:seed`.
3. **API.** `api/performance.py`: `rules: SlateRulesOut | None`, from a fourth statement in the wave (4 of 6; all-time 3): the shown version's `spec` with its newest `succeeded` `scheduled` run finished by now (LEFT JOIN: a version with no run still has rules when its spec tunes no pick setting), resolved by `slate._rules` and `slate._rules_out`. `backtest.pick_tiers` (percentages 0–100), None when the summary has none. Update the module docstring, `QUERIES` and the one-wave test's counts.
4. **Web.** `pnpm api:types`. `lib/performance.ts`: a tier row gets `threshold` (`edge ≥ 5.0`, `formatThreshold`) and `backtest` (`56.3% · 241`: `formatWinRate` and `formatCount`, as the board draws it), and the table says whether the column is drawn. `app/performance/breakdowns.tsx`: the sub-label under the tier letter, and a last column headed by the dashed BACKTEST label (D-071); below 768 the card shows the same as a labelled line. `loading.tsx`: the tier table's height, if the loaded height changes.
5. **Docs.** `docs/03-data-model.md` › `metrics` keys: a `pick_tiers` row. `docs/model-guide.md`: the published summary includes tier records.

### Files

- `python/engine/src/engine/core/backtest_summary.py`, `python/engine/src/engine/backtest/metrics.py`, `python/engine/src/engine/publish/backtest.py`
- `python/engine/tests/test_backtest_summary.py`, `python/engine/tests/test_backtest_metrics.py`, `python/engine/tests/fixtures/backtest_report_golden.json` (only if it changes)
- `python/db/seeds/fixture/models.json`
- `python/api/src/api/performance.py`, `python/api/tests/test_api_performance.py`
- `web/lib/api-types.ts` (generated), `web/lib/performance.ts`, `web/lib/performance-fixture.ts`, `web/lib/performance.test.ts`
- `web/app/performance/breakdowns.tsx`, `web/app/performance/loading.tsx`, `web/app/performance/performance.test.tsx`
- `web/e2e/performance.spec.ts`
- `docs/03-data-model.md`, `docs/model-guide.md`

Not in "Files likely touched": the engine files, the seed, the web fixture, `loading.tsx` and the docs (option A). About 19 files, under the project's limit of 20.

### Test strategy

- **AC-1:** `test_api_performance.py`: `rules` equals the shown version's stored spec, read from the database in the test; a version stored with other tiers returns those; a pick setting tuned in the spec resolves from the run's `choices`, and unresolved rules are None; the wave runs 4 and 3 statements. `test_backtest_summary.py` and `test_backtest_metrics.py`: tier records match picks graded by hand, untiered picks are left out, a summary without `pick_tiers` still parses, a repeated tier is refused.
- **AC-2:** `performance.test.ts` (texts), `performance.test.tsx` (column, dashed label, card line), `performance.spec.ts` at the phone and desktop projects (390 and 1440): A reads `edge ≥ 5.0` and `56.3% · 241`.
- **AC-3:** `performance.test.ts` and `performance.test.tsx`: `rules` null, `backtest` null, and `pick_tiers` null each draw the table without the missing part and with no empty column.
- **AC-4:** `performance.test.ts` scans `lib/performance.ts` and `app/performance/breakdowns.tsx` for literal tier edges (the seeded and the live ones) and is shown to flag a sample; a render with other thresholds shows those. The scan covers those two files because other files use 2.5 and 3.5 as SVG sizes. `tokens-only.test.ts` and the one-call page stay as they are.

### Risks

- Live picks need an edge of at least 8, so tier C's stored threshold (6.0) is below where its picks start. The screen shows the stored threshold, as This Week's legend does.
- Publishing the same backtest runs again writes nothing, so a summary published before this merges has no `pick_tiers`, and its column stays hidden.

## Review log

Verify R1 FAIL(1: `this-week.spec.ts` phone skeleton height, a screen this task doesn't touch; passed alone) | Audit R1 CHANGES (AC-3 both-missing untested, edge scan missed live edges) → R2 PASS | Spec R1 CHANGES (3 follow-up lines) → R2 APPROVE | Schema R1 APPROVE (2 minor: publish after release; old test DBs need a rebuild) | UI R1 PASS

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 1
- Review rounds: 2
- First-pass AC FAILs: 0
- Plan revisions after approval: 1 (AC-3 reworded with the owner: each addition shows on its own)
