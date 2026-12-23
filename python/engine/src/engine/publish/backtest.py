"""`engine publish-backtest`: a version's backtest summary into `model_runs.metrics` (TASK-084,
D-189).

A backtest is a lake folder (`backtests/<run>/`, `harness.write`): `run.json` and
`predictions.parquet`. Publishing scores the validation run, and the same spec's holdout run if
given, with `metrics.compute`, the report's one calculation, and inserts one `model_runs` row:
`run_type` `backtest`, `succeeded`, no season, week or `as_of`, `metrics` a `BacktestSummary`.
`started_at` is when the earliest run began (its `run.json` `created_at`); `requested_at` and
`finished_at` are when it was published.

Refused, writing nothing: a version that doesn't exist, a run whose spec isn't the version's
(both hashes named), a validation run that opened the holdout or a holdout run that didn't. The
same validation and holdout runs already published for the version write nothing either.
"""

from __future__ import annotations

import io
import json
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from pydantic import ValidationError
from sqlalchemy import Connection, Engine, text

from db.session import make_engine
from engine.backtest import harness
from engine.backtest import metrics as m
from engine.core.backtest_summary import (
    Accuracy,
    BacktestSummary,
    CalibrationBin,
    GateKey,
    GateStatus,
    PickBucket,
    PickTier,
    RunRecord,
)
from engine.core.spec import ModelSpec
from engine.ingest.lake import Lake

SPORT = "cfb"
MARKET = "spread"

# `Metrics.gates` names -> the summary's stable keys. A gate the metrics gain that isn't here is
# refused rather than published without a key.
GATE_KEYS: Mapping[str, GateKey] = {
    "Margin MAE vs the closing line": "mae",
    "ATS win % vs closing": "ats",
    "Edge trend": "edge_trend",
    "Consistency": "consistency",
    "Calibration": "calibration",
    "Holdout": "holdout",
}


class PublishRefused(ValueError):
    """The summary can't be published, and nothing was written."""


@dataclass(frozen=True, slots=True)
class ScoredRun:
    """One lake run: its folder, its `run.json` and its metrics."""

    folder: str
    meta: Mapping[str, Any]
    spec_hash: str
    metrics: m.Metrics


@dataclass(frozen=True, slots=True)
class Published:
    run_id: int
    created: bool  # False: the version already had this summary, and nothing was written
    summary: BacktestSummary


def open_engine(url: str) -> Engine:
    """The target's engine at READ COMMITTED, pinned rather than left to the server's default:
    the lookup after the advisory lock must see a row another publish committed while this one
    waited, which a REPEATABLE READ snapshot (taken at the version lookup) wouldn't (D-148)."""
    return make_engine(url).execution_options(isolation_level="READ COMMITTED")


def score(lake: Lake, folder: str) -> ScoredRun:
    """Read a backtest folder and compute its metrics as the report does."""
    import pyarrow.parquet as pq

    folder = folder.rstrip("/")
    present = set(lake.list(folder))
    for name in ("run.json", "predictions.parquet"):
        if f"{folder}/{name}" not in present:
            raise PublishRefused(f"{folder}/{name} isn't in the lake")
    meta = json.loads(lake.read(f"{folder}/run.json"))
    try:
        spec = ModelSpec.model_validate(meta["spec"])
    except (KeyError, ValidationError) as e:
        raise PublishRefused(f"{folder}/run.json has no valid spec: {e}") from e
    rows = pq.read_table(io.BytesIO(lake.read(f"{folder}/predictions.parquet"))).to_pylist()
    choices = {int(season): c for season, c in meta.get("choices", {}).items()}
    scored = m.compute(rows, spec, choices, holdout=bool(meta.get("holdout")))
    return ScoredRun(folder, meta, harness.spec_hash(spec), scored)


def _record(run: ScoredRun) -> RunRecord:
    r, acc = run.metrics.picks, run.metrics.accuracy
    return RunRecord(
        run=run.folder,
        seasons=run.metrics.seasons,
        **_tally(r),
        accuracy=Accuracy(games=acc.games, mae=acc.mae, closing_mae=acc.closing_mae),
    )


def _tally(r: m.Record) -> dict[str, Any]:
    return {
        "picks": r.wins + r.losses + r.pushes,
        "wins": r.wins,
        "losses": r.losses,
        "pushes": r.pushes,
        "win_pct": r.win_pct,
        "roi": r.roi,
    }


def _gates(metrics: m.Metrics, keep: set[GateKey] | None = None) -> list[GateStatus]:
    out = []
    for name, gate in metrics.gates:
        key = GATE_KEYS.get(name)
        if key is None:
            raise PublishRefused(f"the metrics have a gate the summary has no key for: {name!r}")
        if keep is None or key in keep:
            out.append(GateStatus(key=key, name=name, status=gate.status, detail=gate.detail))
    return out


def summarize(validation: ScoredRun, holdout: ScoredRun | None = None) -> BacktestSummary:
    """The summary of a validation run and, if given, its holdout run."""
    v = validation.metrics
    acc = v.accuracy
    gates = _gates(v)
    if holdout is not None:
        gates += _gates(holdout.metrics, {"holdout"})
    return BacktestSummary(
        backtest_id=validation.folder,
        spec_hash=validation.spec_hash,
        model=str(validation.meta.get("model", "")),
        validation=_record(validation),
        holdout=None if holdout is None else _record(holdout),
        accuracy=Accuracy(games=acc.games, mae=acc.mae, closing_mae=acc.closing_mae),
        pick_buckets=tuple(PickBucket(label=b.label, **_tally(b.record)) for b in v.pick_buckets),
        calibration=tuple(
            CalibrationBin(
                low=b.low, high=b.high, count=b.count, predicted=b.mean_prob, hit_rate=b.hit_rate
            )
            for b in v.calibration.bins
        ),
        gates=tuple(gates),
        pick_tiers=tuple(
            PickTier.model_validate({"tier": b.label, **_tally(b.record)}) for b in v.pick_tiers
        ),
    )


def _version(conn: Connection, name: str, version: str) -> tuple[int, str]:
    """The live version's id and its stored spec's hash; refused if there's none."""
    row = conn.execute(
        text(
            "SELECT id, spec FROM model_versions WHERE sport_id = :sport AND market = :market"
            " AND name = :name AND version = :version AND deleted_at IS NULL"
        ),
        {"sport": SPORT, "market": MARKET, "name": name, "version": version},
    ).one_or_none()
    if row is None:
        raise PublishRefused(f"no version {name} {version}: rate it first (engine rate)")
    try:
        stored = ModelSpec.model_validate(row.spec)
    except ValidationError as e:
        raise PublishRefused(f"{name} {version}'s stored spec isn't a valid ModelSpec: {e}") from e
    return row.id, harness.spec_hash(stored)


def _check(run: ScoredRun, *, holdout: bool, spec_hash: str, name: str, version: str) -> None:
    if run.spec_hash != spec_hash:
        raise PublishRefused(
            f"{run.folder} is a backtest of spec {run.spec_hash}, but {name} {version}'s spec is "
            f"{spec_hash}"
        )
    if run.metrics.holdout != holdout:
        raise PublishRefused(
            f"{run.folder} opened the holdout: pass it as --holdout-run"
            if run.metrics.holdout
            else f"{run.folder} didn't open the holdout: it isn't a holdout run"
        )


def _created_at(run: ScoredRun) -> datetime | None:
    stamp = run.meta.get("created_at")
    return None if stamp is None else datetime.fromisoformat(stamp)


def publish(
    conn: Connection,
    validation: ScoredRun,
    holdout: ScoredRun | None,
    *,
    name: str,
    version: str,
    now: datetime,
) -> Published:
    """Insert the summary as the version's `backtest` run, in the caller's transaction, unless
    the version already has these runs' summary."""
    version_id, spec_hash = _version(conn, name, version)
    _check(validation, holdout=False, spec_hash=spec_hash, name=name, version=version)
    if holdout is not None:
        _check(holdout, holdout=True, spec_hash=spec_hash, name=name, version=version)
    summary = summarize(validation, holdout)

    # Two publishes of one version wait for each other, so neither misses the other's row. The
    # two-key form, namespaced as engine.publish.picks' lock is, so no other id shares the key.
    conn.execute(
        text(
            "SELECT pg_advisory_xact_lock(hashtext('engine.publish.backtest'),"
            " CAST(:v AS integer))"
        ),
        {"v": version_id},
    )
    found = conn.execute(
        text(
            "SELECT id FROM model_runs WHERE model_version_id = :v AND run_type = 'backtest'"
            " AND metrics ->> 'backtest_id' = :run"
            " AND (metrics -> 'holdout' ->> 'run') IS NOT DISTINCT FROM CAST(:holdout AS text)"
            " ORDER BY id LIMIT 1"
        ),
        {
            "v": version_id,
            "run": validation.folder,
            "holdout": None if holdout is None else holdout.folder,
        },
    ).scalar_one_or_none()
    if found is not None:
        return Published(found, False, summary)

    starts = [s for s in (_created_at(validation), holdout and _created_at(holdout)) if s]
    run_id = conn.execute(
        text(
            "INSERT INTO model_runs (model_version_id, run_type, status, requested_at, started_at,"
            " finished_at, metrics) VALUES (:v, 'backtest', 'succeeded', :now, :started, :now,"
            " CAST(:metrics AS jsonb)) RETURNING id"
        ),
        {
            "v": version_id,
            "now": now,
            "started": min(starts) if starts else None,
            "metrics": summary.model_dump_json(),
        },
    ).scalar_one()
    return Published(run_id, True, summary)


def message(published: Published, name: str, version: str, target: str) -> str:
    s = published.summary
    runs = s.backtest_id + ("" if s.holdout is None else f" and {s.holdout.run}")
    if not published.created:
        return (
            f"{name} {version}'s backtest {runs} is already published on {target} "
            f"(run {published.run_id}): nothing written."
        )
    gates = ", ".join(f"{g.key} {g.status}" for g in s.gates)
    return f"Published {runs} as run {published.run_id} of {name} {version} on {target}: {gates}."
