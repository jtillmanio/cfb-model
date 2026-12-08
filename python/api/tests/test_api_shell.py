"""The app shell's block on every screen endpoint (TASK-053): season and coming week, the shown
version and its record, lines updated and stale, the week's picks.

The route tests read the fixture CI loads before pytest (`pnpm db:seed`, D-089) at a fixture time
(FIXTURE_NOW, honored with APP_ENV=test). The `load` tests build rows under model_rows' throwaway
sport inside db_conn's rolled-back transaction."""

from __future__ import annotations

import json
import re
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import model_rows as m  # pyright: ignore[reportMissingImports]  (on sys.path via conftest)
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, event, text

from api import clock, shell, wave

MakeToken = Callable[..., str]

SLATE_NOW = "2026-10-10T14:15:00-04:00"  # Sat 2:15 PM ET, the slate's fixture time
OFFSEASON_NOW = "2027-02-08T06:00:00-05:00"  # Mon 6:00 AM ET, no game still to come

SEEDED_V1 = (
    "SELECT id FROM model_versions WHERE sport_id = 'cfb' AND market = 'spread'"
    " AND name = 'power' AND version = 'v1.0' AND deleted_at IS NULL"
)


def _get_shell(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, at: str
) -> dict[str, Any]:
    monkeypatch.setenv("FIXTURE_NOW", at)
    response = client.get("/api/py/teams", headers={"Authorization": f"Bearer {make_token()}"})
    assert response.status_code == 200, response.text
    return response.json()["shell"]


# AC-1


def test_the_slate_shell_on_the_fixture(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """Week 6 of 2026, v1.0's record through week 6 (32-24-1, Tulane @ Memphis won), the Sat
    9:00 AM ET pull 5 h 15 m old, so not stale, and the 9 week-6 picks."""
    body = _get_shell(client, make_token, monkeypatch, SLATE_NOW)

    expected = db_conn.execute(
        text(
            "SELECT wins, losses, pushes, win_pct, units, avg_clv FROM model_record"
            f" WHERE model_version_id = ({SEEDED_V1}) AND season = 2026"
            " AND breakdown = 'to_date' AND season_type = 'regular' AND week = 6"
        )
    ).one()
    assert (expected.wins, expected.losses, expected.pushes) == (32, 24, 1)

    assert {k: body[k] for k in ("season", "season_type", "week")} == {
        "season": 2026,
        "season_type": "regular",
        "week": 6,
    }
    assert body["model"] == {"name": "power", "version": "v1.0"}
    record = body["record"]
    assert (record["wins"], record["losses"], record["pushes"]) == (32, 24, 1)
    assert record["win_pct"] == pytest.approx(float(expected.win_pct))
    assert record["units"] == pytest.approx(float(expected.units))
    assert record["avg_clv"] == pytest.approx(float(expected.avg_clv))
    assert body["record_label"] == "live"
    updated = datetime.fromisoformat(body["lines_updated_at"])
    assert updated == datetime(2026, 10, 10, 13, tzinfo=UTC)
    assert body["stale"] is False
    assert body["picks"] == 9


def test_a_contest_pick_stays_out_of_the_weeks_pick_count(db_conn: Connection):
    """TASK-067 (AC-4): v1.0's contest pick on a week-6 game it has no market pick on (UNLV @
    Boise State) leaves the shell's week-6 picks at 9, because the count reads market picks
    only (TASK-053)."""
    game_id, prediction_id, version_id = db_conn.execute(
        text(
            "SELECT g.id, p.id, p.model_version_id FROM games g"
            " JOIN predictions p ON p.game_id = g.id"
            f" WHERE g.source_id = '2026-w6-unlv-bsu' AND p.model_version_id = ({SEEDED_V1})"
        )
    ).one()
    contest_id = m.contest(db_conn, m.user(db_conn))
    picked_at = datetime(2026, 10, 9, 1, 10, tzinfo=UTC)  # Thu 9:10 PM ET
    line = m.contest_line(db_conn, contest_id, game_id, -10.0, picked_at, period=6)
    m.contest_pick(db_conn, prediction_id, version_id, game_id, line, picked_at,
                   side="home", line=-10.0)  # fmt: skip
    assert db_conn.execute(
        text("SELECT count(*) FROM current_picks WHERE game_id = :g AND line_source = 'contest'"),
        {"g": game_id},
    ).scalar_one() == 1

    got = shell.load(db_conn, datetime.fromisoformat(SLATE_NOW), "cfb")

    assert (got.week, got.picks) == (6, 9)


# AC-2

NOW = m.utc(m.SEASON, 9, 1, 12)


def _version(conn: Connection, name: str, status: str, created_at: datetime) -> int:
    return conn.execute(
        text(
            "INSERT INTO model_versions (sport_id, market, name, version, spec,"
            " spec_schema_version, created_by, status, created_at)"
            " VALUES (:sport, 'spread', :name, 'v1', '{}', 1, 'user', :status, :at) RETURNING id"
        ),
        {"sport": m.SPORT, "name": name, "status": status, "at": created_at},
    ).scalar_one()


def _coming_game(
    conn: Connection, *, season: int = m.SEASON, kickoff: datetime | None = None
) -> int:
    m.sport(conn)
    home, away = m.team(conn, f"home-{season}"), m.team(conn, f"away-{season}")
    return m.game(conn, home, away, kickoff or NOW + timedelta(days=6), week=1,
                  status="scheduled", season=season)  # fmt: skip


def test_a_candidate_with_a_scheduled_run_this_season_is_shown(db_conn: Connection):
    _coming_game(db_conn)
    candidate = _version(db_conn, "paper", "candidate", m.utc(2030, 8, 1))
    m.run(db_conn, candidate, 1, m.utc(2030, 8, 30), run_type="scheduled")

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.model is not None and got.model.name == "paper"
    assert (got.season, got.week, got.picks) == (m.SEASON, 1, 0)


def test_the_newest_qualifying_candidate_is_shown(db_conn: Connection):
    _coming_game(db_conn)
    for name, created in (("older", m.utc(2030, 7, 1)), ("newer", m.utc(2030, 8, 1))):
        version_id = _version(db_conn, name, "candidate", created)
        m.run(db_conn, version_id, 1, m.utc(2030, 8, 30), run_type="scheduled")

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.model is not None and got.model.name == "newer"


def test_a_production_version_wins_over_a_candidate(db_conn: Connection):
    _coming_game(db_conn)
    candidate = _version(db_conn, "paper", "candidate", m.utc(2030, 8, 1))
    m.run(db_conn, candidate, 1, m.utc(2030, 8, 30), run_type="scheduled")
    _version(db_conn, "live", "production", m.utc(2030, 6, 1))

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.model is not None and got.model.name == "live"


@pytest.mark.parametrize(
    ("run_type", "run_status"),
    [("backtest", "succeeded"), ("adhoc", "succeeded"), ("scheduled", "failed")],
)
def test_a_candidate_without_a_succeeded_scheduled_run_is_not_shown(
    db_conn: Connection, run_type: str, run_status: str
):
    _coming_game(db_conn)
    candidate = _version(db_conn, "paper", "candidate", m.utc(2030, 8, 1))
    m.run(db_conn, candidate, 1, m.utc(2030, 8, 30), run_type=run_type, status=run_status)

    got = shell.load(db_conn, NOW, m.SPORT)

    assert (got.model, got.record, got.record_label, got.picks) == (None, None, None, None)


def test_a_candidate_whose_scheduled_run_is_last_season_is_not_shown(db_conn: Connection):
    """The run is in 2030 (model_rows' season); the coming game is in 2031."""
    _coming_game(db_conn, season=m.SEASON + 1, kickoff=m.utc(2031, 9, 6, 16))
    candidate = _version(db_conn, "paper", "candidate", m.utc(2030, 8, 1))
    m.run(db_conn, candidate, 1, m.utc(2030, 8, 30), run_type="scheduled")

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.season == m.SEASON + 1
    assert got.model is None


def test_no_version_still_answers_200(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(shell, "SPORT", "no-such-sport")
    body = _get_shell(client, make_token, monkeypatch, SLATE_NOW)

    assert (body["model"], body["record"], body["record_label"], body["picks"]) == (
        None,
        None,
        None,
        None,
    )


# AC-3


@pytest.mark.parametrize(("hours", "stale"), [(23, False), (24, False), (25, True)])
def test_lines_are_stale_after_24_hours(db_conn: Connection, hours: int, stale: bool):
    game_id = _coming_game(db_conn)
    book_id = m.book(db_conn)
    m.line(db_conn, game_id, book_id, NOW - timedelta(days=3), -3.0)
    m.line(db_conn, game_id, book_id, NOW - timedelta(hours=hours), -3.5)

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.lines_updated_at == NOW - timedelta(hours=hours)
    assert got.stale is stale


def test_a_closing_line_is_not_a_pull(db_conn: Connection):
    """CFBD's untimed close isn't a `lines` pull, so it never counts as an update."""
    game_id = _coming_game(db_conn)
    book_id = m.book(db_conn)
    m.line(db_conn, game_id, book_id, NOW - timedelta(hours=30), -3.0)
    m.line(db_conn, game_id, book_id, NOW - timedelta(hours=1), -3.5, kind="closing")

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.lines_updated_at == NOW - timedelta(hours=30)
    assert got.stale is True


def test_another_seasons_pull_is_not_this_seasons_update(db_conn: Connection):
    """Lines updated reads the shown season's games only."""
    game_id = _coming_game(db_conn)
    old_season = _coming_game(db_conn, season=m.SEASON - 1, kickoff=m.utc(2029, 9, 8, 16))
    book_id = m.book(db_conn)
    m.line(db_conn, game_id, book_id, NOW - timedelta(hours=30), -3.0)
    m.line(db_conn, old_season, book_id, NOW - timedelta(hours=1), -7.0)

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.lines_updated_at == NOW - timedelta(hours=30)
    assert got.stale is True


def test_a_pull_after_now_is_not_an_update_yet(db_conn: Connection):
    """At a fixture time before a stored pull, that pull hasn't happened: the shell reads the
    newest one up to now."""
    game_id = _coming_game(db_conn)
    book_id = m.book(db_conn)
    m.line(db_conn, game_id, book_id, NOW - timedelta(hours=30), -3.0)
    m.line(db_conn, game_id, book_id, NOW + timedelta(hours=2), -3.5)

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.lines_updated_at == NOW - timedelta(hours=30)
    assert got.stale is True


# AC-4


def test_the_offseason_shell_names_the_last_season(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get_shell(client, make_token, monkeypatch, OFFSEASON_NOW)

    assert (body["season"], body["season_type"], body["week"]) == (2026, None, None)
    assert body["record_label"] == "final"
    assert body["record"] is not None and body["record"]["wins"] == 32
    assert (body["stale"], body["picks"]) == (False, None)


def test_the_offseason_shell_names_the_next_season_and_its_first_week(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    """TASK-062, D-164: `season` stays the season that ended; the coming one is `next_season`,
    its first week after now `next_week` (CFBD numbers the opening Saturday week 1)."""
    body = _get_shell(client, make_token, monkeypatch, OFFSEASON_NOW)

    assert (body["next_season"], body["next_week"]) == (2027, 1)


def test_in_season_the_shell_names_no_next_season(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get_shell(client, make_token, monkeypatch, SLATE_NOW)

    assert (body["next_season"], body["next_week"]) == (None, None)


def _season_row(conn: Connection, year: int, starts: list[datetime]) -> None:
    weeks = [
        {"week": i + 1, "season_type": "regular", "start": s.isoformat(), "end": s.isoformat()}
        for i, s in enumerate(starts)
    ]
    conn.execute(
        text(
            "INSERT INTO seasons (sport_id, year, source, start_date, end_date, weeks)"
            " VALUES (:sport, :year, 'test', :d, :d, CAST(:weeks AS jsonb))"
        ),
        {"sport": m.SPORT, "year": year, "d": starts[0].date(), "weeks": json.dumps(weeks)},
    )


def test_the_next_week_is_the_earliest_later_week_after_now(db_conn: Connection):
    """A later season's first week still ahead is named; a week that has started is not, and a
    season with no weeks to come names nothing."""
    m.sport(db_conn)
    home, away = m.team(db_conn, "home-next"), m.team(db_conn, "away-next")
    m.game(db_conn, home, away, m.utc(2030, 9, 7, 16), week=1, season=2030)
    _season_row(db_conn, 2031, [m.utc(2031, 8, 30, 7), m.utc(2031, 9, 6, 7)])
    _season_row(db_conn, 2032, [m.utc(2032, 8, 28, 7)])

    got = shell.load(db_conn, m.utc(2031, 9, 1), m.SPORT)
    assert (got.season, got.week, got.next_season, got.next_week) == (2030, None, 2031, 2)

    later = shell.load(db_conn, m.utc(2032, 1, 1), m.SPORT)
    assert (later.next_season, later.next_week) == (2032, 1)


def test_no_later_season_names_no_next_season(db_conn: Connection):
    m.sport(db_conn)
    home, away = m.team(db_conn, "home-none"), m.team(db_conn, "away-none")
    m.game(db_conn, home, away, m.utc(2030, 9, 7, 16), week=1, season=2030)
    _season_row(db_conn, 2030, [m.utc(2030, 9, 7, 7)])

    got = shell.load(db_conn, m.utc(2031, 1, 1), m.SPORT)

    assert (got.next_season, got.next_week) == (None, None)


def test_after_the_last_game_the_shell_names_the_latest_season(db_conn: Connection):
    """Every game of 2030 and 2031 has started: the season is 2031, with no week, and the shown
    version's 2031 record is final."""
    m.sport(db_conn)
    home, away = m.team(db_conn, "home-final"), m.team(db_conn, "away-final")
    m.game(db_conn, home, away, m.utc(2030, 9, 7, 16), week=1, season=2030)
    last = m.game(db_conn, home, away, m.utc(2031, 9, 6, 16), week=1, season=2031,
                  points=(31, 10))  # fmt: skip
    version_id = _version(db_conn, "live", "production", m.utc(2030, 6, 1))
    run_id = m.run(db_conn, version_id, 1, m.utc(2031, 9, 1, 10))
    prediction_id = m.prediction(db_conn, run_id, version_id, last)
    snapshot = m.line(db_conn, last, m.book(db_conn), m.utc(2031, 9, 1, 10), -3.0)
    m.pick(db_conn, prediction_id, version_id, last, snapshot, m.utc(2031, 9, 1, 10, 10),
           side="home", line=-3.0)  # fmt: skip

    got = shell.load(db_conn, m.utc(2031, 12, 1), m.SPORT)

    assert (got.season, got.season_type, got.week, got.picks) == (2031, None, None, None)
    assert got.record is not None and (got.record.wins, got.record.losses) == (1, 0)
    assert (got.record_label, got.stale) == ("final", False)


def _postseason_game(conn: Connection, home: int, away: int, kickoff: datetime) -> int:
    return conn.execute(
        text(
            "INSERT INTO games (sport_id, source, source_id, season, week, season_type, game_date,"
            " kickoff_at, neutral_site, conference_game, home_team_id, away_team_id, status)"
            " VALUES (:sport, 'pytest', 'bowl', :season, 1, 'postseason', :d, :k, true, false,"
            " :h, :a, 'scheduled') RETURNING id"
        ),
        {"sport": m.SPORT, "season": m.SEASON, "d": kickoff.date(), "k": kickoff, "h": home,
         "a": away},
    ).scalar_one()  # fmt: skip


def test_a_regular_and_a_postseason_game_at_one_time_name_the_regular_week(db_conn: Connection):
    """D-150: on a tie for the earliest kickoff to come, the regular season's week."""
    kickoff = NOW + timedelta(days=3)
    m.sport(db_conn)
    home, away = m.team(db_conn, "home-tie"), m.team(db_conn, "away-tie")
    _postseason_game(db_conn, home, away, kickoff)
    m.game(db_conn, home, away, kickoff, week=15, status="scheduled")

    got = shell.load(db_conn, NOW, m.SPORT)

    assert (got.season_type, got.week) == ("regular", 15)


# AC-5


def test_teams_runs_its_queries_in_one_concurrent_wave(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    """Every statement waits at a barrier for the other: run one after the other, the first
    breaks the barrier and the request fails. A warm call first keeps the driver's first-connect
    queries out of the count."""
    from api import main

    _get_shell(client, make_token, monkeypatch, SLATE_NOW)
    statements: list[str] = []
    barrier = threading.Barrier(2, timeout=5)
    lock = threading.Lock()

    def counted(conn, cursor, statement, parameters, context, executemany):
        with lock:
            statements.append(statement)
        barrier.wait()

    engine = main.engine()
    event.listen(engine, "before_cursor_execute", counted)
    try:
        _get_shell(client, make_token, monkeypatch, SLATE_NOW)
    finally:
        event.remove(engine, "before_cursor_execute", counted)

    assert len(statements) == 2
    assert len(statements) <= wave.QUERY_BUDGET


def test_a_wave_over_budget_is_refused():
    queries = {str(i): (text("SELECT 1"), {}) for i in range(wave.QUERY_BUDGET + 1)}
    with pytest.raises(wave.OverBudget):
        wave.run_wave(None, queries)  # type: ignore[arg-type]


def test_the_shell_grades_only_the_shown_version(db_conn: Connection):
    """The record and pick reads apply the version at every picks scan, through an index, so
    the views never grade another version's picks first."""
    sql, params = shell.query(datetime.fromisoformat(SLATE_NOW))
    plan = m.explain(db_conn, sql.text, params)

    scans = m.scans(plan, "picks")
    assert scans
    for node in scans:
        assert node["Node Type"] != "Seq Scan", node
        applied = " ".join(node.get(k, "") for k in ("Index Cond", "Recheck Cond", "Filter"))
        assert "model_version_id" in applied, node


# AC-6


def test_fixture_now_needs_app_env_test(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FIXTURE_NOW", SLATE_NOW)
    monkeypatch.delenv("APP_ENV", raising=False)
    assert abs(clock.now() - datetime.now(UTC)) < timedelta(minutes=1)

    monkeypatch.setenv("APP_ENV", "production")
    assert abs(clock.now() - datetime.now(UTC)) < timedelta(minutes=1)

    monkeypatch.setenv("APP_ENV", "test")
    assert clock.now() == datetime(2026, 10, 10, 18, 15, tzinfo=UTC)


def test_the_record_keeps_decimals_out_of_the_response():
    """`win_pct` and `units` come back from Postgres as Decimal; the response carries numbers."""
    row = type("R", (), {})()
    for name, value in {
        "season": 2026, "season_type": "regular", "week": 6, "model_name": "power",
        "model_version": "v1.0", "wins": 1, "losses": 0, "pushes": 0,
        "win_pct": Decimal("100.0"), "units": Decimal("1.0"), "avg_clv": None, "picks": 1,
        "lines_updated_at": datetime(2026, 10, 10, 13, tzinfo=UTC),
        "next_season": None, "next_week": None, "backtest_metrics": None,
    }.items():  # fmt: skip
        setattr(row, name, value)

    got = shell.shell_from(row, datetime(2026, 10, 10, 18, 15, tzinfo=UTC))  # type: ignore[arg-type]

    assert got.record is not None
    assert (got.record.win_pct, got.record.units, got.record.avg_clv) == (100.0, 1.0, None)


# TASK-083: the record is read without grading each pick over every game.

RECORD_NOW = "2026-10-08T22:00:00-04:00"  # Thu 10:00 PM ET, week 6 still ahead


def _shell_plan(conn: Connection, analyze: bool = False) -> dict[str, Any]:
    sql, params = shell.query(datetime.fromisoformat(RECORD_NOW))
    if not analyze:
        return m.explain(conn, str(sql), params)
    conn.execute(text("SET LOCAL enable_seqscan = off"))
    raw = conn.execute(text(f"EXPLAIN (ANALYZE, FORMAT JSON) {sql}"), params).scalar_one()
    return (json.loads(raw) if isinstance(raw, str) else raw)[0]["Plan"]


def test_the_record_matches_model_record_at_the_contest_fixture_time(db_conn: Connection):
    """AC-1: the shell's record is `model_record`'s newest to-date row for the shown version and
    season, read directly: wins, losses, pushes, win %, units and average CLV."""
    expected = db_conn.execute(
        text(
            "SELECT wins, losses, pushes, win_pct, units, avg_clv FROM model_record"
            f" WHERE model_version_id = ({SEEDED_V1}) AND season = 2026 AND breakdown = 'to_date'"
            " ORDER BY season_type = 'postseason' DESC, week DESC LIMIT 1"
        )
    ).one()
    assert (expected.wins, expected.losses, expected.pushes) == (32, 24, 1)

    got = shell.load(db_conn, datetime.fromisoformat(RECORD_NOW), "cfb").record

    assert got is not None
    assert (got.wins, got.losses, got.pushes) == (expected.wins, expected.losses, expected.pushes)
    assert got.win_pct == pytest.approx(float(expected.win_pct))
    assert got.units == pytest.approx(float(expected.units))
    assert got.avg_clv == pytest.approx(float(expected.avg_clv))


def test_the_record_reads_each_picks_own_game_market(db_conn: Connection):
    """AC-2: `game_market` is read through a lateral per pick, so each of its `games` scans has an
    index condition on the pick's `game_id`. Nested loops are priced out (as D-185's test), so the
    plan holds on any table statistics: an unfiltered read would show as a merge or hash join over
    every game. (A lateral is a nested loop whatever the setting, so it still plans as one.)"""
    db_conn.execute(text("SET LOCAL enable_nestloop = off"))
    plan = _shell_plan(db_conn)

    # game_market's laterals read line_snapshots by the alias of its own `games` scan.
    aliases = {
        match.group(1)
        for scan in m.scans(plan, "line_snapshots")
        for match in [re.search(r"game_id = (\w+)\.id", _cond(scan))]
        if match
    }
    assert aliases, "the shell plan reads no game_market"
    for alias in aliases:
        games = [s for s in m.scans(plan, "games") if s["Alias"] == alias]
        assert games, alias
        for node in games:
            assert node["Node Type"] != "Seq Scan", node
            assert re.search(r"\bid = \w+\.game_id\b", _cond(node)), node


def test_the_record_grades_only_the_newest_week(db_conn: Connection):
    """AC-4: the shell's `record` reads the version's newest week alone: `model_record`'s read
    returns the one to-date row, not one per week (6 at the fixture). Row counts, never timings."""
    plan = _shell_plan(db_conn, analyze=True)

    reads = [
        node
        for node in _nodes(plan)
        if node.get("Alias") == "r" and node["Node Type"] == "Subquery Scan"
    ]
    assert len(reads) == 1, reads
    assert reads[0]["Actual Rows"] == 1, reads[0]


def _nodes(plan: dict[str, Any]) -> list[dict[str, Any]]:
    found = [plan]
    for child in plan.get("Plans", []):
        found += _nodes(child)
    return found


def _cond(node: dict[str, Any]) -> str:
    """A scan's index condition, or its bitmap's: the bitmap index scan below holds it."""
    own = node.get("Index Cond") or node.get("Recheck Cond") or ""
    below = " ".join(_cond(child) for child in node.get("Plans", []))
    return f"{own} {below}".strip()


# TASK-085 AC-5: the "uncalibrated" label's one source, the shown version's newest backtest.

SEEDED_V1_SUMMARY = (
    f"SELECT metrics FROM model_runs WHERE model_version_id = ({SEEDED_V1})"
    " AND run_type = 'backtest' AND status = 'succeeded' ORDER BY finished_at DESC, id DESC LIMIT 1"
)
FIXTURE_BIN = {"low": 0.625, "high": 0.65, "count": 520, "predicted": 0.625, "hit_rate": 0.589}


def _summary(conn: Connection, status: str) -> dict[str, Any]:
    """The fixture's v1.0 summary with its calibration gate set to `status`."""
    metrics = dict(conn.execute(text(SEEDED_V1_SUMMARY)).scalar_one())
    metrics["gates"] = [
        {**g, "status": status} if g["key"] == "calibration" else g for g in metrics["gates"]
    ]
    return metrics


def _backtest(
    conn: Connection,
    version_id: int,
    metrics: Any,
    finished_at: datetime,
    status: str = "succeeded",
) -> int:
    return conn.execute(
        text(
            "INSERT INTO model_runs (model_version_id, run_type, status, started_at, finished_at,"
            " metrics) VALUES (:v, 'backtest', :status, :at, :at, CAST(:metrics AS jsonb))"
            " RETURNING id"
        ),
        {"v": version_id, "status": status, "at": finished_at, "metrics": json.dumps(metrics)},
    ).scalar_one()


def _shown(conn: Connection) -> int:
    _coming_game(conn)
    version_id = _version(conn, "live", "production", m.utc(2030, 6, 1))
    return version_id


def test_the_fixture_shell_is_uncalibrated_and_quotes_the_62_5_bin(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    """v1.0's published summary fails calibration (D-189); the banner's bin is 62.5% → 58.9%."""
    body = _get_shell(client, make_token, monkeypatch, SLATE_NOW)

    assert body["calibrated"] is False
    assert body["calibration_bin"] == FIXTURE_BIN


@pytest.mark.parametrize(
    ("status", "calibrated"), [("pass", True), ("fail", False), ("n/a", False)]
)
def test_only_a_passing_calibration_gate_is_calibrated(
    db_conn: Connection, status: str, calibrated: bool
):
    version_id = _shown(db_conn)
    _backtest(db_conn, version_id, _summary(db_conn, status), NOW - timedelta(days=30))

    got = shell.load(db_conn, NOW, m.SPORT)

    assert got.calibrated is calibrated
    # The bins fail whatever the gate says here, so the bin is quoted only while uncalibrated.
    assert got.calibration_bin == (None if calibrated else shell.ShellBinOut(**FIXTURE_BIN))


def test_no_published_summary_is_uncalibrated(db_conn: Connection):
    """Production today: v1's runs carry no backtest summary until the owner publishes one."""
    _shown(db_conn)

    got = shell.load(db_conn, NOW, m.SPORT)

    assert (got.calibrated, got.calibration_bin) == (False, None)


def test_the_newest_succeeded_backtest_by_the_clock_decides(db_conn: Connection):
    version_id = _shown(db_conn)
    _backtest(db_conn, version_id, _summary(db_conn, "fail"), NOW - timedelta(days=30))
    _backtest(db_conn, version_id, _summary(db_conn, "pass"), NOW - timedelta(days=2))
    # Neither a failed run nor one finished after the API's clock is the version's backtest.
    _backtest(db_conn, version_id, _summary(db_conn, "fail"), NOW - timedelta(days=1), "failed")
    _backtest(db_conn, version_id, _summary(db_conn, "fail"), NOW + timedelta(hours=1))

    assert shell.load(db_conn, NOW, m.SPORT).calibrated is True


def test_another_versions_backtest_doesnt_count(db_conn: Connection):
    _shown(db_conn)
    other = _version(db_conn, "other", "dev", m.utc(2030, 7, 1))
    _backtest(db_conn, other, _summary(db_conn, "pass"), NOW - timedelta(days=2))

    assert shell.load(db_conn, NOW, m.SPORT).calibrated is False


def test_a_summary_that_doesnt_parse_is_uncalibrated(db_conn: Connection):
    version_id = _shown(db_conn)
    _backtest(db_conn, version_id, {"gates": [{"key": "calibration", "status": "pass"}]},
              NOW - timedelta(days=2))  # fmt: skip

    got = shell.load(db_conn, NOW, m.SPORT)

    assert (got.calibrated, got.calibration_bin) == (False, None)


@pytest.mark.parametrize(
    "path", ["/api/py/slate", "/api/py/picks", "/api/py/contest", "/api/py/teams"]
)
def test_every_screen_carries_the_calibration_flag(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, path: str
):
    """One source for every screen (F-37 AC-2): the shell block each response carries."""
    monkeypatch.setenv("FIXTURE_NOW", SLATE_NOW)
    response = client.get(path, headers={"Authorization": f"Bearer {make_token()}"})
    assert response.status_code == 200, response.text

    got = response.json()["shell"]

    assert (got["calibrated"], got["calibration_bin"]) == (False, FIXTURE_BIN)
