---
id: TASK-084
title: Publish a version's backtest summary to model_runs
status: Review
depends_on: []
size: M
model: opus
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: 2807e99
---

# TASK-084 — Publish a version's backtest summary to model_runs

## Goal

A version's backtest results (validation and holdout records, accuracy against the close, pick buckets, calibration bins and each go/no-go gate) are stored in the serving database in one documented shape. The app can then show the backtest on Performance and decide the "UNCALIBRATED" label from the shown version's own calibration gate, in production as well as on the fixture.

## Context

- Task list: `docs/08-tasklist.md` › M7 › M7.0. **New stub, added when M7 was converted (2026-12-07).** M7.1's "calibration status from the production run's metrics" and M7.4's "backtest numbers from `model_runs.metrics`" both read a backtest summary, but nothing outside the fixture writes one: `engine.publish.models` inserts only `scheduled` and `adhoc` runs with `fitted_params` (`_insert_run`), and `engine backtest --report` writes `report.md`/`.html` to the lake, not Postgres. In production every `model_runs.metrics` is NULL today.
- Data model: `docs/03-data-model.md` › Models & outputs (`model_runs`: `run_type` `backtest`, `as_of` NULL only for a backtest, `metrics jsonb` "backtest summary", `status` updated in place). No column changes; this task fixes what `metrics` holds. If the plan finds it needs a column (for example to key "which backtest"), stop and ask (CLAUDE.md › Stop and ask).
- Model: `docs/04-model.md` § 9.3–9.5 (metrics, gates, breakdowns); `docs/model-guide.md` § 11 (v1's verdict: calibration fails, so the app shows "uncalibrated").
- Engine: `python/engine/src/engine/backtest/metrics.py` (`Metrics`, `Gate`, `Calibration`, `CalibrationBin`, `compute`) is the one calculation; the summary is built from it, never recomputed differently. `engine/backtest/holdout.py` records holdout runs.
- **The shape lives in the light core.** The API imports only `engine.core` (`.claude/rules/python.md`, D-158), so the summary's pydantic model goes in `engine.core` beside `ModelSpec`, and the API (TASK-085, TASK-088) parses `metrics` with it.
- **The fixture already has a hand-written shape** (`python/db/seeds/fixture/models.json` › `backtests[0].metrics`: `validation`, `holdout`, `accuracy`, `pick_buckets`, `calibration` with `predicted`/`hit_rate`), loaded by `engine/fixture.py`. It has no bin counts and no gate statuses, so it can't say whether calibration passed (D-077: every bin of ≥ 100 picks within ±3 points). This task moves the fixture onto the real shape and keeps §7's numbers (Validation 2016–2023 54.1%, 1,184 picks, ROI +3.3%; Holdout 2024–2025 53.2%, 263 picks, ROI +1.6%; MAE 12.9 vs closing 12.6; the calibration table ending 65%+ → 59.6%), with counts chosen so the calibration gate reads `fail`, as v1's real one does (D-144).
- Decisions: D-076, D-077, D-132 (how a backtest is scored; gates read pass, fail or n/a), D-135, D-143 (the displayed probability is what calibration grades), D-144 (v1 not promoted, calibration fail), D-165 (production paper-trades `efficiency v1.1`).
- **Open questions for the plan gate:**
  1. Which backtest stands for the shown version. Production shows v1.1 (D-165), whose spec is v1's plus `postseason: rounds`; its 2026 settings come from a 2026-only backtest, and v1's validation and holdout runs were made on `efficiency-v1.json`. Whether v1.1 gets its own 2016–2023 validation run (the holdout is run once, D-076) or the owner accepts v1's numbers under a written reason is the owner's call.
  2. How the row reaches production. Claude never runs anything with `.env.live`; the jobs reach production from GitHub Actions. Options: a `workflow_dispatch` input on an existing workflow that publishes a backtest directory from the R2 lake, or an Owner checklist step the owner runs.

## Acceptance criteria

- [x] AC-1: Given a finished backtest directory on the two-season lake fixture, the publish command inserts one `model_runs` row for the named version with `run_type` `backtest`, `status` `succeeded`, `as_of` NULL and `metrics` holding: the backtest's id and spec hash; validation (seasons, picks, W-L-P, win %, ROI); holdout when the directory has a holdout run, else null; accuracy (MAE and the closing line's MAE); pick buckets; calibration bins (predicted, hit rate, count); and each gate's status (`pass`, `fail` or `n/a`). Every number equals what `metrics.compute` gives for that directory (a test compares them field by field).
- [x] AC-2: The summary is a pydantic model in `engine.core`. A row it writes validates against it, and loading `api.main` still imports no numpy, duckdb or pyarrow (`python/api/tests/test_bundle.py` passes).
- [x] AC-3: Publishing the same backtest for the same version a second time inserts nothing and says it's already published. A directory whose spec hash doesn't match the version's stored spec is refused with both hashes named, unless the plan gate settles open question 1 another way (written into this AC at approval).
- [x] AC-4: On the seeded test DB, the fixture's v1.0 backtest row validates against the same model, keeps §7's numbers (54.1%, 1,184 picks; 53.2%, 263 picks; MAE 12.9 vs 12.6; the 65%+ bin at 59.6%), and its calibration gate reads `fail`. A test asserts all of these, and every existing pytest that reads the fixture registry still passes.
- [x] AC-5: `docs/03-data-model.md` › Models & outputs documents `metrics`' shape for a backtest run. The way the shown version's summary reaches production (open question 2) is either built and tested on the branch, or written as an Owner checklist item with the exact command.

## Out of scope

- Reading the summary in the API: the shell's calibration flag (TASK-085) and `/performance` (TASK-088).
- Running a new validation or holdout backtest for v1.1. That's the owner's decision at the plan gate, and a holdout run is recorded and run once (D-076).
- Changing how any metric or gate is computed (`metrics.compute` is unchanged).
- A Lab screen listing backtests (M9/M14).

## Files likely touched

- `python/engine/src/engine/core/` — new module for the summary model (e.g. `backtest_summary.py`), exported from `engine/core/__init__.py`
- `python/engine/src/engine/backtest/metrics.py` — a `summary()` from `Metrics`, if it doesn't fit in the new module
- `python/engine/src/engine/publish/models.py` — insert a `backtest` run with `metrics`
- `python/engine/src/engine/cli.py` — the publish command (or a `--publish` flag on `engine backtest`)
- `python/engine/tests/test_backtest_summary.py` — new: AC-1 to AC-3
- `python/db/seeds/fixture/models.json`, `python/engine/src/engine/fixture.py` — the fixture's backtest on the real shape
- `python/db/tests/test_model_schema.py` — AC-4
- `docs/03-data-model.md`, `docs/model-guide.md` (where v1's numbers live), `docs/decisions.md`, `docs/owner-checklist.md`
- `.github/workflows/rate-and-predict.yml` or a new workflow — only if open question 2 is settled that way

## Verification

- Automated: `uv --directory python run pytest engine/tests/test_backtest_summary.py db/tests/test_model_schema.py api/tests/test_bundle.py` passes; the whole pytest suite passes on the reseeded fixture.
- Manual: run the publish command against the test DB with a local backtest directory → expected: one `backtest` row whose `metrics` matches the directory's `report.md` numbers; a second run says it's already published.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- TASK-085 and TASK-088 read the summary: `engine.core.BacktestSummary`, the gate keyed `calibration`, from the version's newest succeeded `backtest` run; TASK-085's note adds that on v1's real run the failing bin is 55–57.5% (142 games), not the fixture's 62.5%, and TASK-088's that v1.1's holdout is null (approved at plan) → docs/tasks/TASK-085-picks-endpoint.md § Context; docs/tasks/TASK-088-performance-endpoint.md § Context
- The summary's shape, the publish command and v1.1's own validation run, decided at the plan gate → docs/decisions.md § D-189
- Publishing v1.1's summary to production (run its 2016–2023 validation backtest, then `engine publish-backtest … --target live`) is the owner's → docs/owner-checklist.md § Actions
- `web/e2e/contest.spec.ts:405` (TASK-081 AC-2, AC-3, desktop) is flaky: a tier row's model cell sometimes has no bounding box (2 of 3 runs on 2026-12-07); this branch changes no web, API or view code → docs/tasks/TASK-087-best-lines-and-uncalibrated-label.md § Context
- A local test DB seeded before this branch raises `FixtureDrift` until rebuilt → not tracked: the error says how (drop and recreate the schema, `db:migrate:test`, `db:seed`), and CI's test DB is fresh each run

## Plan

Approved 2026-12-07. **Open questions, settled at the plan gate:** (1) v1.1 gets its **own validation run** (`engine backtest --spec engine/specs/efficiency-v1.1.json --seasons 2016-2023`), published with holdout null; AC-3's spec-hash refusal stands as written. (2) It reaches production through an **Owner checklist** item: the owner runs `engine publish-backtest … --target live --env-file .env.live` from the local lake, as TASK-075's `contest add`.

**`metrics` shape (summary version 1; percentages are fractions 0–1):** `summary_version`, `backtest_id` (the validation run's lake folder), `spec_hash`, `model`; `validation` and `holdout` (null without a holdout run), each the run folder, seasons, games, picks (W+L+P), wins, losses, pushes, win %, ROI, MAE, closing MAE; `accuracy`, `pick_buckets` (label, picks, W-L-P, win %) and `calibration` (low, high, count, predicted, hit rate), the validation run's; `gates`, each a stable `key` (`mae`, `ats`, `edge_trend`, `consistency`, `calibration`, `holdout`), name, status and detail, the validation run's five then the holdout run's Holdout gate.

**Steps**
1. `engine/core/backtest_summary.py`: the pydantic models (`BacktestSummary`, `RunRecord`, `PickBucket`, `CalibrationBin`, `GateStatus`), exported from `engine/core/__init__.py`.
2. `engine/publish/backtest.py`: read a lake folder's `run.json` and `predictions.parquet`, `metrics.compute` it, build the summary (`summarize(validation, holdout, …)`), and insert one `model_runs` row (`backtest`, `succeeded`, `as_of`/season/week NULL). Refuse: version missing; either run's `spec_hash` ≠ the version's stored spec's (both named); `--run` a holdout run or `--holdout-run` not one. The same version with the same validation and holdout folders already published → nothing written, "already published". `pg_advisory_xact_lock` on the version id.
3. `engine/cli.py`: `engine publish-backtest --run <folder> [--holdout-run <folder>] --name --version --target {dev,test,live} [--env-file]`, the live and env-file handling copied from `contest add`.
4. `python/db/seeds/fixture/models.json`: v1.0's and v1.1's backtest metrics on the shape. v1.0 keeps § 7: validation 638-541-5 (54.1%, ROI +3.3%, 1,184 picks), holdout 140-123-0 (53.2%, ROI +1.6%, 263), MAE 12.9 vs 12.6, buckets 512/431/176/65, the six calibration rows with the 62.5% bin ≥ 100 games so the gate reads `fail`. v1.1: 54.4%, MAE 12.8, holdout null.
5. `engine/fixture.py`: validate every backtest's metrics with the model on seed, and raise `FixtureDrift` when a stored backtest row's metrics differ from the file (as for a version's spec).
6. Docs: `03-data-model.md` › Models & outputs (the shape), `model-guide.md` § 9 (backtest rows in `model_runs`, how they're published), a new D-###, `owner-checklist.md` (run v1.1's validation, then publish it to live), `docs/COMMANDS.md` if it lists engine commands.

**Files:** the eight code/fixture files above (`core/backtest_summary.py`, `core/__init__.py`, `publish/backtest.py`, `cli.py`, `models.json`, `fixture.py`, `engine/tests/test_backtest_summary.py`, `db/tests/test_model_schema.py`) and the docs (`03-data-model.md`, `model-guide.md`, `decisions.md`, `owner-checklist.md`, maybe `COMMANDS.md`). `publish/backtest.py` is new where the task suggested `publish/models.py`: the builder and insert are their own concern.

**Test strategy**
- AC-1: `engine/tests/test_backtest_summary.py` — on the two-season lake fixture, publish a run (and a run plus a holdout run) to the test DB; one row with run_type/status/as_of as stated, and every field equal to `metrics.compute` on the same rows.
- AC-2: the same file validates the stored row with `BacktestSummary`; `api/tests/test_bundle.py` passes.
- AC-3: the same file — a second publish writes nothing and says so; a version with another spec is refused with both hashes named.
- AC-4: `db/tests/test_model_schema.py` — rewrite `test_v1_0s_backtest_carries_its_metrics_and_weights` to validate the row and assert § 7's numbers and calibration `fail`; the full pytest suite on the reseeded fixture.
- AC-5: the doc edits, reviewed by spec-reviewer; the Owner checklist item with the exact commands.

**Risks:** a local test DB seeded before this needs one rebuild (`FixtureDrift` says so); CI's is fresh. The summary is a stored snapshot of a lake run (like `fitted_params`), not a derived value of Postgres rows, so hard rule 1 doesn't apply.

## Review log

- Verify R1 PASS (pytest 1235, e2e 112) → R2 after the review fixes: typecheck, lint, db:check, test (pytest 1237), build PASS; e2e 1 FAIL, `contest.spec.ts:405` desktop, a pre-existing flake (2 of 3 with `--repeat-each=3`; no web, API or view code changed) | Audit R1 PASS (optional AC-4 note addressed: the gate is recomputed from the stored bins) | Spec R1 APPROVE (place the follow-ups; no CLI success test → added) | Schema R1 APPROVE (2 MINOR: READ COMMITTED pinned, lock namespaced → fixed with a failing-first test) | Manual: v1's real validation and holdout runs published to the test DB in a rolled-back transaction gave D-144's numbers (630-528-19, 54.4%, MAE 13.05 vs 12.43; holdout 86-96-3, 47.3%; calibration and holdout `fail`), and a second publish wrote nothing

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 2 (R1 PASS; R2 PASS but for one pre-existing e2e flake)
- Review rounds: 1 (spec), 1 (schema); audit 1
- First-pass AC FAILs: 0
- Plan revisions after approval: 0
