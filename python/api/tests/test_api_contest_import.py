"""The contest import (TASK-070): paste a Splash page, see its rows matched to games, map the names
it couldn't match, and confirm the week's contest lines as a new snapshot (D-038, D-113).

The routes write through one connection per request (`main.connection`); every test here hands
them `db_conn`, so their writes roll back with it (contest_lines refuses DELETE). The fixture CI
loads before pytest (`pnpm db:seed`) holds the Splash work league, its Week 6 lines captured Thu
9:10 PM ET from this same paste, and the `splash` aliases for every Week 6 name but "Hou Texans"
and "Jax". The clock is Thu 2026-10-08 10:00 PM ET, the Contest screen's fixture time."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Iterator
from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal
from typing import Any, cast

import model_rows as m  # pyright: ignore[reportMissingImports]  (on sys.path via conftest)
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from api import contest as contest_page
from api import contest_import
from db.config import repo_root
from engine.core.splash import parse_splash

MakeToken = Callable[..., str]

WEEK_6 = (repo_root() / "python" / "engine" / "tests" / "fixtures" / "splash_week6.txt").read_text(
    encoding="utf-8"
)
CONTEST_NOW = "2026-10-08T22:00:00-04:00"  # Thu 10:00 PM ET
LATER = "2026-10-09T18:00:00-04:00"  # Fri 6:00 PM ET, before every Week 6 kickoff

# Paste order, and each game's home line as the paste prints it.
GAMES = [
    ("2026-w6-unlv-bsu", -10), ("2026-w6-pur-osu", -27), ("2026-w6-miss-lsu", -3),
    ("2026-w6-nd-stan", 17.5), ("2026-w6-tex-ou", 7), ("2026-w6-colo-byu", -5.5),
    ("2026-w6-buf-nyj", 3), ("2026-w6-hou-jax", 1), ("2026-w6-kc-bal", -2.5),
    ("2026-w6-nyg-phi", -6),
]  # fmt: skip
HOU_JAX = 7  # the row "Hou Texans" @ "Jax"

CONTEST_SQL = (
    "SELECT c.id FROM contests c JOIN users u ON u.id = c.user_id"
    " WHERE u.github_id = 4242 AND c.name = 'Splash work league' AND c.deleted_at IS NULL"
)
SHOWN_SQL = (  # the shell's shown CFB version in the fixture
    "SELECT id FROM model_versions WHERE sport_id = 'cfb' AND market = 'spread'"
    " AND name = 'power' AND version = 'v1.0' AND deleted_at IS NULL"
)
CFB_GAMES = [g for g, _ in GAMES[:6]]
NFL_GAMES = [g for g, _ in GAMES[6:]]
# The page's top 4 at Thu 10:00 PM, in rank order (test_api_contest.py's TOP_4).
TOP_4 = ["2026-w6-tex-ou", "2026-w6-miss-lsu", "2026-w6-pur-osu", "2026-w6-colo-byu"]
FRI_9PM = "2026-10-09T21:00:00-04:00"  # after UNLV @ Boise State's 8:00 PM kickoff


@pytest.fixture
def api(
    client: TestClient, db_conn: Connection, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    from api import main

    def per_request() -> Iterator[Connection]:
        """Each request in a savepoint of db_conn, as main.connection gives each its own
        transaction: a refused request's writes go back, and a failed statement doesn't abort the
        test's transaction."""
        savepoint = db_conn.begin_nested()
        try:
            yield db_conn
        except BaseException:
            savepoint.rollback()
            raise
        savepoint.commit()

    monkeypatch.setenv("FIXTURE_NOW", CONTEST_NOW)
    main.app.dependency_overrides[main.connection] = per_request
    try:
        yield client
    finally:
        main.app.dependency_overrides.pop(main.connection, None)


@pytest.fixture
def contest_id(db_conn: Connection) -> int:
    return db_conn.execute(text(CONTEST_SQL)).scalar_one()


@pytest.fixture
def game_ids(db_conn: Connection) -> dict[str, int]:
    rows = db_conn.execute(
        text("SELECT source_id, id FROM games WHERE source = 'fixture' AND source_id = ANY(:ids)"),
        {"ids": [g for g, _ in GAMES]},
    )
    return {r.source_id: r.id for r in rows}


@pytest.fixture
def nfl_team(db_conn: Connection) -> Callable[[str], int]:
    def find(code: str) -> int:
        return db_conn.execute(
            text("SELECT id FROM teams WHERE sport_id = 'nfl' AND source_id = :c"), {"c": code}
        ).scalar_one()

    return find


def headers(make_token: MakeToken, **claims: Any) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(**claims)}"}


def post(
    api: TestClient, make_token: MakeToken, path: str, body: dict[str, Any], **claims: Any
) -> Any:
    return api.post(f"/api/py/contests/{path}", json=body, headers=headers(make_token, **claims))


def preview(api: TestClient, make_token: MakeToken, contest: int, paste: str = WEEK_6) -> Any:
    return post(api, make_token, f"{contest}/import/preview", {"text": paste, "period": 6})


def confirm(api: TestClient, make_token: MakeToken, contest: int, paste: str = WEEK_6) -> Any:
    return post(api, make_token, f"{contest}/import/confirm", {"text": paste, "period": 6})


def map_hou_jax(
    api: TestClient, make_token: MakeToken, contest: int, nfl_team: Callable[[str], int]
) -> Any:
    mappings = [
        {"alias": "Hou Texans", "team_id": nfl_team("HOU")},
        {"alias": "Jax", "team_id": nfl_team("JAX")},
    ]
    return post(api, make_token, f"{contest}/aliases", {"mappings": mappings})


def counts(conn: Connection) -> tuple[int, int]:
    return (
        conn.execute(text("SELECT count(*) FROM contest_lines")).scalar_one(),
        conn.execute(text("SELECT count(*) FROM team_aliases")).scalar_one(),
    )


def at(value: str) -> datetime:
    return datetime.fromisoformat(value)


def picks_count(conn: Connection) -> int:
    return conn.execute(text("SELECT count(*) FROM picks")).scalar_one()


def contest_picks(conn: Connection, line_ids: Iterable[int]) -> list[Any]:
    """The picks on these contest lines."""
    return list(
        conn.execute(
            text("SELECT * FROM picks WHERE contest_line_id = ANY(:ids) ORDER BY game_id"),
            {"ids": list(line_ids)},
        )
    )


def line_ids(body: dict[str, Any]) -> dict[int, int]:
    """A confirm's response: each game's new contest line."""
    return {line["game_id"]: line["contest_line_id"] for line in body["lines"]}


def model_top_n(conn: Connection, contest: int) -> list[Any]:
    """contest_results' model rows for the shown version and Week 6, by rank."""
    return list(
        conn.execute(
            text(
                "SELECT game_id, contest_line_id, model_rank FROM contest_results"
                " WHERE picker = 'model' AND contest_id = :c AND period = 6"
                f" AND model_version_id = ({SHOWN_SQL}) ORDER BY model_rank"
            ),
            {"c": contest},
        )
    )


def page(conn: Connection, contest_id: int, now: str = CONTEST_NOW) -> contest_page.ContestPageOut:
    """What GET /contests/{id}?period=6 returns, read on the test's connection."""
    return contest_page.load(conn, at(now), contest_id, "4242", 6)


def moved_byu(paste: str = WEEK_6) -> str:
    """The Week 6 paste with Colorado @ BYU moved from BYU -5.5 to BYU -4.5."""
    moved = paste.replace("Colorado\n3-2\n+5.5", "Colorado\n3-2\n+4.5")
    moved = moved.replace("BYU\n4-1\n-5.5", "BYU\n4-1\n-4.5")
    assert moved.count("4.5\n") >= 2 and moved != paste
    return moved


# AC-1


def test_preview_matches_nine_of_ten_and_writes_nothing(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
):
    before = counts(db_conn)

    response = preview(api, make_token, contest_id)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["counts"] == {"rows": 10, "matched": 9, "unmatched": 1, "problem": 0}
    rows = body["rows"]
    assert len(rows) == 10
    kickoffs = {
        r.id: r.kickoff_at
        for r in db_conn.execute(
            text("SELECT id, kickoff_at FROM games WHERE id = ANY(:ids)"),
            {"ids": list(game_ids.values())},
        )
    }
    for i, (row, (game, spread)) in enumerate(zip(rows, GAMES, strict=True)):
        assert row["index"] == i
        assert row["spread_home"] == spread
        if i == HOU_JAX:
            assert row["status"] == "unmatched"
            assert (row["away_name"], row["home_name"]) == ("Hou Texans", "Jax")
            assert row["game_id"] is None
            assert [n["name"] for n in row["unmatched"]] == ["Hou Texans", "Jax"]
            continue
        assert row["status"] == "matched", row
        assert row["matched_by"] == "alias"
        assert row["game_id"] == game_ids[game]
        assert at(row["kickoff_at"]) == kickoffs[game_ids[game]]
    assert body["changes"] == []  # the fixture's lines are this paste's
    assert counts(db_conn) == before


# AC-2


def test_mapping_saves_two_aliases_once_and_then_all_match(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
):
    lines_before, aliases_before = counts(db_conn)

    first = map_hou_jax(api, make_token, contest_id, nfl_team)

    assert first.status_code == 200, first.text
    assert first.json()["created"] == 2
    saved = db_conn.execute(
        text(
            "SELECT alias, team_id FROM team_aliases WHERE source = 'splash'"
            " AND alias IN ('Hou Texans', 'Jax') ORDER BY alias"
        )
    ).all()
    assert [tuple(r) for r in saved] == [("Hou Texans", nfl_team("HOU")), ("Jax", nfl_team("JAX"))]
    assert counts(db_conn) == (lines_before, aliases_before + 2)

    again = map_hou_jax(api, make_token, contest_id, nfl_team)

    assert again.status_code == 200, again.text
    assert again.json()["created"] == 0
    assert counts(db_conn) == (lines_before, aliases_before + 2)

    body = preview(api, make_token, contest_id).json()
    assert body["counts"] == {"rows": 10, "matched": 10, "unmatched": 0, "problem": 0}
    assert body["rows"][HOU_JAX]["game_id"] == game_ids["2026-w6-hou-jax"]


def test_an_alias_mapped_to_another_team_is_409_and_writes_nothing(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    nfl_team: Callable[[str], int],
):
    taken = post(
        api,
        make_token,
        f"{contest_id}/aliases",
        {"mappings": [{"alias": "Jax", "team_id": nfl_team("HOU")}]},
    )
    assert taken.status_code == 200, taken.text
    before = counts(db_conn)

    response = map_hou_jax(api, make_token, contest_id, nfl_team)

    assert response.status_code == 409, response.text
    assert response.json()["detail"]["aliases"] == ["Jax"]
    assert counts(db_conn) == before  # "Hou Texans" isn't saved either


def test_a_team_outside_the_contests_sports_is_refused(
    api: TestClient, make_token: MakeToken, db_conn: Connection, contest_id: int
):
    db_conn.execute(text("INSERT INTO sports (id, name) VALUES ('zz_test', 'Test sport')"))
    team = db_conn.execute(
        text(
            "INSERT INTO teams (sport_id, source, source_id, school)"
            " VALUES ('zz_test', 'fixture', 'zz-1', 'Elsewhere') RETURNING id"
        )
    ).scalar_one()
    before = counts(db_conn)

    response = post(
        api, make_token, f"{contest_id}/aliases", {"mappings": [{"alias": "Jax", "team_id": team}]}
    )

    assert response.status_code == 422, response.text
    assert counts(db_conn) == before


# AC-3


def test_confirm_inserts_one_line_per_row_at_the_api_clock(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
):
    map_hou_jax(api, make_token, contest_id, nfl_team)
    lines_before, _ = counts(db_conn)

    response = confirm(api, make_token, contest_id)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["inserted"] == 10
    assert at(body["captured_at"]) == at(CONTEST_NOW)
    stored = db_conn.execute(
        text(
            "SELECT game_id, spread_home, period, source FROM contest_lines"
            " WHERE contest_id = :c AND captured_at = :t"
        ),
        {"c": contest_id, "t": at(CONTEST_NOW)},
    ).all()
    assert sorted((r.game_id, r.spread_home, r.period, r.source) for r in stored) == sorted(
        (game_ids[g], Decimal(str(s)), 6, "paste") for g, s in GAMES
    )
    assert counts(db_conn)[0] == lines_before + 10


def test_confirm_with_an_unmatched_row_is_422_and_writes_nothing(
    api: TestClient, make_token: MakeToken, db_conn: Connection, contest_id: int
):
    before = counts(db_conn)
    picks_before = picks_count(db_conn)

    response = confirm(api, make_token, contest_id)

    assert response.status_code == 422, response.text
    detail = response.json()["detail"]
    assert detail["code"] == "unresolved"
    assert [(r["index"], r["away_name"], r["home_name"]) for r in detail["rows"]] == [
        (HOU_JAX, "Hou Texans", "Jax")
    ]
    assert counts(db_conn) == before
    assert picks_count(db_conn) == picks_before  # TASK-078 AC-3: no model pick either


# AC-4


def test_repaste_lists_moved_lines_and_confirm_adds_a_new_snapshot(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
    monkeypatch: pytest.MonkeyPatch,
):
    map_hou_jax(api, make_token, contest_id, nfl_team)
    earlier = db_conn.execute(
        text("SELECT id, game_id, spread_home, captured_at FROM contest_lines ORDER BY id")
    ).all()
    byu = game_ids["2026-w6-colo-byu"]

    body = preview(api, make_token, contest_id, moved_byu()).json()

    moves = [(c["game_id"], c["old_spread_home"], c["new_spread_home"]) for c in body["changes"]]
    assert moves == [(byu, -5.5, -4.5)]
    change = body["changes"][0]
    assert change["index"] == 5
    assert at(change["old_captured_at"]) == at("2026-10-09T01:10:00Z")  # the fixture's paste

    confirmed = confirm(api, make_token, contest_id, moved_byu())

    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["inserted"] == 10
    after = db_conn.execute(
        text("SELECT id, game_id, spread_home, captured_at FROM contest_lines ORDER BY id")
    ).all()
    assert after[: len(earlier)] == earlier  # every earlier snapshot as it was
    new = {r.game_id: r.spread_home for r in after[len(earlier) :]}
    assert new[byu] == Decimal("-4.5")

    monkeypatch.setenv("FIXTURE_NOW", LATER)
    assert preview(api, make_token, contest_id, moved_byu()).json()["changes"] == []
    back = preview(api, make_token, contest_id).json()["changes"]
    assert [(c["old_spread_home"], c["new_spread_home"]) for c in back] == [(-4.5, -5.5)]


# TASK-078: the model's contest picks, written on confirm (D-174)


def test_confirm_writes_the_models_pick_on_each_cfb_game(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
):
    """AC-1: one pick per CFB slate game on the line this confirm inserted, none for the NFL,
    each the side and cover probability the page shows for the game."""
    map_hou_jax(api, make_token, contest_id, nfl_team)
    before = picks_count(db_conn)

    response = confirm(api, make_token, contest_id)

    assert response.status_code == 200, response.text
    new_lines = line_ids(response.json())
    picks = contest_picks(db_conn, new_lines.values())
    assert picks_count(db_conn) == before + 6
    assert len(picks) == 6
    assert {p.game_id for p in picks} == {game_ids[g] for g in CFB_GAMES}
    assert not {p.game_id for p in picks} & {game_ids[g] for g in NFL_GAMES}

    shown = db_conn.execute(text(SHOWN_SQL)).scalar_one()
    games = {g.id: g for g in page(db_conn, contest_id).games}
    for p in picks:
        game = games[p.game_id]
        assert game.model is not None
        assert p.contest_line_id == new_lines[p.game_id] == game.contest_line_id
        assert p.line_snapshot_id is None and p.price is None
        assert (p.market, p.model_version_id) == ("spread", shown)
        assert float(p.line) == game.contest_spread_home
        assert p.side == game.model.side
        assert p.model_prob == pytest.approx(game.model.cover_prob, abs=1e-12)
        assert p.edge_pts == pytest.approx(game.model.edge, abs=1e-12)
        assert p.expected_value == pytest.approx(2 * p.model_prob - 1, abs=1e-12)
        assert p.tier is None
        assert p.stake_units == 1
        assert p.created_at == at(CONTEST_NOW)


def test_contest_results_grades_the_pages_top_four(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
):
    """AC-2: after the confirm, contest_results' model top N is the page's top_n."""
    map_hou_jax(api, make_token, contest_id, nfl_team)
    assert model_top_n(db_conn, contest_id) == []  # the fixture's Week 6 has no model picks

    response = confirm(api, make_token, contest_id)

    assert response.status_code == 200, response.text
    source = {v: k for k, v in game_ids.items()}
    graded = model_top_n(db_conn, contest_id)
    assert [source[r.game_id] for r in graded] == TOP_4
    assert [r.model_rank for r in graded] == [1, 2, 3, 4]
    assert {r.contest_line_id for r in graded} <= set(line_ids(response.json()).values())
    shown_top = [source[g.id] for g in page(db_conn, contest_id).games if g.top_n]
    assert shown_top == TOP_4


def test_a_game_past_its_cutoff_gets_no_pick(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
    monkeypatch: pytest.MonkeyPatch,
):
    """AC-3: confirming Fri 9:00 PM ET, after UNLV @ Boise State kicked off, picks the other 5."""
    map_hou_jax(api, make_token, contest_id, nfl_team)
    monkeypatch.setenv("FIXTURE_NOW", FRI_9PM)

    response = confirm(api, make_token, contest_id)

    assert response.status_code == 200, response.text
    assert response.json()["inserted"] == 10  # the line is still recorded, as before
    picks = contest_picks(db_conn, line_ids(response.json()).values())
    assert {p.game_id for p in picks} == {game_ids[g] for g in CFB_GAMES[1:]}
    assert game_ids["2026-w6-unlv-bsu"] not in {p.game_id for p in picks}
    assert all(p.created_at == at(FRI_9PM) for p in picks)


def test_a_second_confirm_writes_new_picks_and_results_read_them(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
    monkeypatch: pytest.MonkeyPatch,
):
    """AC-4: a re-paste before the first kickoff, BYU moved to −4.5, writes a pick on each new
    contest line, and contest_results ranks the newest."""
    map_hou_jax(api, make_token, contest_id, nfl_team)
    first = confirm(api, make_token, contest_id)
    assert first.status_code == 200, first.text
    first_picks = contest_picks(db_conn, line_ids(first.json()).values())

    monkeypatch.setenv("FIXTURE_NOW", LATER)
    second = confirm(api, make_token, contest_id, moved_byu())

    assert second.status_code == 200, second.text
    second_lines = line_ids(second.json())
    picks = contest_picks(db_conn, second_lines.values())
    assert {p.game_id for p in picks} == {game_ids[g] for g in CFB_GAMES}
    assert {p.contest_line_id for p in picks} == {second_lines[p.game_id] for p in picks}
    assert all(p.created_at == at(LATER) for p in picks)
    byu = next(p for p in picks if p.game_id == game_ids["2026-w6-colo-byu"])
    assert byu.line == Decimal("-4.5")
    byu_model = {g.id: g.model for g in page(db_conn, contest_id, LATER).games}[byu.game_id]
    assert byu_model is not None
    assert byu.model_prob == pytest.approx(byu_model.cover_prob, abs=1e-12)
    # The first confirm's picks stay as they were (insert-only).
    assert contest_picks(db_conn, line_ids(first.json()).values()) == first_picks

    graded = model_top_n(db_conn, contest_id)
    assert len(graded) == 4
    assert {r.contest_line_id for r in graded} <= set(second_lines.values())
    source = {v: k for k, v in game_ids.items()}
    page_top = [source[g.id] for g in page(db_conn, contest_id, LATER).games if g.top_n]
    assert [source[r.game_id] for r in graded] == page_top


def test_a_game_with_an_fcs_team_gets_no_pick(
    api: TestClient, make_token: MakeToken, db_conn: Connection, contest_id: int
):
    """D-047: Furman (FCS) @ Clemson has a prediction, but no game with an FCS team is picked."""
    paste = _paste(("Furman", "Clemson", "+20", "-20"), ("Purdue", "Ohio State", "+27", "-27"))

    response = confirm(api, make_token, contest_id, paste)

    assert response.status_code == 200, response.text
    new_lines = line_ids(response.json())
    assert len(new_lines) == 2
    ids = dict(
        db_conn.execute(
            text(
                "SELECT source_id, id FROM games WHERE source = 'fixture'"
                " AND source_id IN ('2026-w6-fur-clem', '2026-w6-pur-osu')"
            )
        ).all()
    )
    picks = contest_picks(db_conn, new_lines.values())
    assert [p.game_id for p in picks] == [ids["2026-w6-pur-osu"]]


# AC-5


def test_unparseable_text_is_422(
    api: TestClient, make_token: MakeToken, db_conn: Connection, contest_id: int
):
    before = counts(db_conn)

    for route in ("preview", "confirm"):
        response = post(
            api,
            make_token,
            f"{contest_id}/import/{route}",
            {"text": "Leaderboard\nYou 3rd of 14\nNo games here", "period": 6},
        )
        assert response.status_code == 422, response.text
        assert response.json()["detail"]["code"] == "unparseable"
    assert counts(db_conn) == before


NO_TEAM = """Pick against the spread
Picks lock:
Sun, Oct 11, 2026, 8:20 PM
Friday, Oct 9
Nowhere State
Elsewhere Tech
Preview
Fri 8:00pm

Nowhere State
3-2
+10

Elsewhere Tech
4-1
-10

Over 55.5

Under 55.5
"""


def test_no_team_matched_is_the_no_match_response(
    api: TestClient, make_token: MakeToken, db_conn: Connection, contest_id: int
):
    before = counts(db_conn)

    response = preview(api, make_token, contest_id, NO_TEAM)

    assert response.status_code == 422, response.text
    detail = response.json()["detail"]
    assert detail["code"] == "no_match"
    assert [(r["away_name"], r["home_name"], r["spread_home"]) for r in detail["rows"]] == [
        ("Nowhere State", "Elsewhere Tech", -10)
    ]
    assert counts(db_conn) == before


def test_a_problem_row_is_returned_and_blocks_confirm(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
):
    map_hou_jax(api, make_token, contest_id, nfl_team)
    disagree = WEEK_6.replace("UNLV\n3-2\n+10", "UNLV\n3-2\n+9")
    no_line = disagree.replace("Purdue\n1-4\n+27\n", "Purdue\n1-4\n")
    assert no_line.count("\n") < disagree.count("\n") and disagree != WEEK_6
    before = counts(db_conn)

    body = preview(api, make_token, contest_id, no_line).json()

    assert body["counts"] == {"rows": 10, "matched": 8, "unmatched": 0, "problem": 2}
    unlv, purdue = body["rows"][0], body["rows"][1]
    assert (unlv["status"], unlv["problem"], unlv["spread_home"]) == (
        "problem", "lines disagree", None
    )  # fmt: skip
    assert (purdue["status"], purdue["problem"]) == ("problem", "no line")
    assert unlv["game_id"] == game_ids["2026-w6-unlv-bsu"]  # still placed, for the screen

    response = confirm(api, make_token, contest_id, no_line)

    assert response.status_code == 422, response.text
    detail = response.json()["detail"]
    assert detail["code"] == "unresolved"
    assert [(r["index"], r["problem"]) for r in detail["rows"]] == [
        (0, "lines disagree"), (1, "no line")
    ]  # fmt: skip
    assert counts(db_conn) == before


# The plan's decisions A and B, and the contest's owner


def test_a_name_without_an_alias_falls_back_to_school_or_nickname(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
):
    db_conn.execute(text("DELETE FROM team_aliases WHERE source = 'splash'"))
    before = counts(db_conn)

    body = preview(api, make_token, contest_id).json()

    assert body["counts"] == {"rows": 10, "matched": 9, "unmatched": 1, "problem": 0}
    for i, (row, (game, _)) in enumerate(zip(body["rows"], GAMES, strict=True)):
        if i != HOU_JAX:
            assert (row["game_id"], row["matched_by"]) == (game_ids[game], "name"), row
    assert counts(db_conn) == before  # the fallback saves nothing


def test_unmatched_names_come_with_the_days_likely_teams(
    api: TestClient, make_token: MakeToken, contest_id: int, nfl_team: Callable[[str], int]
):
    row = preview(api, make_token, contest_id).json()["rows"][HOU_JAX]

    hou, jax = row["unmatched"]
    assert hou["candidates"][0]["id"] == nfl_team("HOU")
    assert jax["candidates"][0]["id"] == nfl_team("JAX")
    for name in (hou, jax):
        assert 0 < len(name["candidates"]) <= contest_import.MAX_CANDIDATES


def test_confirming_twice_at_one_instant_is_409_and_keeps_the_first(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    nfl_team: Callable[[str], int],
):
    """Only a pinned clock gives two confirms one `captured_at`; the second must not 500."""
    map_hou_jax(api, make_token, contest_id, nfl_team)
    assert confirm(api, make_token, contest_id).status_code == 200
    before = counts(db_conn)

    again = confirm(api, make_token, contest_id)

    assert again.status_code == 409, again.text
    assert again.json()["detail"]["code"] == "already_captured"
    assert counts(db_conn) == before


class RecordingEngine:
    """Stands in for `main.engine()`: each `begin()` is a savepoint in `db_conn` that logs whether
    it committed or rolled back, so the real `main.connection` runs without touching the DB."""

    def __init__(self, conn: Connection, log: list[str]):
        self.conn, self.log = conn, log

    @contextmanager
    def begin(self) -> Iterator[Connection]:
        savepoint = self.conn.begin_nested()
        try:
            yield self.conn
        except BaseException:
            savepoint.rollback()
            self.log.append("rollback")
            raise
        savepoint.commit()
        self.log.append("commit")


def test_a_write_commits_before_its_response_and_a_refusal_rolls_back_whole(
    client: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    nfl_team: Callable[[str], int],
    monkeypatch: pytest.MonkeyPatch,
):
    from api import main

    log: list[str] = []
    monkeypatch.setenv("FIXTURE_NOW", CONTEST_NOW)
    monkeypatch.setattr(main, "engine", lambda: RecordingEngine(db_conn, log))

    async def app(scope: Any, receive: Any, send: Any) -> None:
        async def logged(message: Any) -> None:
            if message["type"] == "http.response.start":
                log.append(f"sent {message['status']}")
            await send(message)

        await main.app(scope, receive, logged)

    http = TestClient(app)

    def post_to(path: str, body: dict[str, Any], sub: str = "4242") -> int:
        log.clear()
        response = http.post(
            f"/api/py/contests/{path}", json=body, headers=headers(make_token, sub=sub)
        )
        return response.status_code

    mappings = {"mappings": [{"alias": "Hou Texans", "team_id": nfl_team("HOU")}]}
    assert post_to(f"{contest_id}/aliases", mappings) == 200
    assert log == ["commit", "sent 200"]  # committed before the client hears 200

    assert post_to(f"{contest_id}/import/confirm", {"text": WEEK_6, "period": 6}) == 422
    assert log == ["rollback", "sent 422"]  # "Jax" is still unmatched

    stranger = "31339"  # no users row, no contest: the upsert goes back with the 404
    assert post_to(f"{contest_id}/aliases", mappings, sub=stranger) == 404
    assert log == ["rollback", "sent 404"]
    assert (
        db_conn.execute(
            text("SELECT count(*) FROM users WHERE github_id = :g"), {"g": int(stranger)}
        ).scalar_one()
        == 0
    )


ROUTES = ("import/preview", "import/confirm", "aliases")


def test_every_import_route_is_401_without_a_token_before_any_connection(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    """AC-6: the JWT guard refuses before the request's connection is opened."""
    from api import main

    def no_connection() -> None:
        raise AssertionError("opened a database connection before checking the token")

    monkeypatch.setattr(main, "engine", no_connection)
    for route in ROUTES:
        response = client.post(f"/api/py/contests/1/{route}", json={"text": "x", "period": 6})
        assert response.status_code == 401, (route, response.text)
        assert response.json() == {"detail": "Not authenticated"}


def test_another_users_contest_is_404(
    api: TestClient, make_token: MakeToken, db_conn: Connection, contest_id: int
):
    before = counts(db_conn)

    for route in ("import/preview", "import/confirm"):
        response = post(
            api, make_token, f"{contest_id}/{route}", {"text": WEEK_6, "period": 6}, sub="777"
        )
        assert response.status_code == 404, response.text
    assert preview(api, make_token, contest_id + 10_000).status_code == 404
    assert counts(db_conn) == before


# TASK-079: the market and the model in the preview, and correcting an alias


def moved_tex(paste: str = WEEK_6) -> str:
    """The Week 6 paste with Texas @ Oklahoma moved from TEX -7 to TEX -6.5."""
    moved = paste.replace("Texas\n5-0\n-7\n", "Texas\n5-0\n-6.5\n")
    moved = moved.replace("Oklahoma\n4-1\n+7\n", "Oklahoma\n4-1\n+6.5\n")
    assert moved.count("6.5\n") >= 2 and moved != paste
    return moved


def test_preview_shows_each_games_market_and_marks_8_that_differ(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
):
    """AC-1: each matched row carries the market line the page shows for its game. The fixture's
    10 games give 8 that differ; a first paste matches 9 rows (no alias yet for "Hou Texans" and
    "Jax"), so it marks 7, and the 8th once those two names are mapped."""
    first = preview(api, make_token, contest_id).json()["rows"]
    assert first[HOU_JAX]["market_spread_home"] is None
    assert first[HOU_JAX]["differs"] is False
    assert sum(r["differs"] for r in first) == 7

    map_hou_jax(api, make_token, contest_id, nfl_team)
    rows = preview(api, make_token, contest_id).json()["rows"]

    shown = {g.id: g for g in page(db_conn, contest_id).games}
    for row in rows:
        game = shown[row["game_id"]]
        assert row["market_spread_home"] is not None
        assert row["market_spread_home"] == game.market_spread_home, row
        assert row["differs"] is (row["spread_home"] != row["market_spread_home"])
    by_source = {s: rows[i] for i, (s, _) in enumerate(GAMES)}
    assert {s for s, r in by_source.items() if not r["differs"]} == {
        "2026-w6-unlv-bsu",
        "2026-w6-kc-bal",
    }
    assert sum(r["differs"] for r in rows) == 8


def test_repaste_shows_the_models_cover_and_rank_before_and_after(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
):
    """AC-2: the moved game's cover % and rank on the current lines (the page's, before) and with
    the re-paste's lines (the page's once it is confirmed)."""
    map_hou_jax(api, make_token, contest_id, nfl_team)
    tex = game_ids["2026-w6-tex-ou"]
    before = {g.id: g for g in page(db_conn, contest_id).games}[tex]

    body = preview(api, make_token, contest_id, moved_tex()).json()

    [change] = body["changes"]
    moved = (change["game_id"], change["old_spread_home"], change["new_spread_home"])
    assert moved == (tex, 7, 6.5)
    assert before.model is not None
    assert change["was"] == {
        "rank": before.rank,
        "top_n": before.top_n,
        "cover_prob": before.model.cover_prob,
        "side": before.model.side,
        "no_model": False,
    }

    assert confirm(api, make_token, contest_id, moved_tex()).status_code == 200
    after = {g.id: g for g in page(db_conn, contest_id).games}[tex]
    assert after.contest_spread_home == 6.5 and after.model is not None
    assert change["now"] == {
        "rank": after.rank,
        "top_n": after.top_n,
        "cover_prob": after.model.cover_prob,
        "side": after.model.side,
        "no_model": False,
    }
    assert change["now"]["cover_prob"] != change["was"]["cover_prob"]  # the half point counts


def test_a_wrong_alias_is_corrected_and_the_next_paste_matches(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    game_ids: dict[str, int],
    nfl_team: Callable[[str], int],
):
    """AC-3: "Hou Texans" saved as Buffalo leaves its row with no game; the preview offers the name
    again with the day's teams, `replace` changes the alias to Houston, and the next paste matches
    the row to Houston @ Jacksonville. Without `replace` the 409 stands."""
    wrong = post(
        api,
        make_token,
        f"{contest_id}/aliases",
        {
            "mappings": [
                {"alias": "Hou Texans", "team_id": nfl_team("BUF")},
                {"alias": "Jax", "team_id": nfl_team("JAX")},
            ]
        },
    )
    assert wrong.status_code == 200, wrong.text

    rows = preview(api, make_token, contest_id).json()["rows"]
    row = rows[HOU_JAX]
    assert row["status"] == "no_game"
    assert row["away_team"]["id"] == nfl_team("BUF")
    assert [n["name"] for n in row["repick"]] == ["Hou Texans", "Jax"]
    assert nfl_team("HOU") in [t["id"] for t in row["repick"][0]["candidates"]]
    assert all(r["repick"] == [] for r in rows if r["status"] == "matched")

    houston = {"alias": "Hou Texans", "team_id": nfl_team("HOU")}
    still = post(api, make_token, f"{contest_id}/aliases", {"mappings": [houston]})
    assert still.status_code == 409, still.text
    _, aliases_before = counts(db_conn)

    fixed = post(
        api, make_token, f"{contest_id}/aliases", {"mappings": [houston | {"replace": True}]}
    )

    assert fixed.status_code == 200, fixed.text
    assert fixed.json()["aliases"] == [
        {"alias": "Hou Texans", "team_id": nfl_team("HOU"), "created": False, "replaced": True}
    ]
    stored = db_conn.execute(
        text("SELECT team_id FROM team_aliases WHERE source = 'splash' AND alias = 'Hou Texans'")
    ).scalar_one()
    assert stored == nfl_team("HOU")
    assert counts(db_conn)[1] == aliases_before  # the row changed; none was added

    row = preview(api, make_token, contest_id).json()["rows"][HOU_JAX]
    assert row["status"] == "matched"
    assert row["game_id"] == game_ids["2026-w6-hou-jax"]
    assert row["repick"] == []


class _Interleaved:
    """db_conn, with another request's alias correction landing just after save_aliases reads
    the stored aliases (the race a `replace` must not silently win)."""

    def __init__(self, conn: Connection, alias: str, team_id: int) -> None:
        self.conn, self.alias, self.team_id = conn, alias, team_id

    def execute(self, statement: Any, params: Any = None) -> Any:
        result = self.conn.execute(statement, params)
        if str(statement).startswith("SELECT alias, team_id FROM team_aliases"):
            rows = result.all()
            self.conn.execute(
                text("UPDATE team_aliases SET team_id = :t WHERE source = 'splash' AND alias = :a"),
                {"t": self.team_id, "a": self.alias},
            )
            return rows
        return result


def test_a_replace_raced_by_another_correction_is_409_and_keeps_theirs(
    api: TestClient,
    make_token: MakeToken,
    db_conn: Connection,
    contest_id: int,
    nfl_team: Callable[[str], int],
):
    """Schema review (TASK-079): a correction made by another request between the read and the
    UPDATE is a 409, as a raced insert is; the other request's team stays."""
    mapping = {"alias": "Hou Texans", "team_id": nfl_team("BUF")}
    saved = post(api, make_token, f"{contest_id}/aliases", {"mappings": [mapping]})
    assert saved.status_code == 200, saved.text
    body = contest_import.AliasesIn.model_validate(
        {"mappings": [{"alias": "Hou Texans", "team_id": nfl_team("HOU"), "replace": True}]}
    )
    conn = cast(Connection, _Interleaved(db_conn, "Hou Texans", nfl_team("NYJ")))

    with pytest.raises(HTTPException) as refused:
        contest_import.save_aliases(conn, contest_id, "4242", body)

    assert refused.value.status_code == 409
    detail = cast(dict[str, Any], refused.value.detail)
    assert detail["aliases"] == ["Hou Texans"]
    stored = db_conn.execute(
        text("SELECT team_id FROM team_aliases WHERE source = 'splash' AND alias = 'Hou Texans'")
    ).scalar_one()
    assert stored == nfl_team("NYJ")


def test_the_preview_reads_the_market_for_its_games_alone(
    db_conn: Connection, game_ids: dict[str, int]
):
    """Schema review (TASK-079): MARKET_SQL reads the games, their pulls and the books through
    index conditions on the games asked for, never a full scan (.claude/rules/database.md ›
    Views & queries)."""
    params = {"games": [game_ids["2026-w6-tex-ou"]], "now": at(CONTEST_NOW)}
    plan = m.explain(db_conn, str(contest_import.MARKET_SQL), params)
    for relation in ("games", "line_snapshots", "sportsbooks"):
        nodes = m.scans(plan, relation)
        assert nodes, relation
        for node in nodes:
            assert node["Node Type"] != "Seq Scan", (relation, node)


def _team(team_id: int, school: str, sport: str = "cfb") -> contest_import.Team:
    return contest_import.Team(team_id, sport, school, None, None, None)


def _game(
    game_id: int, away: contest_import.Team, home: contest_import.Team, neutral: bool = False
) -> contest_import.Game:
    saturday = date(2026, 10, 10)
    return contest_import.Game(game_id, away.sport_id, saturday, None, neutral, home, away)


def _paste(*blocks: tuple[str, str, str, str]) -> str:
    """A Saturday page with one block per (away, home, away line, home line)."""
    lines = ["Picks lock:", "Sun, Oct 11, 2026, 8:20 PM", "Saturday, Oct 10"]
    for away, home, away_line, home_line in blocks:
        lines += [away, home, "Preview", "Sat 3:30pm", away, "4-1", away_line]
        lines += [home, "3-2", home_line, "Over 50.5", "Under 50.5"]
    return "\n".join(lines)


def test_matching_turns_a_neutral_site_game_round_and_flags_ambiguity_and_repeats():
    texas, ou, buf_cfb, buf_nfl, kent, miami_oh, miami_fl = (
        _team(1, "Texas"), _team(2, "Oklahoma"), _team(3, "Buffalo"),
        _team(4, "Buffalo", "nfl"), _team(5, "Kent State"), _team(6, "Miami"), _team(7, "Miami"),
    )  # fmt: skip
    games = [
        _game(10, ou, texas, neutral=True),  # stored as Oklahoma @ Texas
        _game(11, kent, buf_cfb),
        _game(12, ou, miami_oh),
        _game(13, ou, miami_fl),
    ]
    names = contest_import.Names(
        aliases={},
        by_name={
            "Texas": [texas], "Oklahoma": [ou], "Kent State": [kent],
            "Buffalo": [buf_cfb, buf_nfl], "Miami": [miami_oh, miami_fl],
        },
    )  # fmt: skip
    parse = parse_splash(
        _paste(
            ("Texas", "Oklahoma", "-7", "+7"),  # written the other way round
            ("Kent State", "Buffalo", "+3", "-3"),  # "Buffalo" is two teams; one game pairs
            ("Oklahoma", "Miami", "+1", "-1"),  # two games pair
            ("Kent State", "Buffalo", "+3", "-3"),  # the same game again
        ),
        {},
    )

    rows = [m.out for m in contest_import.match_rows(parse, names, games)]

    assert [(r.status, r.game_id) for r in rows] == [
        ("matched", 10), ("matched", 11), ("ambiguous", None), ("duplicate", 11)
    ]  # fmt: skip
    assert rows[0].spread_home == -7  # Texas -7, and Texas is the stored home side
    assert rows[0].home_team is not None and rows[0].home_team.id == texas.id
    assert rows[0].swapped and not rows[1].swapped
    assert rows[1].spread_home == -3 and rows[1].matched_by == "name"


def test_a_write_upserts_the_user_by_github_id(db_conn: Connection):
    def users(github_id: int) -> int:
        return db_conn.execute(
            text("SELECT count(*) FROM users WHERE github_id = :g"), {"g": github_id}
        ).scalar_one()

    assert users(31337) == 0
    first = contest_import.upsert_user(db_conn, "31337")
    assert users(31337) == 1
    assert contest_import.upsert_user(db_conn, "31337") == first
    assert users(31337) == 1
    fixture_user = db_conn.execute(text("SELECT id FROM users WHERE github_id = 4242")).scalar_one()
    assert contest_import.upsert_user(db_conn, "4242") == fixture_user
