"""Picks' endpoint (TASK-085): the week's picks with how each has moved, the season's earlier weeks
and record, and the week's best lines (also on `/slate`), plus the shell block.

The route tests read the fixture CI loads before pytest (`pnpm db:seed`, D-089) at a fixture time
(FIXTURE_NOW, honored with APP_ENV=test). Expected values come from `/slate`'s response, the views
and `engine.core` called on the fixture's rows, so the endpoint can't agree with itself only. The
`load` tests build rows under model_rows' throwaway sport inside db_conn's rolled-back
transaction."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

import model_rows as m  # pyright: ignore[reportMissingImports]  (on sys.path via conftest)
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, event, text

from api import best_lines, picks, slate, wave
from engine.core import ModelSpec, NormalMargin, blended_margin, displayed_prob, pick

MakeToken = Callable[..., str]

SLATE_NOW = "2026-10-10T14:15:00-04:00"  # Sat 2:15 PM ET: Picks' fixture time
BEST_NOW = "2026-10-08T22:00:00-04:00"  # Thu 10:00 PM ET: Best lines' fixture time
OWNER = "4242"  # the fixture user, who owns "Splash work league"

SEEDED_V1 = (
    "SELECT id FROM model_versions WHERE sport_id = 'cfb' AND market = 'spread'"
    " AND name = 'power' AND version = 'v1.0' AND deleted_at IS NULL"
)


def _get(
    client: TestClient,
    make_token: MakeToken,
    monkeypatch: pytest.MonkeyPatch,
    path: str = "/api/py/picks",
    at: str = SLATE_NOW,
    query: str = "",
) -> dict[str, Any]:
    monkeypatch.setenv("FIXTURE_NOW", at)
    response = client.get(f"{path}{query}", headers={"Authorization": f"Bearer {make_token()}"})
    assert response.status_code == 200, response.text
    return response.json()


def _matchup(row: dict[str, Any]) -> tuple[str, str]:
    teams = row.get("game", row)
    return teams["away"]["abbreviation"], teams["home"]["abbreviation"]


def _pick(body: dict[str, Any], away: str, home: str) -> dict[str, Any]:
    (found,) = [p for p in body["current"]["picks"] if _matchup(p) == (away, home)]
    return found


def _slate_game(body: dict[str, Any], away: str, home: str) -> dict[str, Any]:
    (found,) = [g for g in body["games"] if _matchup(g) == (away, home)]
    return found


def _for_side(home_edge: float, side: str) -> float:
    return home_edge if side == "home" else -home_edge


# AC-1


def test_the_week_6_picks_at_the_slate_time(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch)

    assert (body["season"], body["season_type"], body["week"], body["offseason"]) == (
        2026, "regular", 6, False
    )  # fmt: skip
    assert body["shell"]["week"] == 6 and body["shell"]["picks"] == 9
    got = body["current"]["picks"]
    assert len(got) == 9
    # Tier A, B, C, then the edge now, largest first.
    order = [({"A": 0, "B": 1, "C": 2}[p["tier"]], -p["edge_now"]) for p in got]
    assert order == sorted(order)
    assert [p["tier"] for p in got] == ["A", "B", "B", "B", "C", "C", "C", "C", "C"]
    assert _matchup(got[0]) == ("TEX", "OU")
    # The B tier is the design's order on the edge now: Ole Miss 4.9, Ohio State 3.7, ISU 3.6.
    assert [_matchup(p) for p in got[1:4]] == [("MISS", "LSU"), ("PUR", "OSU"), ("ISU", "CIN")]


def test_ole_miss_is_picked_at_2_5_and_reads_clv_minus_1_so_far(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """D-132/D-140's sign: picked at +2.5, now +3.5, the line moved away from the pick."""
    body = _get(client, make_token, monkeypatch)
    miss = _pick(body, "MISS", "LSU")
    stored = db_conn.execute(
        text(
            "SELECT o.edge_pts, o.model_prob FROM pick_outcomes o JOIN games g ON g.id = o.game_id"
            f" WHERE o.model_version_id = ({SEEDED_V1}) AND o.is_current"
            " AND g.source_id = '2026-w6-miss-lsu'"
        )
    ).one()

    assert (miss["side"], miss["tier"], miss["line"]) == ("away", "B", -2.5)
    assert miss["picked_at"] == "2026-10-04T10:10:00Z"  # Sun 6:10 AM ET
    assert miss["current_spread_home"] == -3.5
    assert (miss["clv"], miss["clv_so_far"]) == (None, -1.0)  # "so far": no close before kickoff
    assert miss["edge_at_pick"] == pytest.approx(-float(stored.edge_pts)) == pytest.approx(3.9)
    assert miss["cover_at_pick"] == pytest.approx(float(stored.model_prob))
    assert miss["game"]["status"] == "scheduled"
    assert (miss["result"], miss["units"]) == ("pending", None)


def test_each_pick_names_its_teams_conferences(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """TASK-086 AC-3: the Picks filter's conference is the team's that season (`team_seasons`),
    for this week's picks and an earlier week's alike."""
    body = _get(client, make_token, monkeypatch)
    miss = _pick(body, "MISS", "LSU")
    teams = (miss["game"]["away"], miss["game"]["home"])
    assert [t["conference"] for t in teams] == ["SEC", "SEC"]
    byu = _pick(body, "COLO", "BYU")
    assert byu["game"]["home"]["conference"] == "Big 12"
    stored = {
        r.id: r.conference
        for r in db_conn.execute(
            text("SELECT t.id, ts.conference FROM teams t JOIN team_seasons ts ON ts.team_id = t.id"
                 " AND ts.season = 2026")
        )
    }
    week_5 = next(w for w in body["past_weeks"] if w["week"] == 5)
    for p in week_5["picks"]:
        assert p["game"]["home"]["conference"] == stored[p["game"]["home"]["id"]]
        assert p["game"]["away"]["conference"] == stored[p["game"]["away"]["id"]]
    assert {p["game"]["home"]["conference"] for p in week_5["picks"]} - {None}


def test_each_picks_edge_and_cover_at_the_pick_are_the_stored_picks(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """The pick's own numbers (`pick_outcomes`), its edge turned to the side picked."""
    body = _get(client, make_token, monkeypatch)
    stored = {
        r.game_id: r
        for r in db_conn.execute(
            text(
                "SELECT o.game_id, o.side, o.edge_pts, o.model_prob, o.line FROM pick_outcomes o"
                " JOIN games g ON g.id = o.game_id"
                f" WHERE o.model_version_id = ({SEEDED_V1}) AND o.is_current"
                " AND o.line_source = 'market' AND g.season = 2026 AND g.week = 6"
            )
        )
    }

    assert len(stored) == len(body["current"]["picks"]) == 9
    for p in body["current"]["picks"]:
        row = stored[p["game"]["id"]]
        assert (p["side"], p["line"]) == (row.side, float(row.line))
        assert p["edge_at_pick"] == pytest.approx(_for_side(float(row.edge_pts), row.side))
        assert p["edge_at_pick"] > 0
        assert p["cover_at_pick"] == pytest.approx(float(row.model_prob))


def test_each_picks_edge_and_cover_now_are_the_slates(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    """The same game reads the same numbers on This Week and Picks, turned to the side picked."""
    body = _get(client, make_token, monkeypatch)
    week = _get(client, make_token, monkeypatch, "/api/py/slate")

    for p in body["current"]["picks"]:
        game = _slate_game(week, *_matchup(p))
        model, market = game["model"], game["market"]
        assert p["current_spread_home"] == market["current_spread_home"]
        assert p["edge_now"] == pytest.approx(_for_side(model["edge"], p["side"]))
        same = model["side"] == p["side"]
        assert p["cover_now"] == pytest.approx(
            model["cover_prob"] if same else 1 - model["cover_prob"]
        )
        assert (p["clv"], p["clv_so_far"]) == (game["pick"]["clv"], game["pick"]["clv_so_far"])
    miss = _pick(body, "MISS", "LSU")
    assert miss["edge_now"] == pytest.approx(4.9)


def test_each_pick_carries_its_status(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch)

    tulane = _pick(body, "TULN", "MEM")
    assert tulane["game"]["status"] == "final"
    assert (tulane["game"]["away_points"], tulane["game"]["home_points"]) == (27, 24)
    assert (tulane["result"], tulane["units"]) == ("won", 1.0)
    assert tulane["clv"] == pytest.approx(0.5)  # final: against the close

    ohio_state = _pick(body, "PUR", "OSU")
    assert ohio_state["game"]["status"] == "in_progress"
    assert (ohio_state["game"]["period"], ohio_state["game"]["clock"]) == (3, "09:12")
    assert (ohio_state["game"]["away_points"], ohio_state["game"]["home_points"]) == (3, 24)
    assert (ohio_state["result"], ohio_state["units"]) == ("pending", None)

    texas = _pick(body, "TEX", "OU")
    assert (texas["game"]["status"], texas["result"]) == ("scheduled", "pending")


# AC-2


def test_the_season_record_is_the_shells(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch)
    shell_record, got = body["shell"]["record"], body["season_record"]
    roi = db_conn.execute(
        text(
            "SELECT roi_pct FROM model_record"
            f" WHERE model_version_id = ({SEEDED_V1}) AND season = 2026"
            " AND breakdown = 'to_date' AND season_type = 'regular' AND week = 6"
        )
    ).scalar_one()

    assert (got["wins"], got["losses"], got["pushes"]) == (32, 24, 1)  # Tulane @ Memphis won
    for key in ("wins", "losses", "pushes", "win_pct", "units", "avg_clv"):
        assert got[key] == pytest.approx(shell_record[key]), key
    assert got["roi_pct"] == pytest.approx(float(roi))


def test_this_weeks_record_is_the_slates(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch)
    week = _get(client, make_token, monkeypatch, "/api/py/slate")
    picked = [g for g in week["games"] if g["pick"] is not None]
    pending = [g for g in picked if g["pick"]["result"] == "pending"]

    got = body["current"]["record"]

    assert (got["wins"], got["losses"], got["pushes"]) == tuple(
        sum(g["pick"]["result"] == r for g in picked) for r in ("won", "lost", "push")
    )
    assert got["live"] == sum(g["status"] == "in_progress" for g in pending) == 2
    assert got["to_play"] == sum(g["status"] == "scheduled" for g in pending) == 6
    assert got["units"] == pytest.approx(sum(g["pick"]["units"] or 0 for g in picked)) == 1.0
    assert (got["wins"], got["losses"], got["pushes"]) == (1, 0, 0)


# AC-3


def test_the_past_weeks_add_up_to_the_season_before_week_6(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch)
    weeks = body["past_weeks"]

    assert [w["week"] for w in weeks] == [5, 4, 3, 2, 1]  # newest first
    total = {k: sum(w["record"][k] for w in weeks) for k in ("wins", "losses", "pushes")}
    assert total == {"wins": 31, "losses": 24, "pushes": 1}
    assert sum(w["record"]["units"] for w in weeks) == pytest.approx(4.6)
    for w in weeks:
        rows = w["picks"]
        assert (w["record"]["wins"], w["record"]["losses"], w["record"]["pushes"]) == tuple(
            sum(p["result"] == r for p in rows) for r in ("won", "lost", "push")
        )
        assert w["record"]["units"] == pytest.approx(sum(p["units"] for p in rows))
        assert (w["record"]["live"], w["record"]["to_play"]) == (0, 0)


def test_a_past_pick_has_its_line_close_clv_score_and_result(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch)
    week_5 = next(w for w in body["past_weeks"] if w["week"] == 5)
    stored = {
        r.game_id: r
        for r in db_conn.execute(
            text(
                "SELECT o.game_id, o.side, o.line, o.closing_spread_home, o.clv, o.result,"
                " o.units, g.home_points, g.away_points FROM pick_outcomes o"
                " JOIN games g ON g.id = o.game_id"
                f" WHERE o.model_version_id = ({SEEDED_V1}) AND o.is_current"
                " AND o.line_source = 'market' AND g.season = 2026 AND g.week = 5"
            )
        )
    }

    assert len(week_5["picks"]) == len(stored) == 15
    for p in week_5["picks"]:
        row = stored[p["game"]["id"]]
        assert (p["side"], p["line"], p["result"]) == (row.side, float(row.line), row.result)
        assert p["closing_spread_home"] == float(row.closing_spread_home)
        assert p["clv"] == pytest.approx(float(row.clv))
        assert p["units"] == pytest.approx(float(row.units))
        assert (p["game"]["home_points"], p["game"]["away_points"]) == (
            row.home_points, row.away_points
        )  # fmt: skip
        assert (p["edge_now"], p["cover_now"]) == (None, None)
    georgia = next(p for p in week_5["picks"] if _matchup(p) == ("UGA", "AUB"))
    assert (georgia["line"], georgia["closing_spread_home"], georgia["clv"]) == (3.5, 5.0, 1.5)


def test_week_1_has_no_earlier_weeks(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch, query="?season=2026&season_type=regular&week=1")

    assert body["week"] == 1 and len(body["current"]["picks"]) == 6
    assert body["past_weeks"] == []


def test_a_week_with_no_picks_still_lists_the_earlier_weeks(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    body = _get(client, make_token, monkeypatch, query="?season=2026&season_type=regular&week=7")

    assert body["current"]["picks"] == []
    assert body["current"]["record"]["wins"] == 0
    assert [w["week"] for w in body["past_weeks"]] == [6, 5, 4, 3, 2, 1]


def test_a_partial_week_is_refused(client: TestClient, make_token: MakeToken):
    response = client.get(
        "/api/py/picks?season=2026", headers={"Authorization": f"Bearer {make_token()}"}
    )
    assert response.status_code == 422


# AC-4


def _quote_from_engine(conn: Connection, source_id: str, spread_home: float) -> Any:
    """`engine.core.pick` on the fixture's own prediction and v1.0's spec at `spread_home`."""
    row = conn.execute(
        text(
            "SELECT p.pred_margin, p.margin_sd, v.spec FROM predictions p"
            " JOIN games g ON g.id = p.game_id JOIN model_versions v ON v.id = p.model_version_id"
            f" WHERE p.model_version_id = ({SEEDED_V1}) AND g.source_id = :s"
            " ORDER BY p.created_at DESC LIMIT 1"
        ),
        {"s": source_id},
    ).one()
    rules = ModelSpec.model_validate(row.spec).picks
    dist = NormalMargin(float(row.margin_sd))
    pred = float(row.pred_margin)
    edge = blended_margin(pred, spread_home, 1.0) + spread_home
    side = "home" if edge >= 0 else "away"
    return side, abs(edge), displayed_prob(pred, spread_home, side, rules, dist), pick(
        pred, spread_home, rules, dist
    )


def test_best_lines_at_the_contest_time(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, at=BEST_NOW)
    best = body["best_lines"]
    rows = best["rows"]

    assert best["contest"]["name"] == "Splash work league"
    assert best["min_edge_pts"] == 2.5
    covers = [r[r["best"]]["cover_prob"] for r in rows]
    assert covers == sorted(covers, reverse=True)
    assert [r["rank"] for r in rows] == list(range(1, len(rows) + 1))

    # Texas vs Oklahoma: #1 at OU +7 from the contest. The market's line at Thu 10 PM is the
    # Thursday 9:02 PM pull, −6 (OU +6; the design's +6.5 is Saturday's).
    first = rows[0]
    assert _matchup(first) == ("TEX", "OU")
    assert first["best"] == "contest"
    assert (first["contest"]["spread_home"], first["contest"]["side"]) == (7.0, "home")
    assert first["contest"]["tier"] == "A"
    assert first["market"]["spread_home"] == 6.0
    side, edge, prob, picked = _quote_from_engine(db_conn, "2026-w6-tex-ou", 7.0)
    assert (first["contest"]["side"], picked.tier) == (side, "A")
    assert first["contest"]["edge"] == pytest.approx(edge)
    assert first["contest"]["cover_prob"] == pytest.approx(prob)
    assert first["market"]["cover_prob"] < first["contest"]["cover_prob"]

    # Ole Miss @ LSU carries both lines: the market's +3.5 and the contest's LSU −3.
    miss = next(r for r in rows if _matchup(r) == ("MISS", "LSU"))
    assert (miss["market"]["spread_home"], miss["contest"]["spread_home"]) == (-3.5, -3.0)
    assert miss["best"] == "market"


def test_a_tier_only_where_the_line_clears_the_rules(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    best = _get(client, make_token, monkeypatch, at=BEST_NOW)["best_lines"]
    quotes = [q for r in best["rows"] for q in (r["market"], r["contest"]) if q is not None]

    assert any(q["tier"] for q in quotes) and any(not q["qualifies"] for q in quotes)
    for q in quotes:
        if q["tier"] is not None:
            assert q["qualifies"]
        if q["edge"] < best["min_edge_pts"]:
            assert (q["tier"], q["qualifies"]) == (None, False)
    # Notre Dame: the market's +17 clears C; the contest's +17.5 doesn't.
    nd = next(r for r in best["rows"] if _matchup(r) == ("ND", "STAN"))
    assert (nd["best"], nd["market"]["tier"], nd["contest"]["tier"]) == ("market", "C", None)


def test_games_without_a_line_and_nfl_games_are_absent(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    rows = _get(client, make_token, monkeypatch, at=BEST_NOW)["best_lines"]["rows"]
    ids = {r["game_id"] for r in rows}
    nfl = set(db_conn.execute(text("SELECT id FROM games WHERE sport_id = 'nfl'")).scalars())
    furman = db_conn.execute(
        text(
            "SELECT g.id FROM games g JOIN teams t ON t.id = g.away_team_id"
            " WHERE g.season = 2026 AND g.week = 6 AND t.abbreviation = 'FUR'"
        )
    ).scalar_one()

    assert nfl and not ids & nfl
    assert furman not in ids
    assert ("FUR", "CLEM") not in {_matchup(r) for r in rows}
    # Tulane @ Memphis kicked off Thursday 7:30 PM: no longer upcoming.
    assert ("TULN", "MEM") not in {_matchup(r) for r in rows}


def test_the_slate_carries_the_same_best_lines(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    on_picks = _get(client, make_token, monkeypatch, at=BEST_NOW)["best_lines"]
    on_slate = _get(client, make_token, monkeypatch, "/api/py/slate", at=BEST_NOW)

    assert on_slate["best_lines"] == on_picks
    assert on_slate["best_lines"]["min_edge_pts"] == on_slate["rules"]["min_edge_pts"]
    # Each market quote is the slate's model for the game against the current line.
    for row in on_picks["rows"]:
        game = _slate_game(on_slate, *_matchup(row))
        if row["market"] is not None and game["model"]["edge"] is not None:
            assert row["market"]["side"] == game["model"]["side"]
            assert row["market"]["cover_prob"] == pytest.approx(game["model"]["cover_prob"])


# Best lines on constructed rows (model_rows' sport): the contest, the clock and the tie.

NOW = m.utc(m.SEASON, 9, 1, 12)


def _version(conn: Connection) -> int:
    spec = conn.execute(text(f"SELECT spec FROM model_versions WHERE id = ({SEEDED_V1})"))
    return conn.execute(
        text(
            "INSERT INTO model_versions (sport_id, market, name, version, spec,"
            " spec_schema_version, created_by, status, created_at)"
            " VALUES (:sport, 'spread', 'best', 'v1', CAST(:spec AS jsonb), 1, 'user',"
            " 'production', :at) RETURNING id"
        ),
        {"sport": m.SPORT, "spec": json.dumps(spec.scalar_one()), "at": NOW},
    ).scalar_one()


def _caller(conn: Connection) -> tuple[int, str]:
    user_id = m.user(conn)
    github = conn.execute(text("SELECT github_id FROM users WHERE id = :u"), {"u": user_id})
    return user_id, str(github.scalar_one())


def _game(
    conn: Connection, version: int, run: int, name: str, market: float | None,
    kickoff: datetime | None = None, division: str = "fbs",
) -> int:  # fmt: skip
    """A week-2 game with a v1-spec prediction (home by 4.5, σ 13.8) and a market line."""
    home, away = m.team(conn, f"{name}-home"), m.team(conn, f"{name}-away", division)
    game = m.game(conn, home, away, kickoff or NOW + timedelta(days=4), week=2, status="scheduled")
    m.prediction(conn, run, version, game)
    if market is not None:
        m.line(conn, game, m.book(conn), NOW - timedelta(hours=2), market)
    return game


def _week(conn: Connection) -> tuple[int, int]:
    m.sport(conn)
    version = _version(conn)
    run = m.run(conn, version, 2, NOW - timedelta(days=1), run_type="scheduled", home_field=None)
    return version, run


def _rows(got: picks.PicksOut) -> dict[int, Any]:
    return {r.game_id: r for r in got.best_lines.rows}


def test_your_first_live_contests_lines_count(db_conn: Connection):
    version, run = _week(db_conn)
    game = _game(db_conn, version, run, "first", -1.0)
    user_id, github = _caller(db_conn)
    deleted = m.contest(db_conn, user_id, "deleted first")
    db_conn.execute(text("UPDATE contests SET deleted_at = :at WHERE id = :c"),
                    {"c": deleted, "at": NOW})  # fmt: skip
    first = m.contest(db_conn, user_id, "first live")
    later = m.contest(db_conn, user_id, "later")
    other_user = m.contest(db_conn, m.user(db_conn), "someone else's")
    for contest_id, line in ((deleted, -0.5), (first, 1.0), (later, -0.5), (other_user, -0.5)):
        m.contest_line(db_conn, contest_id, game, line, NOW - timedelta(hours=1))

    got = picks.load(db_conn, NOW, m.SPORT, subject=github)

    contest = got.best_lines.contest
    assert contest is not None and (contest.id, contest.name) == (first, "first live")
    row = _rows(got)[game]
    assert row.contest is not None and row.contest.spread_home == 1.0
    # No caller (or a caller with no contest): market lines only.
    assert slate.load(db_conn, NOW, m.SPORT).best_lines.contest is None
    assert slate.load(db_conn, NOW, m.SPORT).best_lines.rows[0].contest is None


def test_a_contest_line_after_the_clock_or_the_cutoff_doesnt_count(db_conn: Connection):
    version, run = _week(db_conn)
    kickoff = NOW + timedelta(days=4)
    game = _game(db_conn, version, run, "late", -1.0, kickoff)
    user_id, github = _caller(db_conn)
    contest_id = m.contest(db_conn, user_id)
    m.contest_line(db_conn, contest_id, game, 1.0, NOW - timedelta(hours=1))
    m.contest_line(db_conn, contest_id, game, 2.0, NOW + timedelta(hours=1))  # after the clock

    row = _rows(picks.load(db_conn, NOW, m.SPORT, subject=github))[game]
    assert row.contest is not None and row.contest.spread_home == 1.0

    # At a clock past both, the newest line before the cutoff counts, but the game has kicked
    # off, so it's no longer a best line at all.
    m.contest_line(db_conn, contest_id, game, 3.0, kickoff + timedelta(minutes=5))
    before = picks.load(db_conn, kickoff - timedelta(minutes=1), m.SPORT, subject=github)
    best = _rows(before)[game].contest
    assert best is not None and best.spread_home == 2.0
    assert game not in _rows(picks.load(db_conn, kickoff, m.SPORT, subject=github))


def test_a_tie_goes_to_the_contest_line(db_conn: Connection):
    version, run = _week(db_conn)
    game = _game(db_conn, version, run, "tie", -1.0)
    user_id, github = _caller(db_conn)
    m.contest_line(db_conn, m.contest(db_conn, user_id), game, -1.0, NOW - timedelta(hours=1))

    row = _rows(picks.load(db_conn, NOW, m.SPORT, subject=github))[game]

    assert row.market is not None and row.contest is not None
    assert row.market.cover_prob == row.contest.cover_prob
    assert row.best == "contest"


def test_the_better_line_wins_and_ranks_the_game(db_conn: Connection):
    """Home by 4.5: home −1 covers likelier than home −3; the market's −3 game ranks below the
    game whose contest line is −1."""
    version, run = _week(db_conn)
    worse = _game(db_conn, version, run, "worse", -3.0)
    better = _game(db_conn, version, run, "better", -3.0)
    user_id, github = _caller(db_conn)
    m.contest_line(db_conn, m.contest(db_conn, user_id), better, -1.0, NOW - timedelta(hours=1))

    got = picks.load(db_conn, NOW, m.SPORT, subject=github).best_lines.rows

    assert [r.game_id for r in got] == [better, worse]
    assert (got[0].best, got[1].best) == ("contest", "market")
    rules = ModelSpec.model_validate(
        db_conn.execute(text(f"SELECT spec FROM model_versions WHERE id = {version}")).scalar_one()
    ).picks
    assert got[0].contest is not None and got[0].contest.cover_prob == pytest.approx(
        displayed_prob(4.5, -1.0, "home", rules, NormalMargin(13.8))
    )


def test_a_game_with_an_fcs_team_gets_no_tier(db_conn: Connection):
    """D-047: the model never picks it, so no line of it clears the rules."""
    version, run = _week(db_conn)
    fbs = _game(db_conn, version, run, "fbs", 3.0)  # home by 4.5 against +3: edge 7.5
    fcs = _game(db_conn, version, run, "fcs", 3.0, division="fcs")

    got = _rows(picks.load(db_conn, NOW, m.SPORT))

    assert got[fbs].market is not None and got[fbs].market.tier is not None
    assert got[fcs].market is not None
    assert (got[fcs].market.tier, got[fcs].market.qualifies) == (None, False)
    assert got[fcs].market.edge == pytest.approx(got[fbs].market.edge)


def test_the_ranking_puts_a_game_with_no_model_last():
    def quote(prob: float | None, edge: float | None) -> best_lines.Quote:
        return best_lines.Quote(-3.0, None if prob is None else "home", edge, prob, None, False)

    lines = [
        best_lines.Line(1, "market", quote(None, None), None),
        best_lines.Line(2, "market", quote(0.55, 2.0), None),
        best_lines.Line(3, "contest", None, quote(0.58, 3.0)),
        best_lines.Line(4, "market", quote(0.55, 2.5), None),
    ]

    assert [x.key for x in best_lines.ranked(lines)] == [3, 4, 2, 1]


def test_the_records_are_read_through_the_asked_week_alone(db_conn: Connection):
    """Asked for week 2, a later week's picks aren't listed or graded week by week: the record read
    returns week 1 and 2's rows, and the season to date (the shell's rule, through week 3)."""
    version, run = _week(db_conn)
    book = m.book(db_conn)
    for week in (1, 2, 3):
        home, away = m.team(db_conn, f"rec-home-{week}"), m.team(db_conn, f"rec-away-{week}")
        kickoff = NOW - timedelta(days=21 - 7 * week)
        game = m.game(db_conn, home, away, kickoff, week=week)
        snapshot = m.line(db_conn, game, book, kickoff - timedelta(days=2), -3.0)
        prediction = m.prediction(db_conn, run, version, game)
        m.pick(db_conn, prediction, version, game, snapshot, kickoff - timedelta(days=1),
               side="home", line=-3.0)  # fmt: skip
    asked = (m.SEASON, "regular", 2)
    sql, params = picks.queries(NOW, m.SPORT, asked)["record"]

    rows = db_conn.execute(sql, dict(params)).all()

    graded = [r for r in rows if r.breakdown != "listed"]  # the weeks list rides along
    assert sorted((r.breakdown, r.week) for r in graded) == [
        ("to_date", 3), ("week", 1), ("week", 2)
    ]  # fmt: skip
    got = picks.load(db_conn, NOW, m.SPORT, asked)
    assert [w.week for w in got.past_weeks] == [1]
    assert got.season_record is not None and got.season_record.wins == 3


# AC-6


def test_picks_runs_its_queries_in_one_concurrent_wave(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch
):
    """Every statement waits at a barrier for the others: run one after the other, the first
    breaks the barrier and the request fails. A warm call first keeps the driver's first-connect
    queries out of the count."""
    from api import main

    _get(client, make_token, monkeypatch)
    statements: list[str] = []
    barrier = threading.Barrier(len(picks.QUERIES), timeout=5)
    lock = threading.Lock()

    def counted(conn, cursor, statement, parameters, context, executemany):
        with lock:
            statements.append(statement)
        barrier.wait()

    engine = main.engine()
    event.listen(engine, "before_cursor_execute", counted)
    try:
        _get(client, make_token, monkeypatch)
    finally:
        event.remove(engine, "before_cursor_execute", counted)

    assert len(statements) == len(picks.QUERIES) == 6 <= wave.QUERY_BUDGET


def test_picks_rejects_a_missing_or_bad_token(client: TestClient, make_token: MakeToken):
    assert client.get("/api/py/picks").status_code == 401
    bad = make_token(secret="not-the-api-secret-" + "x" * 40)
    response = client.get("/api/py/picks", headers={"Authorization": f"Bearer {bad}"})
    assert response.status_code == 401


def test_the_picks_route_is_in_the_schema():
    from api import main

    assert "/api/py/picks" in main.app.openapi()["paths"]


def _plan(conn: Connection, name: str) -> dict[str, Any]:
    sql, params = picks.queries(datetime.fromisoformat(SLATE_NOW), subject=OWNER)[name]
    return m.explain(conn, str(sql), params)


@pytest.mark.parametrize("name", ["picks", "record"])
def test_the_picks_and_records_are_read_for_the_shown_version_alone(
    db_conn: Connection, name: str
):
    """The views' version filter applies at every picks scan, through an index, so no other
    version's picks are graded first (.claude/rules/database.md › Views & queries). The record
    is read for the version, as the shell's is (TASK-083): model_record's window isn't partitioned
    by season."""
    scans = m.scans(_plan(db_conn, name), "picks")
    assert scans
    for node in scans:
        assert node["Node Type"] != "Seq Scan", node
        applied = " ".join(node.get(k, "") for k in ("Index Cond", "Recheck Cond", "Filter"))
        assert "model_version_id" in applied, node


def test_the_picks_are_read_for_the_seasons_games_through_the_week(db_conn: Connection):
    """The picks read reaches the picks index by game: the season's games through the week."""
    scans = m.scans(_plan(db_conn, "picks"), "picks")
    assert scans
    for node in scans:
        cond = node.get("Index Cond") or node.get("Recheck Cond") or ""
        assert "model_version_id" in cond and "game_id" in cond, node


# TASK-093: the weeks Picks can step through


@pytest.mark.parametrize("query", ["", "?season=2026&season_type=regular&week=2"])
def test_the_weeks_are_the_seasons_whichever_week_is_asked(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, query: str
):
    body = _get(client, make_token, monkeypatch, query=query)

    assert body["weeks"] == [
        {"season": 2026, "season_type": "regular", "week": n} for n in range(1, 7)
    ]


def test_the_weeks_leave_out_week_0_and_other_seasons(db_conn: Connection):
    """A literal list: the asked season's weeks alone, regular before postseason, one entry per
    week, with no model version needed to list them."""
    m.sport(db_conn)
    home, away = m.team(db_conn, "pw-home"), m.team(db_conn, "pw-away")
    other_home, other_away = m.team(db_conn, "pw-home-2"), m.team(db_conn, "pw-away-2")
    for (season, week, stype), (h, a) in [
        ((m.SEASON, 0, "regular"), (home, away)),
        ((m.SEASON, 2, "regular"), (home, away)),
        ((m.SEASON, 2, "regular"), (other_home, other_away)),
        ((m.SEASON, 1, "postseason"), (home, away)),
        ((m.SEASON, 14, "regular"), (home, away)),
        ((m.SEASON - 1, 3, "regular"), (home, away)),
    ]:  # fmt: skip
        m.game(db_conn, h, a, NOW + timedelta(days=5), week=week, season=season, season_type=stype)

    got = picks.load(db_conn, NOW, m.SPORT, (m.SEASON, "regular", 2)).weeks

    assert [(w.season, w.season_type, w.week) for w in got] == [
        (m.SEASON, "regular", 2),
        (m.SEASON, "regular", 14),
        (m.SEASON, "postseason", 1),
    ]
