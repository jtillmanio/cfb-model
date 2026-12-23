"""Game Detail's endpoint (TASK-090): one game's Number, line and pick history, drivers, margin
distribution and unit matchup, plus the shell block.

The route tests read the fixture CI loads before pytest (`pnpm db:seed`, D-089) at a fixture time
(FIXTURE_NOW, honored with APP_ENV=test). Expected values come from `/slate`, the views, the
fixture's rows and `engine.core` called directly, so the endpoint can't agree with itself only."""

from __future__ import annotations

import json
import re
import threading
from collections.abc import Callable
from datetime import datetime
from typing import Any

import model_rows as m  # pyright: ignore[reportMissingImports]  (on sys.path via conftest)
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, event, text

from api import game, wave
from engine.core import NormalMargin

MakeToken = Callable[..., str]

SLATE_NOW = "2026-10-10T14:15:00-04:00"  # Sat 2:15 PM ET, the slate's fixture time
OFFSEASON_NOW = "2027-02-08T06:00:00-05:00"  # Mon 6:00 AM ET, no game still to come


def _id(conn: Connection, source_id: str) -> int:
    return conn.execute(
        text("SELECT id FROM games WHERE source = 'fixture' AND source_id = :s"), {"s": source_id}
    ).scalar_one()


def _get(
    client: TestClient,
    make_token: MakeToken,
    monkeypatch: pytest.MonkeyPatch,
    game_id: int,
    at: str = SLATE_NOW,
) -> dict[str, Any]:
    monkeypatch.setenv("FIXTURE_NOW", at)
    response = client.get(
        f"/api/py/games/{game_id}", headers={"Authorization": f"Bearer {make_token()}"}
    )
    assert response.status_code == 200, response.text
    return response.json()


def _slate_game(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, game_id: int
) -> dict[str, Any]:
    monkeypatch.setenv("FIXTURE_NOW", SLATE_NOW)
    body = client.get("/api/py/slate", headers={"Authorization": f"Bearer {make_token()}"}).json()
    (found,) = [g for g in body["games"] if g["id"] == game_id]
    return found


# AC-1


def test_texas_vs_oklahomas_number(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """Oklahoma is the nominal home team at the Cotton Bowl, so Texas −6.5 is spread_home +6.5
    and Texas by 1.3 is pred_margin −1.3 (home − away, CLAUDE.md › Domain conventions)."""
    game_id = _id(db_conn, "2026-w6-tex-ou")
    body = _get(client, make_token, monkeypatch, game_id)

    assert (body["away"]["abbreviation"], body["home"]["abbreviation"]) == ("TEX", "OU")
    for team, rank, color in ((body["away"], 2, "#BF5700"), (body["home"], 4, "#841617")):
        assert (team["rank"], team["color"], team["division"]) == (rank, color, "fbs")
        assert "logo_url" in team
        assert (team["wins"], team["losses"]) == (0, 0)  # the design fixes no earlier games
        assert (team["ats_wins"], team["ats_losses"], team["ats_pushes"]) == (0, 0, 0)
        assert team["form"] == []
    assert body["kickoff_at"] == "2026-10-10T23:30:00Z"  # Sat 7:30 PM ET
    assert body["neutral_site"] is True
    assert body["venue"] == {"name": "Cotton Bowl", "city": "Dallas", "state": "TX"}
    assert (body["status"], body["frozen_at"], body["past_season"]) == ("scheduled", None, False)

    market = body["market"]
    assert (market["opening_spread_home"], market["current_spread_home"]) == (7.0, 6.5)
    model = body["model"]
    assert model["pred_margin"] == pytest.approx(-1.3)
    assert model["home_win_prob"] == pytest.approx(0.46)
    assert (model["side"], model["tier"]) == ("home", "A")  # Oklahoma, A at 5.0+
    assert model["edge"] == pytest.approx(5.2)
    # P(Oklahoma covers +6.5): home − away above −6.5.
    assert model["cover_prob"] == pytest.approx(NormalMargin(13.8).prob_above(-1.3, -6.5))

    pick = body["pick"]
    assert (pick["side"], pick["line"], pick["tier"]) == ("home", 6.5, "A")
    assert pick["picked_at"] == "2026-10-05T13:40:00Z"  # Mon 9:40 AM ET
    assert (pick["clv_so_far"], pick["clv"], pick["result"]) == (0.0, None, "pending")


def test_the_number_equals_the_slates(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    for source_id in ("2026-w6-tex-ou", "2026-w6-mich-nw", "2026-w6-miss-lsu", "2026-w6-ncst-msu"):
        game_id = _id(db_conn, source_id)
        body = _get(client, make_token, monkeypatch, game_id)
        row = _slate_game(client, make_token, monkeypatch, game_id)
        for key in ("pred_margin", "home_win_prob", "edge", "side", "cover_prob"):
            assert body["model"][key] == row["model"][key], (source_id, key)
        assert body["pick"] == row["pick"], source_id
        assert body["market"] == row["market"], source_id
        assert body["home"]["rank"] == row["home"]["rank"]


def test_each_team_carries_its_record_before_the_game(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """Georgia played weeks 1–5 in the fixture; its record is its final 2026 games before this
    one, counted here straight from `games`."""
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-uk-uga"))
    uga = body["home"]
    wins, losses = db_conn.execute(
        text(
            "SELECT count(*) FILTER (WHERE (home_team_id = :t) = (home_points > away_points)),"
            " count(*) FILTER (WHERE (home_team_id = :t) = (home_points < away_points))"
            " FROM games WHERE :t IN (home_team_id, away_team_id) AND season = 2026"
            " AND status = 'final' AND week < 6"
        ),
        {"t": uga["id"]},
    ).one()
    assert wins + losses > 0
    assert (uga["wins"], uga["losses"]) == (wins, losses)


# TASK-094 AC-1: ATS records and the last five results against the closing line


def _final(
    conn: Connection,
    team_id: int,
    opponent_id: int,
    kickoff_at: datetime,
    week: int,
    *,
    at_home: bool,
    score: tuple[int, int],
    line: float | None,
    season: int = 2026,
) -> int:
    """A final of the team's; `score` is (team, opponent), `line` is from the team's side."""
    home, away = (team_id, opponent_id) if at_home else (opponent_id, team_id)
    points = score if at_home else score[::-1]
    game_id = conn.execute(
        text(
            "INSERT INTO games (sport_id, source, source_id, season, week, season_type, game_date,"
            " kickoff_at, neutral_site, conference_game, home_team_id, away_team_id, home_points,"
            " away_points, status) VALUES ('cfb', 'pytest', :sid, :season, :week, 'regular', :d,"
            " :k, false, false, :h, :a, :hp, :ap, 'final') RETURNING id"
        ),
        {
            "sid": f"ats-{team_id}-{kickoff_at.isoformat()}",
            "season": season,
            "week": week,
            "d": kickoff_at.date().isoformat(),
            "k": kickoff_at,
            "h": home,
            "a": away,
            "hp": points[0],
            "ap": points[1],
        },
    ).scalar_one()
    if line is not None:
        m.line(conn, game_id, m.book(conn), None, line if at_home else -line, kind="closing")
    return game_id


def test_each_team_carries_its_ats_record_and_last_five_before_the_game(db_conn: Connection):
    """Texas: six graded finals, a push among them, a final with no line (no result), and a game
    kicking off after this one, which is never counted (hard rule 4). Oklahoma: a cover as the
    road underdog. Last season's game belongs to neither."""
    game_id = _id(db_conn, "2026-w6-tex-ou")
    now = datetime.fromisoformat(SLATE_NOW)
    before = game.load(db_conn, game_id, now)
    assert before is not None
    texas, oklahoma = before.away.id, before.home.id
    other = db_conn.execute(
        text("SELECT id FROM teams WHERE source = 'fixture' AND source_id = 'uga'")
    ).scalar_one()

    # (kickoff, week, at home, (Texas, opponent), Texas' line), oldest first
    texas_games: list[tuple[datetime, int, bool, tuple[int, int], float | None]] = [
        (m.utc(2026, 8, 29, 16), 0, True, (20, 17), -7.0),  # missed
        (m.utc(2026, 9, 5, 16), 1, True, (30, 20), -7.0),  # covered
        (m.utc(2026, 9, 12, 16), 2, False, (27, 20), -3.0),  # covered on the road
        (m.utc(2026, 9, 19, 16), 3, False, (10, 24), 7.0),  # missed
        (m.utc(2026, 9, 26, 16), 4, True, (24, 21), -3.0),  # push
        (m.utc(2026, 9, 30, 16), 4, True, (40, 10), None),  # no line: no result
        (m.utc(2026, 10, 3, 16), 5, False, (17, 20), 6.5),  # covered in a loss
    ]
    # Inserted newest first: the order must come from the kickoffs.
    for kickoff, week, at_home, score, line in reversed(texas_games):
        final = _final(
            db_conn, texas, other, kickoff, week, at_home=at_home, score=score, line=line
        )
        if week == 1:
            # The current line (this snapshot) would grade week 1 a miss; the close says covered.
            m.line(db_conn, final, m.book(db_conn), m.utc(2026, 9, 4, 16), -13.5)
    _final(
        db_conn, texas, other, m.utc(2026, 10, 11, 16), 6,
        at_home=True, score=(50, 0), line=-3.0,
    )  # fmt: skip
    _final(
        db_conn, texas, other, m.utc(2025, 10, 4, 16), 5,
        at_home=True, score=(50, 0), line=-3.0, season=2025,
    )  # fmt: skip
    _final(
        db_conn, oklahoma, other, m.utc(2026, 9, 12, 20), 2,
        at_home=False, score=(21, 24), line=3.5,
    )  # fmt: skip

    after = game.load(db_conn, game_id, now)
    assert after is not None
    tex, ou = after.away, after.home
    assert (tex.wins, tex.losses) == (5, 2)
    assert (tex.ats_wins, tex.ats_losses, tex.ats_pushes) == (3, 2, 1)
    assert [(f.season_type, f.week, f.result) for f in tex.form] == [
        ("regular", 1, "covered"),
        ("regular", 2, "covered"),
        ("regular", 3, "missed"),
        ("regular", 4, "push"),
        ("regular", 5, "covered"),
    ]
    assert (ou.ats_wins, ou.ats_losses, ou.ats_pushes) == (1, 0, 0)
    assert [(f.week, f.result) for f in ou.form] == [(2, "covered")]


def test_clemsons_ats_record_and_form_from_the_seed(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-fur-clem"))
    clemson = body["home"]
    assert (clemson["wins"], clemson["losses"]) == (4, 0)
    assert (clemson["ats_wins"], clemson["ats_losses"], clemson["ats_pushes"]) == (3, 1, 0)
    assert [f["week"] for f in clemson["form"]] == [2, 3, 4, 5]
    assert [f["result"] for f in clemson["form"]] == [
        "covered", "covered", "covered", "missed",
    ]  # fmt: skip


# AC-2


def test_texas_vs_oklahomas_line_and_pick_history(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-tex-ou"))

    snapshots = body["market"]["snapshots"]
    assert [s["spread_home"] for s in snapshots] == [7, 6.5, 6.5, 6, 6.5]  # Sun Mon Tue Thu Sat
    assert [s["captured_at"] for s in snapshots] == sorted(s["captured_at"] for s in snapshots)
    assert snapshots[1]["captured_at"] == "2026-10-05T13:40:00Z"  # Mon 9:40 AM, the OU pick

    (prediction,) = body["predictions"]
    assert (prediction["run_type"], prediction["week"], prediction["shown"]) == (
        "scheduled", 6, True,
    )  # fmt: skip
    assert prediction["run_id"] == body["model"]["run_id"]
    (row,) = body["picks"]
    assert (row["kind"], row["side"], row["line"], row["current"]) == ("pick", "home", 6.5, True)


def test_the_large_instance_carries_its_line_and_pick_history(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """NC State @ Michigan State (week6_detail.json): a pull every six hours and v1.0's
    re-evaluations, the newest a pass, so no current pick."""
    game_id = _id(db_conn, "2026-w6-ncst-msu")
    body = _get(client, make_token, monkeypatch, game_id)

    pulls = db_conn.execute(
        text(
            "SELECT count(DISTINCT captured_at) FROM line_snapshots"
            " WHERE game_id = :g AND kind = 'snapshot'"
        ),
        {"g": game_id},
    ).scalar_one()
    snapshots = body["market"]["snapshots"]
    assert len(snapshots) == pulls == 20
    assert [s["captured_at"] for s in snapshots] == sorted(s["captured_at"] for s in snapshots)
    # Priced as game_market prices a pull: the newest pull is its current line.
    current = db_conn.execute(
        text("SELECT current_spread_home FROM game_market WHERE game_id = :g"), {"g": game_id}
    ).scalar_one()
    assert snapshots[-1]["spread_home"] == float(current) == 10.0
    assert [s["spread_home"] for s in snapshots] == [
        10.0,
        10.0,
        9.5,
        8.5,
        8.0,
        7.0,
        7.0,
        6.5,
        5.5,
        5.5,
        6.5,
        7.5,
        8.0,
        8.5,
        8.5,
        9.0,
        9.5,
        9.5,
        10.0,
        10.0,
    ]  # fmt: skip  (Sunday's pull, week6_detail.json's walk, Thursday's)

    picks = body["picks"]
    assert [(p["kind"], p["tier"]) for p in picks] == [
        ("pick", "C"), ("pick", "B"), ("pick", "A"), ("pick", "B"), ("pick", "C"), ("pass", None),
    ]  # fmt: skip
    assert [p["made_at"] for p in picks] == sorted(p["made_at"] for p in picks)
    assert picks[-1]["side"] is None and not any(p["current"] for p in picks)
    assert body["pick"] is None


# AC-3


def test_the_drivers_name_each_side_and_sum_to_the_margin(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-tex-ou"))
    drivers = body["drivers"]
    texas, oklahoma = body["away"]["id"], body["home"]["id"]

    assert drivers[0] == {
        "label": "Home field", "points": 0.0, "kind": "home_field", "input": None,
        "input_label": None, "offense": None, "defense": None, "offense_team_id": None,
        "defense_team_id": None,
    }  # fmt: skip
    units = drivers[1:]
    assert len(units) == 6 and all(d["kind"] == "unit" for d in units)
    assert {d["input"] for d in units} == {"pass_epa_per_play", "rush_epa_per_play", "success_rate"}
    texas_pass = next(
        d for d in units if (d["input"], d["offense"]) == ("pass_epa_per_play", "away")
    )
    assert texas_pass["label"] == "Pass EPA/play: away offense vs home defense"
    assert (texas_pass["offense_team_id"], texas_pass["defense_team_id"]) == (texas, oklahoma)
    assert texas_pass["points"] == -3.8  # Texas' edge, home − away
    assert not any("special" in d["label"].lower() for d in drivers)
    total = sum(d["points"] for d in drivers)
    assert total == pytest.approx(body["model"]["pred_margin"], abs=0.05)


def test_the_distribution_splits_the_margin_at_the_line(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-tex-ou"))
    dist = body["distribution"]

    assert (dist["kind"], dist["sd"]) == ("normal", 13.8)
    assert dist["center"] == pytest.approx(-1.3)  # v1.0: k × display k = 1, the prediction
    margins = [p["margin"] for p in dist["points"]]
    assert margins == list(range(margins[0], margins[-1] + 1))  # every whole number
    assert margins[0] <= -1.3 - 4 * 13.8 and margins[-1] >= -1.3 + 4 * 13.8
    normal = NormalMargin(13.8)
    for p in dist["points"]:
        m = p["margin"]
        expected = normal.prob_below(-1.3, m + 0.5) - normal.prob_below(-1.3, m - 0.5)
        assert p["prob"] == pytest.approx(expected)
    assert sum(p["prob"] for p in dist["points"]) == pytest.approx(1, abs=1e-3)

    out = dist["outcomes"]
    assert (out["spread_home"], out["favorite"]) == (6.5, "away")  # Texas −6.5
    parts = ("underdog_wins", "favorite_wins_without_covering", "favorite_covers", "push")
    assert sum(out[k] for k in parts) == pytest.approx(1)
    assert out["underdog_wins"] == pytest.approx(normal.prob_above(-1.3, 0))  # Oklahoma wins
    assert out["favorite_covers"] == pytest.approx(normal.prob_below(-1.3, -6.5))
    # The pick likes Oklahoma: it covers by winning or losing by under 6.5.
    ou_covers = out["underdog_wins"] + out["favorite_wins_without_covering"]
    assert body["pick"]["side"] == "home"
    assert ou_covers == pytest.approx(body["model"]["cover_prob"])


# AC-4


def _components(conn: Connection, game_id: int) -> dict[int, dict[str, Any]]:
    """Every FBS team's week-6 components in the game's v1.0 run, straight from team_ratings."""
    return {
        r.team_id: r.components
        for r in conn.execute(
            text(
                "SELECT r.team_id, r.components FROM team_ratings r"
                " JOIN predictions p ON p.model_run_id = r.model_run_id AND p.game_id = :g"
                " JOIN team_seasons ts ON ts.team_id = r.team_id AND ts.season = r.season"
                " WHERE ts.division = 'fbs' AND r.week = 6"
            ),
            {"g": game_id},
        )
    }


def _rank_pct(value: float, field: list[float]) -> float:
    """The share of the field below, ties counting half, as a percentage."""
    below = len([v for v in field if v < value])
    tied = len([v for v in field if v == value])
    return round(100 * (below + tied / 2) / len(field), 1)


def test_the_unit_matchup_ranks_each_unit_among_the_weeks_fbs_teams(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    game_id = _id(db_conn, "2026-w6-tex-ou")
    body = _get(client, make_token, monkeypatch, game_id)
    components = _components(db_conn, game_id)
    assert len(components) == 114
    texas, oklahoma = body["away"]["id"], body["home"]["id"]

    offenses = sorted(c["pass_epa_per_play"]["off"] for c in components.values())
    defenses = sorted(c["pass_epa_per_play"]["def"] for c in components.values())
    texas_off = components[texas]["pass_epa_per_play"]["off"]
    ou_def = components[oklahoma]["pass_epa_per_play"]["def"]

    (unit,) = [u for u in body["units"] if u["input"] == "pass_epa_per_play"]
    assert unit["label"] == "Pass EPA/play"
    assert unit["away"]["offense"] == texas_off == 4.7
    assert unit["away"]["offense_pct"] == _rank_pct(texas_off, offenses)
    assert unit["home"]["defense"] == ou_def == 5.6
    assert unit["home"]["defense_pct"] == _rank_pct(ou_def, defenses)
    # Better is higher on both sides: the top offense is past the 99th percentile.
    best = max(components, key=lambda t: components[t]["pass_epa_per_play"]["off"])
    assert _rank_pct(components[best]["pass_epa_per_play"]["off"], offenses) > 99
    assert {u["input"] for u in body["units"]} == {
        "pass_epa_per_play", "rush_epa_per_play", "success_rate",
    }  # fmt: skip


# AC-5


def test_furman_at_clemson_has_no_line(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-fur-clem"))
    assert body["market"] == {
        "opening_spread_home": None, "current_spread_home": None, "closing_spread_home": None,
        "snapshots": [],
    }  # fmt: skip
    assert body["model"]["pred_margin"] == 34.0
    assert (body["model"]["edge"], body["model"]["side"], body["model"]["tier"]) == (
        None, None, None,
    )  # fmt: skip
    assert body["pick"] is None
    assert body["away"]["division"] == "fcs" and body["away"]["rank"] is None
    assert body["distribution"]["outcomes"] is None
    (unit, *_) = body["units"]
    assert unit["away"] is None and unit["home"] is not None  # Furman isn't rated


def test_michigan_at_northwestern_has_an_edge_and_no_pick(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-mich-nw"))
    assert body["model"]["edge"] is not None and body["model"]["side"] is not None
    assert body["pick"] is None and body["picks"] == []


def test_purdue_at_ohio_state_is_live_and_frozen_at_kickoff(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-pur-osu"))
    assert body["status"] == "in_progress"
    assert (body["away_points"], body["home_points"]) == (3, 24)
    assert (body["period"], body["clock"]) == (3, "09:12")
    assert body["frozen_at"] == body["kickoff_at"] == "2026-10-10T16:00:00Z"
    # The Number is pregame: the line at kickoff (the close) and the prediction before it.
    assert body["market"]["current_spread_home"] == body["market"]["closing_spread_home"] == -27.5
    assert body["model"]["edge"] == pytest.approx(3.7)
    (prediction,) = body["predictions"]
    assert prediction["made_at"] < body["kickoff_at"]
    assert body["pick"]["line"] == -27.5


def test_a_run_finished_after_kickoff_stays_out_of_the_history(db_conn: Connection):
    """Point-in-time (hard rule 4): a run of the shown version that finishes after Purdue @ Ohio
    State's kickoff (16:00Z) but before the clock (18:15Z) is not part of the game's pregame
    history, so the history keeps the one prediction The Number came from."""
    game_id = _id(db_conn, "2026-w6-pur-osu")
    now = datetime.fromisoformat(SLATE_NOW)
    before = game.load(db_conn, game_id, now)
    assert before is not None
    (shown,) = before.predictions
    version_id = db_conn.execute(
        text("SELECT model_version_id FROM model_runs WHERE id = :r"), {"r": shown.run_id}
    ).scalar_one()
    late = m.run(
        db_conn, version_id, 6, m.utc(2026, 10, 10, 16, 30), finished_at=m.utc(2026, 10, 10, 17)
    )
    m.prediction(db_conn, late, version_id, game_id)
    after = game.load(db_conn, game_id, now)
    assert after is not None
    assert [p.run_id for p in after.predictions] == [shown.run_id]
    assert after.model == before.model


def test_unlv_at_boise_state_is_final_with_its_cover(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """AC-5 names UNLV @ Boise State's pick, but sample-data § 1 gives it none ("UNLV covered;
    no pick"); the owner split the check at TASK-090's review: this final's score and cover here,
    a final's graded pick on Tulane @ Memphis below."""
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-unlv-bsu"))
    assert body["status"] == "final"
    assert (body["away_points"], body["home_points"]) == (24, 31)
    assert body["past_season"] is False  # the coming week's final keeps its history
    assert body["market"]["closing_spread_home"] == -10
    assert body["cover"] == "away"  # BSU by 7 against −10
    assert body["frozen_at"] == body["kickoff_at"]
    assert body["pick"] is None


def test_a_final_games_pick_carries_its_result_and_clv_against_the_close(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    body = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-tuln-mem"))
    outcome = db_conn.execute(
        text(
            "SELECT result, units, clv FROM pick_outcomes o JOIN model_versions v"
            " ON v.id = o.model_version_id WHERE v.version = 'v1.0' AND o.game_id = :g"
            " AND o.is_current"
        ),
        {"g": body["id"]},
    ).one()
    assert body["status"] == "final"
    pick = body["pick"]
    assert (pick["result"], pick["units"]) == (outcome.result, float(outcome.units)) == ("won", 1.0)
    assert pick["clv"] == pytest.approx(float(outcome.clv)) == pytest.approx(0.5)


def test_a_past_weeks_final_returns_only_its_open_and_close(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """D-163: a final in a week before the coming week draws its open and close only, even with
    pulls stored; in the off-season every final is past."""
    game_id = _id(db_conn, "2026-w5-uga-aub")
    stored = db_conn.execute(
        text("SELECT count(*) FROM line_snapshots WHERE game_id = :g AND kind = 'snapshot'"),
        {"g": game_id},
    ).scalar_one()
    market_row = db_conn.execute(
        text("SELECT opening_spread_home, closing_spread_home FROM game_market WHERE game_id = :g"),
        {"g": game_id},
    ).one()
    assert stored > 0
    for at in (SLATE_NOW, OFFSEASON_NOW):
        body = _get(client, make_token, monkeypatch, game_id, at)
        assert body["past_season"] is True
        market = body["market"]
        assert market["snapshots"] == []
        assert market["opening_spread_home"] == float(market_row.opening_spread_home)
        assert market["closing_spread_home"] == float(market_row.closing_spread_home)
        assert market["current_spread_home"] == market["closing_spread_home"]

    off = _get(client, make_token, monkeypatch, _id(db_conn, "2026-w6-unlv-bsu"), OFFSEASON_NOW)
    assert off["past_season"] is True


def test_an_unknown_or_nfl_game_is_404(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    monkeypatch.setenv("FIXTURE_NOW", SLATE_NOW)
    headers = {"Authorization": f"Bearer {make_token()}"}
    unknown = db_conn.execute(text("SELECT coalesce(max(id), 0) + 1000 FROM games")).scalar_one()
    nfl = db_conn.execute(
        text("SELECT id FROM games WHERE sport_id = 'nfl' AND source = 'fixture' LIMIT 1")
    ).scalar_one()
    for game_id in (unknown, nfl):
        assert client.get(f"/api/py/games/{game_id}", headers=headers).status_code == 404


# AC-6


def test_the_game_runs_its_queries_in_one_concurrent_wave(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    """Every statement waits at a barrier for the others: run one after another, the first
    breaks the barrier and the request fails. A warm call first keeps the driver's first-connect
    queries out of the count."""
    from api import main

    game_id = _id(db_conn, "2026-w6-tex-ou")
    _get(client, make_token, monkeypatch, game_id)
    statements: list[str] = []
    barrier = threading.Barrier(len(game.QUERIES), timeout=5)
    lock = threading.Lock()

    def counted(conn, cursor, statement, parameters, context, executemany):
        with lock:
            statements.append(statement)
        barrier.wait()

    engine = main.engine()
    event.listen(engine, "before_cursor_execute", counted)
    try:
        _get(client, make_token, monkeypatch, game_id)
    finally:
        event.remove(engine, "before_cursor_execute", counted)

    assert len(statements) == len(game.QUERIES) == 6
    assert len(statements) <= wave.QUERY_BUDGET


def test_the_game_rejects_a_missing_or_bad_token(client: TestClient, make_token: MakeToken):
    assert client.get("/api/py/games/1").status_code == 401
    bad = make_token(secret="not-the-api-secret-but-long-enough-to-sign-0002")
    response = client.get("/api/py/games/1", headers={"Authorization": f"Bearer {bad}"})
    assert response.status_code == 401


def test_the_game_route_is_in_the_schema():
    from api.openapi import schema_json

    schema = json.loads(schema_json())
    assert "/api/py/games/{game_id}" in schema["paths"]
    assert "GameOut" in schema["components"]["schemas"]


def test_load_reads_the_same_game_as_the_route(
    client: TestClient, make_token: MakeToken, monkeypatch: pytest.MonkeyPatch, db_conn: Connection
):
    game_id = _id(db_conn, "2026-w6-tex-ou")
    body = _get(client, make_token, monkeypatch, game_id)
    loaded = game.load(db_conn, game_id, datetime.fromisoformat(SLATE_NOW))
    assert loaded is not None
    assert loaded.model_dump(mode="json") == body


# The game's reads filter by the game (and the run) before ranking or windowing
# (.claude/rules/database.md › Views & queries).


def _plan(conn: Connection, name: str) -> dict[str, Any]:
    game_id = _id(conn, "2026-w6-tex-ou")
    sql, params = game.queries(game_id, datetime.fromisoformat(SLATE_NOW))[name]
    return m.explain(conn, str(sql), params)


def _conds(nodes: list[dict[str, Any]]) -> list[str]:
    for node in nodes:
        assert node["Node Type"] != "Seq Scan", node
    return [n.get("Index Cond") or n.get("Recheck Cond") or "" for n in nodes]


def test_the_predictions_are_read_for_the_game_alone(db_conn: Connection):
    for name in ("game", "predictions"):
        conds = _conds(m.scans(_plan(db_conn, name), "predictions"))
        assert conds and all("game_id" in c for c in conds), (name, conds)


def test_the_picks_are_read_for_the_game_alone(db_conn: Connection):
    conds = _conds(m.scans(_plan(db_conn, "picks"), "picks"))
    assert conds and all("game_id" in c for c in conds), conds


def test_the_lines_are_read_for_the_game_alone(db_conn: Connection):
    conds = _conds(m.scans(_plan(db_conn, "lines"), "line_snapshots"))
    assert conds and all("game_id" in c for c in conds), conds


def test_the_records_are_read_for_the_games_season_alone(db_conn: Connection):
    """games has no index on its teams: each team's record reads the game's season through the
    (sport_id, season, week) index, never every season's games."""
    conds = _conds(m.scans(_plan(db_conn, "game"), "games"))
    records = [c for c in conds if "season = g.season" in c]
    assert len(records) == 2, conds


def test_each_final_is_graded_from_its_own_game_market(db_conn: Connection):
    """`game_market` is read per game (D-188): every `games` scan inside it has an index condition
    on `id`. Nested loops are priced out, so the plan holds on any table statistics: a flattened
    join would show as a merge or hash join over every game."""
    db_conn.execute(text("SET LOCAL enable_nestloop = off"))
    plan = _plan(db_conn, "game")

    # game_market's laterals read line_snapshots by the alias of its own `games` scan.
    aliases = {
        match.group(1)
        for scan in m.scans(plan, "line_snapshots")
        for match in [re.search(r"game_id = (\w+)\.id", _cond(scan))]
        if match
    }
    assert aliases, "the game plan reads no game_market"
    for alias in aliases:
        games = [s for s in m.scans(plan, "games") if s["Alias"] == alias]
        assert games, alias
        for node in games:
            assert node["Node Type"] != "Seq Scan", node
            assert re.search(r"\bid = ", _cond(node)), node


def _cond(node: dict[str, Any]) -> str:
    """A scan's index condition, or its bitmap's: the bitmap index scan below holds it."""
    own = node.get("Index Cond") or node.get("Recheck Cond") or ""
    below = " ".join(_cond(child) for child in node.get("Plans", []))
    return f"{own} {below}".strip()


def test_the_ranks_and_units_are_read_for_the_week_alone(db_conn: Connection):
    for name in ("game", "units"):
        conds = _conds(m.scans(_plan(db_conn, name), "team_ratings"))
        assert conds and all("week" in c for c in conds), (name, conds)
