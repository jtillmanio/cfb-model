"""Performance's endpoint (TASK-088): the shown version's live record and breakdowns, and its
backtest, kept apart.

The route tests read the fixture CI loads before pytest (`pnpm db:seed`, D-089) at a fixture time
(FIXTURE_NOW, honored with APP_ENV=test). Expected values come from `model_record` read directly,
`engine.core`, and the numbers the task's ACs quote, so the endpoint can't agree with itself only.
The `load` tests build rows under model_rows' throwaway sport inside db_conn's rolled-back
transaction."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any

import model_rows as m  # pyright: ignore[reportMissingImports]  (on sys.path via conftest)
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, event, text

from api import performance, wave
from engine.core import break_even, wilson_interval

MakeToken = Callable[..., str]

SLATE_NOW = "2026-10-10T14:15:00-04:00"  # Sat 2:15 PM ET: Performance's fixture time
OFFSEASON_NOW = "2027-02-08T06:00:00-05:00"  # Mon 6:00 AM ET, no game still to come
THROUGH_5 = "?season=2026&season_type=regular&week=5"
LIVE = ("picks", "wins", "losses", "pushes", "voids", "pending", "win_pct", "units", "roi_pct",
        "avg_clv")  # fmt: skip

SEEDED_V1 = (
    "SELECT id FROM model_versions WHERE sport_id = 'cfb' AND market = 'spread'"
    " AND name = 'power' AND version = 'v1.0' AND deleted_at IS NULL"
)
SEEDED_V1_SUMMARY = (
    f"SELECT metrics FROM model_runs WHERE model_version_id = ({SEEDED_V1})"
    " AND run_type = 'backtest' AND status = 'succeeded' ORDER BY finished_at DESC, id DESC LIMIT 1"
)

# model_record's rows for the seeded version's 2026, read directly.
VIEW_ROWS = text(
    f"""
    SELECT breakdown, season_type, week, tier, edge_bucket, picks, wins, losses, pushes, voids,
        pending, win_pct, units, roi_pct, avg_clv
    FROM model_record
    WHERE model_version_id = ({SEEDED_V1}) AND season = 2026 AND breakdown = :breakdown
    ORDER BY season_type = 'postseason', week
    """
)


def _get(
    client: TestClient,
    make_token: MakeToken,
    monkeypatch: pytest.MonkeyPatch,
    query: str = "",
    at: str = SLATE_NOW,
) -> dict[str, Any]:
    monkeypatch.setenv("FIXTURE_NOW", at)
    response = client.get(
        f"/api/py/performance{query}", headers={"Authorization": f"Bearer {make_token()}"}
    )
    assert response.status_code == 200, response.text
    return response.json()


def _view(conn: Connection, breakdown: str) -> list[Any]:
    return list(conn.execute(VIEW_ROWS, {"breakdown": breakdown}).all())


def _num(value: Any) -> Any:
    return float(value) if isinstance(value, Decimal) else value


def _equal_fields(got: dict[str, Any], row: Any) -> None:
    for name in LIVE:
        assert got[name] == pytest.approx(_num(getattr(row, name))), name


def _wlpu(rows: list[dict[str, Any]]) -> tuple[int, int, int, float]:
    return (
        sum(r["wins"] for r in rows),
        sum(r["losses"] for r in rows),
        sum(r["pushes"] for r in rows),
        round(sum(r["units"] for r in rows), 6),
    )


# AC-1


def test_the_kpis_are_model_records_newest_to_date_row(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """At 2:15 PM week 6 has picks (Tulane @ Memphis won), so the season is week 6's to-date
    row: 32-24-1 (test_api_shell)."""
    body = _get(client, make_token, monkeypatch)
    newest = _view(db_conn, "to_date")[-1]

    assert (body["season"], body["through"]["week"]) == (2026, newest.week) == (2026, 6)
    _equal_fields(body["record"], newest)
    assert (newest.wins, newest.losses, newest.pushes) == (32, 24, 1)


def test_the_break_even_and_range_come_from_engine_core(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch)
    record = body["record"]
    low, high = wilson_interval(record["wins"], record["losses"]) or (0.0, 0.0)

    assert body["break_even_pct"] == pytest.approx(100 * break_even(-110))
    assert round(body["break_even_pct"], 1) == 52.4
    assert record["win_pct_low"] == pytest.approx(100 * low)
    assert record["win_pct_high"] == pytest.approx(100 * high)


def test_through_week_5_the_kpis_read_31_24_1(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch, THROUGH_5)
    record = body["record"]

    assert body["through"] == {"season": 2026, "season_type": "regular", "week": 5}
    assert (record["wins"], record["losses"], record["pushes"], record["picks"]) == (31, 24, 1, 56)
    assert round(record["win_pct"], 1) == 56.4
    assert round(record["units"], 1) == 4.6
    assert round(record["roi_pct"], 1) == 7.6
    assert round(record["avg_clv"], 1) == 0.9
    # Wilson on 31-24 (D-132): 43.3–68.6, worked by hand in test_core_probability.
    assert (round(record["win_pct_low"], 1), round(record["win_pct_high"], 1)) == (43.3, 68.6)


# AC-2


def test_units_by_week_has_each_week_with_picks_and_the_running_units(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch)
    weeks = body["weeks"]
    view = _view(db_conn, "week")

    assert [w["week"] for w in weeks] == [r.week for r in view] == [1, 2, 3, 4, 5, 6]
    for got, row in zip(weeks, view, strict=True):
        _equal_fields(got, row)
    (week_5,) = [w for w in weeks if w["week"] == 5]
    assert round(week_5["cumulative_units"], 1) == 4.6
    assert week_5["cumulative_graded"] == 31 + 24
    assert weeks[-1]["cumulative_units"] == pytest.approx(body["record"]["units"])


# AC-3


def test_through_week_5_the_tiers_read_a_7_3_b_12_9_1_c_12_12(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch, THROUGH_5)

    assert [(t["key"], t["wins"], t["losses"], t["pushes"]) for t in body["tiers"]] == [
        ("A", 7, 3, 0), ("B", 12, 9, 1), ("C", 12, 12, 0)
    ]  # fmt: skip


def test_the_tiers_and_buckets_are_the_newest_to_date_rows(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch)
    pairs = (("tiers", "tier", "tier"), ("buckets", "bucket", "edge_bucket"))
    for name, breakdown, column in pairs:
        view = {getattr(r, column): r for r in _view(db_conn, breakdown) if r.week == 6}
        assert {row["key"] for row in body[name]} == set(view), name
        for row in body[name]:
            _equal_fields(row, view[row["key"]])


@pytest.mark.parametrize("query", ["", THROUGH_5])
def test_each_breakdown_adds_up_to_the_season(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, query: str
):
    body = _get(client, make_token, monkeypatch, query)
    record = body["record"]
    season = (record["wins"], record["losses"], record["pushes"], round(record["units"], 6))

    for name in ("weeks", "tiers", "buckets", "conferences", "sides"):
        assert _wlpu(body[name]) == season, name
        assert sum(r["picks"] for r in body[name]) == record["picks"], name


# AC-4


def test_the_backtest_is_the_published_summary(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    backtest = _get(client, make_token, monkeypatch)["backtest"]
    validation, holdout = backtest["validation"], backtest["holdout"]

    assert validation["seasons"] == list(range(2016, 2024))
    assert (round(validation["win_pct"], 1), validation["picks"]) == (54.1, 1184)
    assert round(validation["roi_pct"], 1) == 3.3
    assert holdout["seasons"] == [2024, 2025]
    assert (round(holdout["win_pct"], 1), holdout["picks"], round(holdout["roi_pct"], 1)) == (
        53.2, 263, 1.6
    )  # fmt: skip
    assert (backtest["accuracy"]["mae"], backtest["accuracy"]["closing_mae"]) == (12.9, 12.6)
    assert [b["label"] for b in backtest["pick_buckets"]] == ["2.5–3.5", "3.5–5.0", "5.0–7.0",
                                                              "7.0+"]  # fmt: skip
    assert [b["picks"] for b in backtest["pick_buckets"]] == [512, 431, 176, 65]
    top = backtest["calibration"][-1]
    assert (top["low_pct"], top["high_pct"], round(top["hit_rate_pct"], 1)) == (65.0, None, 59.6)
    assert round(top["gap"], 1) == -5.4
    summary = db_conn.execute(text(SEEDED_V1_SUMMARY)).scalar_one()
    assert [(g["key"], g["status"]) for g in backtest["gates"]] == [
        (g["key"], g["status"]) for g in summary["gates"]
    ]
    assert backtest["calibrated"] is False  # the fixture's calibration gate fails


def _backtest(conn: Connection, version_id: int, metrics: Any, finished_at: datetime) -> None:
    conn.execute(
        text(
            "INSERT INTO model_runs (model_version_id, run_type, status, started_at, finished_at,"
            " metrics) VALUES (:v, 'backtest', 'succeeded', :at, :at, CAST(:metrics AS jsonb))"
        ),
        {"v": version_id, "at": finished_at, "metrics": json.dumps(metrics)},
    )


def test_the_backtest_tiers_are_the_published_records(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """TASK-095: the summary's `pick_tiers`, its fractions as percentages."""
    tiers = _get(client, make_token, monkeypatch)["backtest"]["pick_tiers"]
    stored = db_conn.execute(text(SEEDED_V1_SUMMARY)).scalar_one()["pick_tiers"]

    assert [(t["tier"], t["picks"], t["wins"], t["losses"], t["pushes"]) for t in tiers] == [
        (t["tier"], t["picks"], t["wins"], t["losses"], t["pushes"]) for t in stored
    ]
    assert [t["win_pct"] for t in tiers] == pytest.approx([100 * t["win_pct"] for t in stored])
    assert [t["roi_pct"] for t in tiers] == pytest.approx([100 * t["roi"] for t in stored])
    assert [(t["tier"], t["picks"], round(t["win_pct"], 1)) for t in tiers] == [
        ("A", 241, 56.2), ("B", 431, 54.3), ("C", 512, 52.9)
    ]  # fmt: skip


def test_a_summary_published_before_the_tier_records_has_none(db_conn: Connection):
    version = _shown(db_conn)
    metrics = dict(db_conn.execute(text(SEEDED_V1_SUMMARY)).scalar_one())
    del metrics["pick_tiers"]
    _backtest(db_conn, version, metrics, NOW - timedelta(days=30))

    got = performance.load(db_conn, NOW, m.SPORT)

    assert got.backtest is not None and got.backtest.pick_tiers is None


# TASK-095 AC-1: the shown version's pick rules (D-055)


def _stored_picks(conn: Connection) -> dict[str, Any]:
    spec = conn.execute(text(f"SELECT spec FROM model_versions WHERE id = ({SEEDED_V1})"))
    return spec.scalar_one()["picks"]


@pytest.mark.parametrize("query", ["", "?scope=all", THROUGH_5])
def test_the_rules_are_the_shown_versions_stored_ones(
    client: TestClient,
    make_token: MakeToken,
    monkeypatch: pytest.MonkeyPatch,
    db_conn: Connection,
    query: str,
):
    rules = _get(client, make_token, monkeypatch, query)["rules"]
    stored = _stored_picks(db_conn)

    assert rules == {
        "min_edge_pts": stored["min_edge_pts"],
        "min_prob": stored["min_prob"],
        "tiers": stored["tiers"],
    }


def _version_with_picks(conn: Connection, picks: dict[str, Any]) -> int:
    """A shown version under model_rows' sport whose stored pick rules are these."""
    m.sport(conn)
    spec = conn.execute(text(f"SELECT spec FROM model_versions WHERE id = ({SEEDED_V1})"))
    stored = spec.scalar_one()
    return conn.execute(
        text(
            "INSERT INTO model_versions (sport_id, market, name, version, spec,"
            " spec_schema_version, created_by, status, created_at)"
            " VALUES (:sport, 'spread', 'perf', 'v1', CAST(:spec AS jsonb), 1, 'user',"
            " 'production', :at) RETURNING id"
        ),
        {
            "sport": m.SPORT,
            "spec": json.dumps({**stored, "picks": {**stored["picks"], **picks}}),
            "at": NOW - timedelta(days=60),
        },
    ).scalar_one()


def test_a_version_with_other_tiers_returns_those(db_conn: Connection):
    """No run at all: a spec that tunes no pick setting still has rules."""
    _version_with_picks(db_conn, {"min_edge_pts": 8.0, "tiers": {"A": 11, "B": 9, "C": 6}})

    rules = performance.load(db_conn, NOW, m.SPORT).rules

    assert rules is not None
    assert (rules.min_edge_pts, rules.tiers.A, rules.tiers.B, rules.tiers.C) == (8, 11, 9, 6)


def _scheduled(
    conn: Connection, version_id: int, choice: float, finished_at: datetime, status: str,
    run_type: str,
) -> None:  # fmt: skip
    conn.execute(
        text(
            "INSERT INTO model_runs (model_version_id, run_type, season, season_type, week,"
            " as_of, status, started_at, finished_at, fitted_params)"
            " VALUES (:v, :type, :season, 'regular', 1, :at, :status, :at, :at,"
            " CAST(:params AS jsonb))"
        ),
        {
            "v": version_id,
            "type": run_type,
            "season": m.SEASON,
            "at": finished_at,
            "status": status,
            "params": json.dumps({"choices": {"picks.tiers.A": choice}}),
        },
    )


def test_a_tuned_pick_setting_is_the_newest_weekly_runs_choice(db_conn: Connection):
    """The newest succeeded scheduled run finished by now decides: not a later adhoc, failed or
    future one."""
    version = _version_with_picks(
        db_conn, {"tiers": {"A": {"tune": [5.0, 6.0, 7.0, 8.0, 9.0]}, "B": 3.5, "C": 2.5}}
    )

    assert performance.load(db_conn, NOW, m.SPORT).rules is None  # unresolved: no run

    _scheduled(db_conn, version, 5.0, NOW - timedelta(days=14), "succeeded", "scheduled")
    _scheduled(db_conn, version, 6.0, NOW - timedelta(days=7), "succeeded", "scheduled")
    _scheduled(db_conn, version, 7.0, NOW - timedelta(days=2), "succeeded", "adhoc")
    _scheduled(db_conn, version, 8.0, NOW - timedelta(days=1), "failed", "scheduled")
    _scheduled(db_conn, version, 9.0, NOW + timedelta(days=1), "succeeded", "scheduled")

    rules = performance.load(db_conn, NOW, m.SPORT).rules

    assert rules is not None and rules.tiers.A == 6.0


def test_no_live_field_changes_with_the_backtests_numbers(db_conn: Connection):
    """A newer summary with other numbers (the holdout's record as the validation's) changes the
    backtest object and nothing live: D-071's "never summed into live numbers"."""
    now = datetime.fromisoformat(SLATE_NOW)
    before = performance.load(db_conn, now)
    metrics = dict(db_conn.execute(text(SEEDED_V1_SUMMARY)).scalar_one())
    metrics["validation"] = {**metrics["holdout"], "run": metrics["validation"]["run"]}
    metrics["accuracy"] = metrics["holdout"]["accuracy"]
    version = db_conn.execute(text(SEEDED_V1)).scalar_one()
    _backtest(db_conn, version, metrics, now - timedelta(days=1))

    after = performance.load(db_conn, now)

    assert before.backtest is not None and after.backtest is not None
    assert after.backtest.validation.picks == 263 != before.backtest.validation.picks
    live = {"backtest", "shell"}
    assert after.model_dump(exclude=live) == before.model_dump(exclude=live)


# AC-4 and AC-5 on constructed rows (model_rows' sport)

NOW = m.utc(m.SEASON, 10, 1, 12)


def _shown(conn: Connection) -> int:
    """A production version under model_rows' sport: the shown one there."""
    m.sport(conn)
    spec = conn.execute(text(f"SELECT spec FROM model_versions WHERE id = ({SEEDED_V1})"))
    return conn.execute(
        text(
            "INSERT INTO model_versions (sport_id, market, name, version, spec,"
            " spec_schema_version, created_by, status, created_at)"
            " VALUES (:sport, 'spread', 'perf', 'v1', CAST(:spec AS jsonb), 1, 'user',"
            " 'production', :at) RETURNING id"
        ),
        {"sport": m.SPORT, "spec": json.dumps(spec.scalar_one()), "at": NOW - timedelta(days=60)},
    ).scalar_one()


def test_a_version_with_no_summary_has_no_backtest(db_conn: Connection):
    _shown(db_conn)

    got = performance.load(db_conn, NOW, m.SPORT)

    assert got.backtest is None


def test_a_version_with_a_summary_and_no_live_picks(db_conn: Connection):
    """The boards' "no live picks yet": every live figure empty, the backtest intact."""
    version = _shown(db_conn)
    home, away = m.team(db_conn, "perf-home"), m.team(db_conn, "perf-away")
    m.game(db_conn, home, away, NOW + timedelta(days=3), week=6, status="scheduled")
    metrics = db_conn.execute(text(SEEDED_V1_SUMMARY)).scalar_one()
    _backtest(db_conn, version, metrics, NOW - timedelta(days=30))

    for scope in ("season", "all"):
        got = performance.load(db_conn, NOW, m.SPORT, scope=scope)  # type: ignore[arg-type]

        assert (got.season, got.seasons, got.through, got.record) == (m.SEASON, [], None, None)
        assert got.first_pick_at is None
        assert got.weeks == got.tiers == got.buckets == got.conferences == got.sides == []
        assert got.backtest is not None and got.backtest.validation.picks == 1184


def test_all_time_is_every_season_with_picks(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    """The fixture's only live season is 2026, so all-time equals it: and so the Python tally
    all-time takes agrees with `model_record` field by field."""
    season = _get(client, make_token, monkeypatch)
    every = _get(client, make_token, monkeypatch, "?scope=all")

    assert (every["scope"], every["seasons"]) == ("all", [2026])
    for name in ("through", "backtest", "first_pick_at"):
        assert every[name] == season[name], name
    # The tally and the view's numerics agree to rounding, not necessarily to the last bit.
    assert every["record"] == pytest.approx(season["record"])
    for name in ("weeks", "tiers", "buckets", "conferences", "sides"):
        assert len(every[name]) == len(season[name]), name
        for mine, theirs in zip(every[name], season[name], strict=True):
            assert mine == pytest.approx(theirs), name


def test_all_time_adds_up_every_season(db_conn: Connection):
    """Two seasons: all-time holds both, the KPIs tallied across them by the view's rules, and the
    weeks run on from one season into the next."""
    version = _shown(db_conn)
    book = m.book(db_conn)
    run = m.run(db_conn, version, 1, NOW - timedelta(days=400), run_type="scheduled")
    for season, side in ((m.SEASON - 1, "away"), (m.SEASON, "home")):
        home, away = m.team(db_conn, f"all-{season}-home"), m.team(db_conn, f"all-{season}-away")
        kickoff = NOW - timedelta(days=365 * (m.SEASON - season) + 7)
        game = m.game(db_conn, home, away, kickoff, week=1, season=season)
        snapshot = m.line(db_conn, game, book, kickoff - timedelta(days=2), -3.0)
        prediction = m.prediction(db_conn, run, version, game)
        m.pick(db_conn, prediction, version, game, snapshot, kickoff - timedelta(days=1),
               side=side, line=-3.0)  # fmt: skip

    season = performance.load(db_conn, NOW, m.SPORT)
    every = performance.load(db_conn, NOW, m.SPORT, scope="all")

    assert season.seasons == [m.SEASON] and every.seasons == [m.SEASON - 1, m.SEASON]
    assert every.record is not None
    # Home won by 10 against −3: the home pick won (+1.0u), the away pick lost (−1.1u).
    assert (every.record.wins, every.record.losses) == (1, 1)
    assert every.record.units == pytest.approx(-0.1)
    assert every.record.roi_pct == pytest.approx(100 * -0.1 / 2.2)
    assert [(w.season, w.cumulative_units) for w in every.weeks] == [
        (m.SEASON - 1, pytest.approx(-1.1)), (m.SEASON, pytest.approx(-0.1))
    ]  # fmt: skip


def test_the_off_season_reads_the_season_just_ended(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, at=OFFSEASON_NOW)
    newest = _view(db_conn, "to_date")[-1]

    assert body["shell"]["week"] is None  # no coming week: the off-season
    assert (body["season"], body["seasons"]) == (2026, [2026])
    assert body["through"] == {"season": 2026, "season_type": newest.season_type,
                               "week": newest.week}  # fmt: skip
    _equal_fields(body["record"], newest)


def test_a_week_without_picks_has_no_entry(db_conn: Connection):
    """Weeks 1 and 3 have picks and week 2 has none: units by week lists 1 and 3, the running
    units carry across the gap."""
    version = _shown(db_conn)
    book = m.book(db_conn)
    run = m.run(db_conn, version, 1, NOW - timedelta(days=30), run_type="scheduled")
    for week in (1, 2, 3):
        home, away = m.team(db_conn, f"gap-{week}-home"), m.team(db_conn, f"gap-{week}-away")
        kickoff = NOW - timedelta(days=28 - 7 * week)
        game = m.game(db_conn, home, away, kickoff, week=week)
        if week != 2:
            snapshot = m.line(db_conn, game, book, kickoff - timedelta(days=2), -3.0)
            prediction = m.prediction(db_conn, run, version, game)
            m.pick(db_conn, prediction, version, game, snapshot, kickoff - timedelta(days=1),
                   side="home", line=-3.0)  # fmt: skip

    for scope in ("season", "all"):
        got = performance.load(db_conn, NOW, m.SPORT, scope=scope)  # type: ignore[arg-type]

        assert [(w.week, w.units, w.cumulative_units) for w in got.weeks] == [
            (1, 1.0, 1.0), (3, 1.0, 2.0)
        ], scope  # fmt: skip


# The conference and favorite/underdog rules (D-193)


def test_a_picks_side_and_conference(db_conn: Connection):
    """Favorite: laying points at the line picked at; a line of 0 is a pick'em. Conference: the
    picked team's that season, None without one."""
    version = _shown(db_conn)
    book = m.book(db_conn)
    run = m.run(db_conn, version, 1, NOW - timedelta(days=30), run_type="scheduled")
    # The last has no line: the column allows it, though the engine never writes one (schema
    # review); it's listed under None rather than failing the request.
    cases = (("home", -3.0, "favorite"), ("away", 3.0, "favorite"), ("home", 3.0, "underdog"),
             ("away", -3.0, "underdog"), ("home", 0.0, "pickem"), ("home", None, None))  # fmt: skip
    for i, (side, line, _) in enumerate(cases):
        home, away = m.team(db_conn, f"side-{i}-home"), m.team(db_conn, f"side-{i}-away")
        db_conn.execute(
            text("UPDATE team_seasons SET conference = 'Pytest East' WHERE team_id = :t"),
            {"t": home},
        )
        kickoff = NOW - timedelta(days=20 - i)
        game = m.game(db_conn, home, away, kickoff, week=1)
        snapshot = m.line(db_conn, game, book, kickoff - timedelta(days=2), line)
        prediction = m.prediction(db_conn, run, version, game)
        m.pick(db_conn, prediction, version, game, snapshot, kickoff - timedelta(days=1),
               side=side, line=line)  # fmt: skip

    got = performance.load(db_conn, NOW, m.SPORT)

    assert [(s.key, s.picks) for s in got.sides] == [("favorite", 2), ("underdog", 2),
                                                      ("pickem", 1), (None, 1)]  # fmt: skip
    assert [(c.key, c.picks) for c in got.conferences] == [("Pytest East", 4), (None, 2)]


# AC-6


@pytest.mark.parametrize(("query", "count"), [("", 4), ("?scope=all", 3)])
def test_performance_runs_its_queries_in_one_concurrent_wave(
    client: TestClient,
    make_token: MakeToken,
    monkeypatch: pytest.MonkeyPatch,
    query: str,
    count: int,
):
    """Every statement waits at a barrier for the others: run one after the other, the first
    breaks the barrier and the request fails. A warm call first keeps the driver's first-connect
    queries out of the count."""
    from api import main

    _get(client, make_token, monkeypatch, query)
    statements: list[str] = []
    barrier = threading.Barrier(count, timeout=5)
    lock = threading.Lock()

    def counted(conn, cursor, statement, parameters, context, executemany):
        with lock:
            statements.append(statement)
        barrier.wait()

    engine = main.engine()
    event.listen(engine, "before_cursor_execute", counted)
    try:
        _get(client, make_token, monkeypatch, query)
    finally:
        event.remove(engine, "before_cursor_execute", counted)

    assert len(statements) == count <= len(performance.QUERIES) <= wave.QUERY_BUDGET


def test_performance_rejects_a_missing_or_bad_token(client: TestClient, make_token: MakeToken):
    assert client.get("/api/py/performance").status_code == 401
    bad = make_token(secret="not-the-api-secret-" + "x" * 40)
    response = client.get("/api/py/performance", headers={"Authorization": f"Bearer {bad}"})
    assert response.status_code == 401


REFUSED = ("?season=2026&week=5", "?season_type=regular&week=5",
           "?season=2026&season_type=regular", "?scope=career")  # fmt: skip


@pytest.mark.parametrize("query", REFUSED)
def test_a_partial_week_or_an_unknown_scope_is_refused(
    client: TestClient, make_token: MakeToken, query: str
):
    headers = {"Authorization": f"Bearer {make_token()}"}
    assert client.get(f"/api/py/performance{query}", headers=headers).status_code == 422


def test_the_performance_route_is_in_the_schema():
    from api import main

    assert "/api/py/performance" in main.app.openapi()["paths"]


@pytest.mark.parametrize(("scope", "name"), [("season", "picks"), ("season", "record"),
                                             ("all", "picks")])  # fmt: skip
def test_the_picks_and_records_are_read_for_the_shown_version_alone(
    db_conn: Connection, scope: str, name: str
):
    """The views' version filter applies at every picks scan, through an index, so no other
    version's picks are graded first (.claude/rules/database.md › Views & queries)."""
    now = datetime.fromisoformat(SLATE_NOW)
    sql, params = performance.queries(now, scope=scope)[name]  # type: ignore[arg-type]
    scans = m.scans(m.explain(db_conn, str(sql), params), "picks")
    assert scans
    for node in scans:
        assert node["Node Type"] != "Seq Scan", node
        applied = " ".join(node.get(k, "") for k in ("Index Cond", "Recheck Cond", "Filter"))
        assert "model_version_id" in applied, node
        if (scope, name) == ("season", "picks"):  # the season's games reach the index too
            cond = node.get("Index Cond") or node.get("Recheck Cond") or ""
            assert "game_id" in cond, node
