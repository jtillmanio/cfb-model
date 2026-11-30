---
id: TASK-077
title: Retry CFBD calls that time out or hit a transient server error
status: Review
depends_on: []
size: M
model: sonnet
autonomy: attended
ui: false
plan_status: approved
planned_at_commit: 7f4d0b6
---

# TASK-077 — Retry CFBD calls that time out or hit a transient server error

## Goal

A slow or briefly unavailable CFBD response no longer fails a scheduled job outright. The client retries a few times within the call budget. When it does give up, the run's summary says which call failed and why, so nobody has to read a traceback.

## Context

- **Incident (2026-11-14 to 11-16):** 4 of the last 8 `lines` runs failed with `httpcore.ReadTimeout: The read operation timed out`, raised from `CfbdClient.get` (`engine/ingest/cfbd.py`) during the per-week pull in `jobs.run` (`endpoints.pull`). The runs were 43871648160, 43716677745, 43629633109 and 43597527146. The client has a 30 s timeout and no retry, so a single slow response ends the run. The traceback doesn't name the endpoint or params, and the step summary has no line for it. The summary's table still prints with `0` new rows, which reads as if the publish ran.
- **Budget (D-027, D-112):** every call goes through `CallBudget.spend()` *before* it's sent, and the ledger is shared across runs. A retry is a call, and CFBD may count a request that timed out on our side, so each attempt must be spent. `BudgetExceededError` must still stop the run with exit 3, even mid-retry.
- **Runtime:** the job workflows have `timeout-minutes: 10` (D-123). The worst case for one call, attempts × timeout plus backoff, must stay well inside that, and the first call that exhausts its retries ends the run. A dead CFBD fails fast and doesn't retry every week's pull.
- **Pattern:** `test_cfbd_client.py` fakes CFBD with `httpx.MockTransport` and never opens a socket. The retry tests use it too, with the sleep injected so no test waits.
- Architecture: docs/02-architecture.md § Components › 4. Jobs
- Decisions: D-027, D-112, D-123
- *From TASK-076 (PR #175):* the job workflows now run the commit production serves, not `main` (D-179). The retry reaches the `lines` job only after a release, so the Verification's manual check ("the next scheduled `lines` run") needs a release first. To try it on the task branch before that, dispatch `lines.yml` with `code_ref=<the task branch>`; that run writes production. Exit 4 now means production's schema is behind the code, so the give-up error must not reuse it.

## Acceptance criteria

- [x] AC-1: Given a mock transport whose first response raises `httpx.ReadTimeout` (and, in a second case, `httpx.ConnectTimeout`) and whose second returns 200 with a JSON body, when `CfbdClient.get` is called, then it returns that body and the ledger's month count rises by 2.
- [x] AC-2: Given a first response of 502, 503 or 504 then 200, `get` returns the 200 body after 2 counted calls. Given a 400, 401 or 404, `get` raises `httpx.HTTPStatusError` after exactly 1 counted call, with no retry.
- [x] AC-3: Given every attempt times out, `get` raises after N attempts (N a module constant, at most 3), the ledger rises by N, and the injected sleep is called N − 1 times with waits whose total is at most a module constant (expected: the test asserts both constants, and N × the client timeout + total wait < 300 s).
- [x] AC-4: Given the ledger is one call short of `MONTHLY_LIMIT` and the first attempt times out, when `get` retries, then it raises `BudgetExceededError` without sending a second request, and the ledger never exceeds the limit.
- [x] AC-5: Given a `lines` job whose CFBD fake times out on every attempt, when `engine job lines` runs, then it exits 1, the step summary has one line naming the endpoint, its params, the number of attempts and the error type (e.g. `CFBD /lines season=2026 week=12: ReadTimeout after 3 attempts`), and the summary has no `| Table | Staged rows | New rows |` table (nothing was published).

## Out of scope

- Retrying the nflverse download. It already fails softly and publishes the rest (D-169).
- Retrying the database publish, or the job as a whole (a second workflow attempt).
- Raising the call budget or the job timeout.
- Pinning the jobs to production's commit (TASK-076).

## Files likely touched

- `python/engine/src/engine/ingest/cfbd.py` — the retry loop, attempts and backoff constants, injectable sleep, and an error that carries the endpoint, params and attempts
- `python/engine/src/engine/jobs.py` — record the CFBD failure on the `Summary`, and render it without the misleading table
- `python/engine/src/engine/cli.py` — catch the client's give-up error in `_job` (exit 1, summary written)
- `python/engine/tests/test_cfbd_client.py` — AC-1 to AC-4
- `python/engine/tests/test_jobs.py` — AC-5
- `README.md` — § Jobs › `### Read a failed run`: the new summary line and what to do
- `docs/decisions.md` — new row: which errors are retried, how many attempts, the backoff, and that each attempt is budgeted (amends D-112)

## Verification

- Automated: `test_cfbd_client.py` has retry tests that fail on today's client, which raises `ReadTimeout` on the first attempt. `test_jobs.py` has a lines-job timeout test asserting exit 1 and the summary line. No test sleeps or opens a socket.
- Manual: none needed beyond CI. The next scheduled `lines` run that meets a slow CFBD response should either succeed on a retry or fail with the new summary line.

## Follow-ups

_Work noticed during this task and deliberately left out. Each bullet ends `→ <path> § <section>` (where it was placed) or `→ not tracked: <reason>`. See `.claude/skills/track-follow-ups/classify.md`; the PR's Follow-ups section is copied from here._

- `engine backfill` and `engine ingest` (run by hand) still end in a traceback when the client gives up → not tracked: dev commands, and the error's message now names the call (approved at plan)
- Candidate decision: which CFBD errors are retried, 3 attempts with a 2 s then 5 s backoff, each attempt budgeted, and the give-up error exits 1 → docs/decisions.md § D-182 (also amends D-112)
- Three pytest failures on clean `main` (`db/tests/test_contest_views.py::test_one_contest_reads_without_a_full_scan[contest_results]` and `[contest_record]`, `api/tests/test_api_contest.py::test_the_record_is_read_for_the_contest_alone`): the planner uses index scans with no condition on `contest_lines` and `picks` in the local test DB. Reproduced on a clean checkout of `main` at 7f4d0b6, so not caused by this diff → not tracked: this PR's CI `verify` run says whether it is real (if it fails there, a fix task follows)

## Plan

Approved 2026-11-30 at `7f4d0b6`, including step 4 (the `scores` job), which widens "Files likely touched".

### Steps

1. **`engine/ingest/cfbd.py`.**
   - **Constants:** `TIMEOUT = 30`, `ATTEMPTS = 3`, `BACKOFF = (2.0, 5.0)` (the wait before each retry, `len == ATTEMPTS - 1`) and `MAX_WAIT = sum(BACKOFF)`. Worst case: 3 × 30 + 7 = 97 s, under 300 s and the jobs' 10 minutes.
   - **`CfbdClient.get`:** loops up to `ATTEMPTS` times, and every attempt calls `budget.spend()` first, so `BudgetExceededError` stops the loop before the next request.
   - **Retried:** `httpx.TimeoutException`, `httpx.NetworkError`, `httpx.RemoteProtocolError`, and status 502/503/504.
   - **Not retried:** any other status raises `HTTPStatusError` after one call, as today.
   - **Sleep:** injected as `CfbdClient(..., sleep=time.sleep)`.
   - **Giving up:** raises a new `CfbdUnavailable(endpoint, params, attempts, error)`, chained from the last error. Its message is `CFBD <path> <k=v …>: <ErrorType | HTTP nnn> after N attempts`, with the params as actually sent.
2. **`engine/jobs.py`:** `run()` records a `CfbdUnavailable` from the pull on `Summary.cfbd_error` and re-raises it. `render()` keeps the weeks and call counts, adds one "CFBD call failed; nothing published:" line and the NFL line, and leaves out the table.
3. **`engine/cli.py` `_job`:** catch `CfbdUnavailable` and exit 1, with the summary written. Exit 4 stays "schema behind".
4. **`engine/scores.py`, `cli._scores_job`:** the same. `scores.Summary.cfbd_error` is rendered as the one line, and the run exits 1.
5. **README › Jobs › Read a failed run:** a row for exit 1, "CFBD call failed after N attempts". Correct the "a CFBD error shows as a traceback" sentence.
6. **`docs/decisions.md`:** a new D-### for the retried errors, the attempts, the backoff, and that each attempt is budgeted. Add "Amended by D-###" to D-112.

### Files

- `python/engine/src/engine/ingest/cfbd.py`: retry loop, constants, injectable sleep, `CfbdUnavailable`
- `python/engine/src/engine/jobs.py`: `Summary.cfbd_error` and its render
- `python/engine/src/engine/cli.py`: catch in `_job` and `_scores_job`
- `python/engine/src/engine/scores.py`: `Summary.cfbd_error` and its render (not in Files likely touched; step 4)
- `python/engine/tests/test_cfbd_client.py`: AC-1 to AC-4
- `python/engine/tests/test_jobs.py`: AC-5
- `python/engine/tests/test_scores_job.py`: the scores give-up (not in Files likely touched; step 4)
- `README.md`: § Jobs › Read a failed run
- `docs/decisions.md`: the new row, plus "Amended by" on D-112

### Test strategy

- **AC-1:** `test_cfbd_client.py::test_a_transient_error_is_retried`, parametrized over ReadTimeout, ConnectTimeout, ConnectError and RemoteProtocolError. It checks the 200 body comes back and the ledger rises by 2.
- **AC-2:**
  - `test_a_gateway_error_is_retried` over 502/503/504
  - `test_a_client_error_is_not_retried` over 400/401/404: raises `HTTPStatusError`, 1 counted call
- **AC-3:** `test_every_attempt_timing_out_gives_up_after_attempts`. It checks the error is raised, the ledger rises by `ATTEMPTS`, sleep is called `ATTEMPTS - 1` times with a total of at most `MAX_WAIT`, `ATTEMPTS <= 3`, and `ATTEMPTS * TIMEOUT + MAX_WAIT < 300`.
- **AC-4:** `test_the_budget_stops_a_retry_before_the_request`. The ledger starts at limit − 1 and the first attempt times out. It checks for `BudgetExceededError`, 1 request sent, and a ledger that ends at the limit.
- **AC-5:** `test_jobs.py::test_a_lines_job_whose_cfbd_times_out_exits_1_with_the_call_named`. It checks for exit 1, the summary line, and no `| Table | Staged rows | New rows |`.
- **Step 4:** `test_scores_job.py::test_a_scores_job_whose_cfbd_times_out_exits_1_with_the_call_named`.
- Every test injects the sleep, and none opens a socket. Each is shown failing on today's client before the code changes.

### Risks

- httpx's `timeout=30` applies to each read, not the whole call, so a response that trickles in could exceed 30 s. Accepted, and noted in the decision.

## Review log

Verify R1 FAIL(3, all failing identically on clean `main`; nothing from this diff) | Audit R1 NOT RUN (untracked owner folder; hidden locally) → R2 PASS | Spec R1 APPROVE (README wording fixed after it)

## Blocked

_Only if status is Blocked: what failed, what was tried, best hypothesis, decision needed._

## Metrics

- Verify rounds: 1
- Review rounds: 1
- First-pass AC FAILs: 0
- Plan revisions after approval: 0 (two test names differ from the plan's Test strategy; coverage is the same or wider)
