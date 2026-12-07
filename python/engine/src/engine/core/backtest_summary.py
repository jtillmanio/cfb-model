"""`BacktestSummary`: what a `backtest` row's `model_runs.metrics` holds (TASK-084, D-189;
docs/03-data-model.md › Models & outputs, docs/04-model.md § 9.3-9.5).

`engine publish-backtest` builds it from `engine.backtest.metrics.compute` on a validation run in
the lake and, if given, the same spec's holdout run, so the numbers are the report's. The API
parses `metrics` with it, which is why it lives in the light core (D-158): pydantic only.

Win % and ROI are fractions (0.541, not 54.1); a push is in `picks` and the W-L-P but not in win %
(D-132). The accuracy, pick buckets, calibration bins and the first five gates are the validation
run's; the holdout run adds its record and the `holdout` gate.
"""

from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

SUMMARY_VERSION = 1
RISK = 1.1  # units risked to win 1.0 at -110 (D-132)
_TOLERANCE = 1e-9

GateKey = Literal["mae", "ats", "edge_trend", "consistency", "calibration", "holdout"]
GateResult = Literal["pass", "fail", "n/a"]


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


def _close(a: float | None, b: float | None) -> bool:
    if a is None or b is None:
        return a is b
    return math.isclose(a, b, rel_tol=0, abs_tol=_TOLERANCE)


class Tally(_Frozen):
    """A W-L-P with its win % and ROI, which must agree with it."""

    picks: int = Field(ge=0)  # wins + losses + pushes
    wins: int = Field(ge=0)
    losses: int = Field(ge=0)
    pushes: int = Field(ge=0)
    win_pct: float | None  # wins / (wins + losses); None with nothing graded
    roi: float | None  # (wins - 1.1 losses) / (1.1 (wins + losses))

    @model_validator(mode="after")
    def _agrees(self) -> Tally:
        if self.picks != self.wins + self.losses + self.pushes:
            raise ValueError(f"picks {self.picks} isn't wins + losses + pushes")
        graded = self.wins + self.losses
        pct = self.wins / graded if graded else None
        roi = (self.wins - RISK * self.losses) / (RISK * graded) if graded else None
        if not _close(self.win_pct, pct) or not _close(self.roi, roi):
            raise ValueError(f"win % or ROI doesn't match {self.wins}-{self.losses}-{self.pushes}")
        return self


class Accuracy(_Frozen):
    games: int = Field(ge=1)
    mae: float  # points
    closing_mae: float  # the closing line's own MAE


class RunRecord(Tally):
    """One backtest run (a lake folder): its seasons, games and qualifying picks at the close."""

    run: str  # the lake folder, e.g. backtests/20261031T043227249121Z-50d9e5812819
    seasons: tuple[int, ...] = Field(min_length=1)
    accuracy: Accuracy


class PickBucket(Tally):
    """Picks by edge size (display only, D-077)."""

    label: str


class CalibrationBin(_Frozen):
    """Every eligible game's displayed cover probability for the side the model likes, binned
    (D-132, D-143); pushes left out."""

    low: float
    high: float | None  # None: the top bin, 65%+
    count: int = Field(ge=0)
    predicted: float | None  # the bin's mean displayed probability; None when empty
    hit_rate: float | None


class GateStatus(_Frozen):
    key: GateKey
    name: str
    status: GateResult
    detail: str


class BacktestSummary(_Frozen):
    summary_version: Literal[1] = SUMMARY_VERSION
    backtest_id: str  # the validation run's lake folder
    spec_hash: str
    model: str  # the model the harness ran (run.json `model`)
    validation: RunRecord
    holdout: RunRecord | None
    accuracy: Accuracy  # the validation run's
    pick_buckets: tuple[PickBucket, ...]
    calibration: tuple[CalibrationBin, ...]
    gates: tuple[GateStatus, ...]

    @model_validator(mode="after")
    def _consistent(self) -> BacktestSummary:
        if self.backtest_id != self.validation.run:
            raise ValueError("backtest_id isn't the validation run's folder")
        keys = [g.key for g in self.gates]
        if len(set(keys)) != len(keys):
            raise ValueError(f"a gate appears twice: {keys}")
        if ("holdout" in keys) != (self.holdout is not None):
            raise ValueError("the holdout gate is there exactly when the holdout run is")
        return self

    def gate(self, key: GateKey) -> GateStatus | None:
        return next((g for g in self.gates if g.key == key), None)
