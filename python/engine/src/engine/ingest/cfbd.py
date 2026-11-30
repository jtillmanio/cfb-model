"""CFBD client. Every call is counted against the monthly budget before it's made
(Patreon tier 1: 5,000 calls a month; warn at 80%)."""

from __future__ import annotations

import json
import time
from typing import TYPE_CHECKING, Any

import httpx

from engine.clock import now
from engine.ingest.lake import LEDGER_KEY

if TYPE_CHECKING:
    from collections.abc import Callable

    from engine.ingest.lake import Lake

BASE_URL = "https://api.collegefootballdata.com"
MONTHLY_LIMIT = 5000
WARN_FRACTION = 0.8
# Retries (D-182). httpx's timeout applies to each connect and read, not the whole call. Worst
# case for one call: ATTEMPTS * TIMEOUT + MAX_WAIT = 97 s, well inside the job workflows' 10
# minutes (D-123), and the first call that gives up ends the run.
TIMEOUT = 30
ATTEMPTS = 3
BACKOFF = (2.0, 5.0)  # the wait before each retry: len(BACKOFF) == ATTEMPTS - 1
MAX_WAIT = sum(BACKOFF)
TRANSIENT = (httpx.TimeoutException, httpx.NetworkError, httpx.RemoteProtocolError)
GATEWAY_ERRORS = frozenset({502, 503, 504})


class BudgetExceededError(RuntimeError):
    pass


class CallBudget:
    """Calls per calendar month (UTC), kept in `cfbd_calls.json` at the lake root, so the ledger
    lives wherever the lake does: a local file, or an object in R2 that every scheduled run
    shares (D-112)."""

    def __init__(self, lake: Lake, limit: int = MONTHLY_LIMIT) -> None:
        self.lake = lake
        self.limit = limit

    def _load(self) -> dict[str, int]:
        text = self.lake.read_text(LEDGER_KEY)
        return json.loads(text) if text else {}

    def used(self) -> int:
        return self._load().get(now().strftime("%Y-%m"), 0)

    def spend(self) -> int:
        counts = self._load()
        month = now().strftime("%Y-%m")
        used = counts.get(month, 0)
        if used >= self.limit:
            raise BudgetExceededError(f"CFBD budget spent: {used}/{self.limit} calls in {month}.")
        counts[month] = used + 1
        self.lake.write_text(LEDGER_KEY, json.dumps(counts, indent=2))
        if counts[month] >= self.limit * WARN_FRACTION:
            print(f"Warning: CFBD calls this month {counts[month]}/{self.limit}.")
        return counts[month]


class CfbdUnavailable(RuntimeError):
    """A call kept failing with a timeout, a network error or a gateway error, and the client
    gave up (D-182). Carries the call, so a job's summary can name it without a traceback."""

    def __init__(
        self, endpoint: str, params: dict[str, Any], attempts: int, error: Exception
    ) -> None:
        self.endpoint, self.params, self.attempts = endpoint, params, attempts
        what = (
            f"HTTP {error.response.status_code}"
            if isinstance(error, httpx.HTTPStatusError)
            else type(error).__name__
        )
        sent = "".join(f" {k}={v}" for k, v in params.items())
        super().__init__(f"CFBD {endpoint}{sent}: {what} after {attempts} attempts")


class CfbdClient:
    def __init__(
        self,
        api_key: str,
        budget: CallBudget,
        http: httpx.Client | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ):
        if not api_key:
            raise RuntimeError("CFBD_API_KEY is not set.")
        self.budget = budget
        self.sleep = sleep
        self.http = http or httpx.Client(
            base_url=BASE_URL,
            headers={"Authorization": f"Bearer {api_key}", "Accept": "application/json"},
            timeout=TIMEOUT,
        )

    def _once(self, endpoint: str, params: dict[str, Any]) -> Any:
        response = self.http.get(endpoint, params=params)
        response.raise_for_status()
        return response.json()

    def get(self, endpoint: str, params: dict[str, Any]) -> Any:
        """The response's JSON. A timeout, a network error or a 502/503/504 is tried again, up to
        `ATTEMPTS` calls with `BACKOFF` between them, then raises `CfbdUnavailable`. Every attempt
        is spent from the budget before it's sent, so `BudgetExceededError` ends the loop. Any
        other status raises `httpx.HTTPStatusError` after one call."""
        for attempt in range(1, ATTEMPTS + 1):
            self.budget.spend()
            try:
                return self._once(endpoint, params)
            except httpx.HTTPStatusError as e:
                if e.response.status_code not in GATEWAY_ERRORS:
                    raise
                error: Exception = e
            except TRANSIENT as e:
                error = e
            if attempt == ATTEMPTS:
                raise CfbdUnavailable(endpoint, params, attempt, error) from error
            wait = BACKOFF[attempt - 1]
            print(f"CFBD {endpoint}: {type(error).__name__}; trying again in {wait:g}s.")
            self.sleep(wait)
        raise AssertionError("unreachable")  # pragma: no cover
