---
id: TASK-095
title: Return pick rules from /performance
status: Draft
depends_on: [TASK-089]
size: S
model: sonnet
autonomy: attended
ui: true
plan_status: none
planned_at_commit:
---

# TASK-095 — Return pick rules from /performance

## Goal

The Performance screen's tier table shows each tier's edge threshold ("edge ≥ x") under its letter and a BACKTEST column with that tier's backtest record, both read from the model version's pick rules that `/performance` returns.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.11.
- Screen: S-08 (`docs/05-ui-design-brief.md` › Screens › 6. Performance).
- Design: `design/handoff/designs/Performance Desktop.dc.html` (the tier table's sub-label and BACKTEST column, e.g. "56.5% · 241").
- Decisions: D-055 (no hard-coded pick rules), D-077 (pick buckets are display only), D-193.
- *From TASK-089 (feat/089-performance-screen):* `/performance` returns no pick rules, so TASK-089 left the tier table without the board's "edge ≥ x" sub-label and BACKTEST column (approved at its plan, option A). The tier backtest record isn't in the summary either: it comes from combining `backtest.pick_buckets` whose ranges match the tier thresholds (A = 5.0–7.0 + 7.0+, B = 3.5–5.0, C = 2.5–3.5, from TASK-088's notes), so the thresholds must come from the response, not the screen. The tier rows live in `web/lib/performance.ts` (`breakdownTables`) and `web/app/performance/breakdowns.tsx`.

## Acceptance criteria

- [ ] AC-1: Given the seeded DB at Sat 2026-10-10 2:15 PM ET, `GET /api/py/performance` returns the live model version's tier thresholds in a `rules` object, read from the version's stored rules and not constants in the endpoint (pytest asserts the values equal the stored ones).
- [ ] AC-2: The tier table shows "edge ≥ <threshold>" under each tier letter, and a BACKTEST column with each tier's record and pick count from `backtest.pick_buckets`, both through `format.ts`, at 390 and 1440 px.
- [ ] AC-3: With `rules` missing or `backtest` null, the table is drawn as it is today, with no empty column.
- [ ] AC-4: Still one API call per page; tokens only (`tokens-only.test.ts`); no hard-coded threshold in `web/` (a test scans for the tier edge values).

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
