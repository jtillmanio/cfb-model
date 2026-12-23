"""`engine publish-backtest` (TASK-084): a backtest run's summary in `model_runs.metrics`.

The backtest is TASK-030's fixture run (the two-season lake, 2023 scored, the stub model), written
to the lake as `engine backtest` writes it. Its expected numbers come from `metrics.compute` on the
harness's own rows, not from the lake folder the publish reads. The publish goes through `db_conn`
(rolled back) under `NAME`, a model name the fixture's versions don't use."""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from lake_fixture import engine, write_backtest_seasons
from pydantic import ValidationError
from sqlalchemy import Connection, text
from test_backtest_golden import SPEC as SPEC_JSON

from engine import backtest
from engine.backtest import harness
from engine.backtest import metrics as m
from engine.core import BacktestSummary
from engine.core.backtest_summary import PickBucket
from engine.core.spec import ModelSpec
from engine.ingest.lake import LocalLake
from engine.publish import backtest as publish
from engine.publish import models
from engine.transform import rebuild

NAME = "pytest-backtest"
VERSION = "v1.0"
SPEC = ModelSpec.model_validate(SPEC_JSON)
VALIDATION_AT = datetime(2026, 12, 1, 12, tzinfo=UTC)
HOLDOUT_AT = datetime(2026, 12, 1, 13, tzinfo=UTC)
NOW = datetime(2026, 12, 7, 12, tzinfo=UTC)


@pytest.fixture(scope="module")
def run_rows(tmp_path_factory: pytest.TempPathFactory) -> harness.BacktestRun:
    """The fixture run once per module: its rows and choices, as the harness returns them."""
    lake = LocalLake(tmp_path_factory.mktemp("lake"))
    write_backtest_seasons(lake)
    rebuild(lake)
    return harness.run(SPEC, backtest.MODELS["stub"], harness.load(lake), [2023], 2022)


@pytest.fixture
def lake(empty_lake: LocalLake, run_rows: harness.BacktestRun) -> LocalLake:
    return empty_lake


def _write(lake: LocalLake, run: harness.BacktestRun, *, holdout: bool) -> str:
    at = HOLDOUT_AT if holdout else VALIDATION_AT
    return harness.write(lake, run, spec=SPEC, model="stub", tune_from=2022, holdout=holdout, at=at)


def _version(conn: Connection, spec: ModelSpec = SPEC, version: str = VERSION) -> int:
    return models._create_version(conn, spec, NAME, version, "dev")


def _publish(conn: Connection, lake: LocalLake, folder: str, holdout: str | None = None,
             version: str = VERSION) -> publish.Published:  # fmt: skip
    return publish.publish(
        conn,
        publish.score(lake, folder),
        None if holdout is None else publish.score(lake, holdout),
        name=NAME,
        version=version,
        now=NOW,
    )


def _backtest_rows(conn: Connection, version_id: int) -> list[Any]:
    return list(
        conn.execute(
            text(
                "SELECT id, run_type, status, season, season_type, week, as_of, requested_at,"
                " started_at, finished_at, fitted_params, metrics FROM model_runs"
                " WHERE model_version_id = :v ORDER BY id"
            ),
            {"v": version_id},
        ).all()
    )


def _expected(run: harness.BacktestRun, *, holdout: bool) -> m.Metrics:
    return m.compute(run.rows, SPEC, run.choices, holdout=holdout)


def _assert_record(record: dict[str, Any], metrics: m.Metrics, folder: str) -> None:
    r = metrics.picks
    assert record["run"] == folder
    assert record["seasons"] == list(metrics.seasons)
    assert (record["wins"], record["losses"], record["pushes"]) == (r.wins, r.losses, r.pushes)
    assert record["picks"] == r.wins + r.losses + r.pushes
    assert (record["win_pct"], record["roi"]) == (r.win_pct, r.roi)
    assert record["accuracy"] == {
        "games": metrics.accuracy.games,
        "mae": metrics.accuracy.mae,
        "closing_mae": metrics.accuracy.closing_mae,
    }


def test_publish_inserts_one_backtest_run_whose_numbers_are_metrics_compute_s(
    lake: LocalLake, run_rows: harness.BacktestRun, db_conn: Connection
) -> None:
    """AC-1, without a holdout run: every field equals `metrics.compute` on the run's rows."""
    folder = _write(lake, run_rows, holdout=False)
    version_id = _version(db_conn)

    published = _publish(db_conn, lake, folder)

    (row,) = _backtest_rows(db_conn, version_id)
    assert published.created and published.run_id == row.id
    assert (row.run_type, row.status) == ("backtest", "succeeded")
    assert (row.season, row.season_type, row.week, row.as_of) == (None, None, None, None)
    assert row.fitted_params is None
    assert (row.requested_at, row.started_at, row.finished_at) == (NOW, VALIDATION_AT, NOW)

    expected = _expected(run_rows, holdout=False)
    stored = row.metrics
    assert stored["summary_version"] == 1
    assert stored["backtest_id"] == folder
    assert stored["spec_hash"] == harness.spec_hash(SPEC)
    assert stored["model"] == "stub"
    _assert_record(stored["validation"], expected, folder)
    assert stored["holdout"] is None
    assert stored["accuracy"] == stored["validation"]["accuracy"]
    assert [
        (b["label"], b["wins"], b["losses"], b["pushes"], b["picks"], b["win_pct"], b["roi"])
        for b in stored["pick_buckets"]
    ] == [
        (
            b.label,
            b.record.wins,
            b.record.losses,
            b.record.pushes,
            b.record.wins + b.record.losses + b.record.pushes,
            b.record.win_pct,
            b.record.roi,
        )
        for b in expected.pick_buckets
    ]
    assert [
        (b["low"], b["high"], b["count"], b["predicted"], b["hit_rate"])
        for b in stored["calibration"]
    ] == [(b.low, b.high, b.count, b.mean_prob, b.hit_rate) for b in expected.calibration.bins]
    assert [(g["key"], g["name"], g["status"], g["detail"]) for g in stored["gates"]] == [
        (key, name, gate.status, gate.detail)
        for key, (name, gate) in zip(
            ("mae", "ats", "edge_trend", "consistency", "calibration"), expected.gates, strict=True
        )
    ]
    assert [
        (t["tier"], t["wins"], t["losses"], t["pushes"], t["picks"], t["win_pct"], t["roi"])
        for t in stored["pick_tiers"]
    ] == [
        (
            t.label,
            t.record.wins,
            t.record.losses,
            t.record.pushes,
            t.record.wins + t.record.losses + t.record.pushes,
            t.record.win_pct,
            t.record.roi,
        )
        for t in expected.pick_tiers
    ]
    assert [t["tier"] for t in stored["pick_tiers"]] == ["A", "B", "C"]
    assert sum(t["picks"] for t in stored["pick_tiers"]) > 0
    assert sum(b["count"] for b in stored["calibration"]) > 0  # the fixture run grades games
    assert expected.picks.graded > 0


def test_a_holdout_run_adds_its_record_and_its_holdout_gate(
    lake: LocalLake, run_rows: harness.BacktestRun, db_conn: Connection
) -> None:
    """AC-1, with a holdout run."""
    folder = _write(lake, run_rows, holdout=False)
    held = _write(lake, run_rows, holdout=True)
    version_id = _version(db_conn)

    _publish(db_conn, lake, folder, held)

    (row,) = _backtest_rows(db_conn, version_id)
    expected = _expected(run_rows, holdout=True)
    _assert_record(row.metrics["holdout"], expected, held)
    gate = expected.holdout_gate
    assert gate is not None
    assert row.metrics["gates"][-1] == {
        "key": "holdout",
        "name": "Holdout",
        "status": gate.status,
        "detail": gate.detail,
    }
    assert [g["key"] for g in row.metrics["gates"]].count("holdout") == 1
    assert row.started_at == VALIDATION_AT  # the earlier of the two runs


def test_the_stored_summary_validates_against_the_core_model(
    lake: LocalLake, run_rows: harness.BacktestRun, db_conn: Connection
) -> None:
    """AC-2: the row parses as `engine.core.BacktestSummary`, equal to what was published."""
    folder = _write(lake, run_rows, holdout=False)
    held = _write(lake, run_rows, holdout=True)
    version_id = _version(db_conn)

    published = _publish(db_conn, lake, folder, held)

    (row,) = _backtest_rows(db_conn, version_id)
    parsed = BacktestSummary.model_validate(row.metrics)
    assert parsed == published.summary
    calibration = parsed.gate("calibration")
    assert calibration is not None and calibration.status in ("pass", "fail", "n/a")


def test_the_summary_refuses_a_tally_that_disagrees_with_itself() -> None:
    """AC-2: the shape holds its own arithmetic, so a hand-written row can't drift from it."""
    record = {"picks": 10, "wins": 6, "losses": 4, "pushes": 0, "win_pct": 0.6, "label": "x"}
    roi = (6 - 1.1 * 4) / (1.1 * 10)

    PickBucket.model_validate({**record, "roi": roi})
    with pytest.raises(ValidationError, match="wins \\+ losses \\+ pushes"):
        PickBucket.model_validate({**record, "picks": 11, "roi": roi})
    with pytest.raises(ValidationError, match="win % or ROI"):
        PickBucket.model_validate({**record, "roi": 0.05})


def _tier(tier: str) -> dict[str, Any]:
    roi = (6 - 1.1 * 4) / (1.1 * 10)
    return {"tier": tier, "picks": 10, "wins": 6, "losses": 4, "pushes": 0, "win_pct": 0.6,
            "roi": roi}  # fmt: skip


def test_a_summary_published_before_the_tier_records_still_parses() -> None:
    """TASK-095: the stored rows without the field stay readable, as version 1."""
    summary = _summary([])

    assert summary.pick_tiers is None and summary.summary_version == 1


def test_the_summary_refuses_a_tier_listed_twice() -> None:
    stored = _summary([]).model_dump()

    ok = BacktestSummary.model_validate({**stored, "pick_tiers": [_tier("A"), _tier("B")]})
    assert ok.pick_tiers is not None and [t.tier for t in ok.pick_tiers] == ["A", "B"]
    with pytest.raises(ValidationError, match="a tier appears twice"):
        BacktestSummary.model_validate({**stored, "pick_tiers": [_tier("A"), _tier("A")]})


def test_publishing_the_same_runs_again_writes_nothing(
    lake: LocalLake, run_rows: harness.BacktestRun, db_conn: Connection
) -> None:
    """AC-3: the second publish finds the first and says so."""
    folder = _write(lake, run_rows, holdout=False)
    version_id = _version(db_conn)
    first = _publish(db_conn, lake, folder)

    again = _publish(db_conn, lake, folder)

    assert not again.created and again.run_id == first.run_id
    assert len(_backtest_rows(db_conn, version_id)) == 1
    said = publish.message(again, NAME, VERSION, "test")
    assert "already published" in said and "nothing written" in said
    assert folder in said


def test_adding_a_holdout_run_to_a_published_validation_run_is_a_new_summary(
    lake: LocalLake, run_rows: harness.BacktestRun, db_conn: Connection
) -> None:
    """AC-3's key is the pair of runs: the validation run alone and with its holdout differ."""
    folder = _write(lake, run_rows, holdout=False)
    held = _write(lake, run_rows, holdout=True)
    version_id = _version(db_conn)
    _publish(db_conn, lake, folder)

    with_holdout = _publish(db_conn, lake, folder, held)
    again = _publish(db_conn, lake, folder, held)

    assert with_holdout.created and not again.created
    assert again.run_id == with_holdout.run_id
    assert len(_backtest_rows(db_conn, version_id)) == 2


def test_the_command_s_engine_is_pinned_to_read_committed(test_db_url: str) -> None:
    """AC-3's second publish sees the first only under READ COMMITTED: the lookup that follows the
    advisory lock reads the other writer's committed row (as the weekly job, D-148)."""
    engine_ = publish.open_engine(test_db_url)

    assert engine_.get_execution_options()["isolation_level"] == "READ COMMITTED"
    with engine_.connect() as conn:
        level = conn.execute(text("SHOW transaction_isolation")).scalar_one()
    assert level == "read committed"


def test_a_run_of_another_spec_is_refused_with_both_hashes(
    lake: LocalLake, run_rows: harness.BacktestRun, db_conn: Connection
) -> None:
    """AC-3: the version's stored spec and the run's spec must hash the same."""
    folder = _write(lake, run_rows, holdout=False)
    other = ModelSpec.model_validate(
        {**SPEC_JSON, "picks": {**SPEC_JSON["picks"], "min_edge_pts": 4.0}}
    )
    version_id = _version(db_conn, other)

    with pytest.raises(publish.PublishRefused) as refused:
        _publish(db_conn, lake, folder)

    said = str(refused.value)
    assert harness.spec_hash(SPEC) in said and harness.spec_hash(other) in said
    assert _backtest_rows(db_conn, version_id) == []


def test_a_holdout_run_in_the_wrong_place_is_refused(
    lake: LocalLake, run_rows: harness.BacktestRun, db_conn: Connection
) -> None:
    folder = _write(lake, run_rows, holdout=False)
    held = _write(lake, run_rows, holdout=True)
    version_id = _version(db_conn)

    with pytest.raises(publish.PublishRefused, match="--holdout-run"):
        _publish(db_conn, lake, held)
    with pytest.raises(publish.PublishRefused, match="didn't open the holdout"):
        _publish(db_conn, lake, folder, folder)
    assert _backtest_rows(db_conn, version_id) == []


def test_a_version_that_doesn_t_exist_is_refused(
    lake: LocalLake, run_rows: harness.BacktestRun, db_conn: Connection
) -> None:
    folder = _write(lake, run_rows, holdout=False)

    with pytest.raises(publish.PublishRefused, match=f"no version {NAME} v9.9"):
        _publish(db_conn, lake, folder, version="v9.9")


def test_the_command_refuses_a_folder_the_lake_doesn_t_hold(
    lake: LocalLake, capsys: pytest.CaptureFixture[str]
) -> None:
    code = engine(
        "publish-backtest", "--run", "backtests/nope", "--name", NAME, "--version", VERSION,
        "--target", "test",
    )  # fmt: skip

    assert code == 2
    assert "backtests/nope/run.json isn't in the lake" in capsys.readouterr().err


def test_the_command_publishes_then_says_it_s_already_published(
    lake: LocalLake,
    run_rows: harness.BacktestRun,
    db_conn: Connection,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """AC-3 through the CLI: each run's transaction is a savepoint on the rolled-back test
    connection, so the command's own wiring (score, then one transaction) is what runs."""

    class _Engine:
        @contextmanager
        def begin(self) -> Iterator[Connection]:
            with db_conn.begin_nested():
                yield db_conn

    monkeypatch.setattr(publish, "open_engine", lambda url: _Engine())
    folder = _write(lake, run_rows, holdout=False)
    held = _write(lake, run_rows, holdout=True)
    version_id = _version(db_conn)
    argv = (
        "publish-backtest", "--run", folder, "--holdout-run", held, "--name", NAME,
        "--version", VERSION, "--target", "test",
    )  # fmt: skip

    assert engine(*argv) == 0
    first = capsys.readouterr().out
    assert engine(*argv) == 0
    second = capsys.readouterr().out

    (row,) = _backtest_rows(db_conn, version_id)
    assert first.startswith(f"Published {folder} and {held} as run {row.id} of {NAME} {VERSION}")
    assert "calibration " in first and "holdout " in first
    assert f"already published on test (run {row.id}): nothing written." in second


def test_env_file_is_only_for_the_live_target(
    lake: LocalLake, capsys: pytest.CaptureFixture[str], tmp_path: Path
) -> None:
    code = engine(
        "publish-backtest", "--run", "backtests/x", "--name", NAME, "--version", VERSION,
        "--target", "test", "--env-file", str(tmp_path / ".env.live"),
    )  # fmt: skip

    assert code == 2
    assert "--env-file is only for --target live" in capsys.readouterr().err


def test_the_run_json_the_publish_reads_is_the_harness_s(
    lake: LocalLake, run_rows: harness.BacktestRun
) -> None:
    """The publish scores what `engine backtest` wrote: the same rows give the same metrics."""
    folder = _write(lake, run_rows, holdout=False)
    meta = json.loads(lake.read(f"{folder}/run.json"))

    scored = publish.score(lake, folder)

    assert scored.metrics == _expected(run_rows, holdout=False)
    assert scored.spec_hash == meta["spec_hash"]


# The "uncalibrated" label's rule (TASK-085): the gate's status, and the bin the banner quotes.


def _bin(low: float, count: int, predicted: float | None, hit: float | None) -> dict[str, Any]:
    high = None if low >= 0.65 else round(low + 0.025, 3)
    return {"low": low, "high": high, "count": count, "predicted": predicted, "hit_rate": hit}


def _summary(bins: list[dict[str, Any]], status: str = "fail") -> BacktestSummary:
    tally = {"picks": 0, "wins": 0, "losses": 0, "pushes": 0, "win_pct": None, "roi": None}
    accuracy = {"games": 1, "mae": 13.0, "closing_mae": 12.6}
    return BacktestSummary.model_validate({
        "backtest_id": "backtests/x",
        "spec_hash": "abc",
        "model": "efficiency",
        "validation": {**tally, "run": "backtests/x", "seasons": [2023], "accuracy": accuracy},
        "holdout": None,
        "accuracy": accuracy,
        "pick_buckets": [],
        "calibration": bins,
        "gates": [{"key": "calibration", "name": "Calibration", "status": status, "detail": ""}],
    })  # fmt: skip


# The fixture's v1.0 bins (python/db/seeds/fixture/models.json): 62.5–65% and 65%+ fail.
FIXTURE_BINS = [
    _bin(0.5, 0, None, None),
    _bin(0.525, 1450, 0.525, 0.52),
    _bin(0.55, 1210, 0.55, 0.541),
    _bin(0.575, 980, 0.575, 0.562),
    _bin(0.6, 760, 0.6, 0.578),
    _bin(0.625, 520, 0.625, 0.589),
    _bin(0.65, 310, 0.65, 0.596),
]


def test_the_quoted_bin_is_the_failing_bin_with_the_most_games() -> None:
    """On the fixture both top bins fail (+3.6 and +5.4); the banner quotes 62.5% → 58.9%, the
    one with more games, not the one furthest off."""
    quoted = _summary(FIXTURE_BINS).quoted_bin()
    assert quoted is not None
    assert (quoted.low, quoted.count, quoted.predicted, quoted.hit_rate) == (
        0.625, 520, 0.625, 0.589
    )  # fmt: skip


def test_a_bin_of_fewer_than_100_games_is_never_quoted() -> None:
    """v1's real run (D-144): nearly every game shows 50–55%, and the one failing bin of 100+
    games is 55–57.5% (142 games, 55.8% shown, 46.5% hit); a smaller bin further off isn't."""
    bins = [
        _bin(0.5, 4100, 0.512, 0.507),
        _bin(0.525, 1600, 0.536, 0.531),
        _bin(0.55, 142, 0.558, 0.465),
        _bin(0.575, 60, 0.585, 0.40),
    ]
    quoted = _summary(bins).quoted_bin()
    assert quoted is not None and (quoted.low, quoted.count) == (0.55, 142)


def test_exactly_3_points_off_doesn_t_fail_a_bin() -> None:
    """The gate's tolerance is inclusive: 0.58 − 0.55 is 3 points, despite float noise."""
    assert _summary([_bin(0.575, 300, 0.58, 0.55)], "pass").quoted_bin() is None
    assert _summary([_bin(0.575, 300, 0.581, 0.55)]).quoted_bin() is not None


def test_a_tie_on_games_quotes_the_lower_bin() -> None:
    bins = [_bin(0.6, 200, 0.6, 0.55), _bin(0.625, 200, 0.625, 0.57)]
    quoted = _summary(bins).quoted_bin()
    assert quoted is not None and quoted.low == 0.6


@pytest.mark.parametrize(
    ("status", "calibrated"), [("pass", True), ("fail", False), ("n/a", False)]
)
def test_only_a_passing_gate_is_calibrated(status: str, calibrated: bool) -> None:
    assert _summary([], status).calibrated is calibrated


def test_the_backtest_gate_reads_the_core_thresholds() -> None:
    """One rule: metrics' gate judges a bin exactly as `CalibrationBin.fails` does."""
    from engine.core import backtest_summary as core

    assert (m.CALIBRATION_MIN_PICKS, m.CALIBRATION_TOLERANCE) == (
        core.CALIBRATION_MIN_PICKS, core.CALIBRATION_TOLERANCE
    )  # fmt: skip
    bins = tuple(
        m.CalibrationBin(b["low"], b["high"], b["count"], b["predicted"], b["hit_rate"])
        for b in FIXTURE_BINS
    )
    shown = m.Calibration(bins).gate.detail
    failing = [b for b in _summary(FIXTURE_BINS).calibration if b.fails]
    assert shown == "bins over ±3 pts: 62.5–65% +3.6, 65%+ +5.4"
    assert [b.low for b in failing] == [0.625, 0.65]
