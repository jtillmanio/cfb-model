"""`engine seed fixture`: load python/db/seeds/fixture/ into the test DB only (D-089).

Refuses any target but TEST_DATABASE_URL (through the one guard) and refuses under LIVE=true.
Every reference row has source = 'fixture', so it can never collide with a real CFBD row. The
model registry has no source column; its rows are found by sport, market, name and version.
Re-seeding changes nothing: reference rows are upserted, line snapshots, ratings, predictions and
picks skip a key already stored, and a version or run that exists is reused. picks.json is written
by its generator, generate_picks.py, beside it (TASK-040), week6_filler.json, the Week 6 games
the design doesn't draw, by generate_filler.py (TASK-055), and week6_detail.json, every FBS team's
week-6 unit ratings and Game Detail's large instance, by generate_detail.py (TASK-090). nfl.json
is the contest slate's four NFL games, under `sport_id 'nfl'` (TASK-069). contest.json is the
user, the Splash work league, week 6's contest lines and entries, the standing and the `splash`
team aliases (TASK-070), and contest_history.json, weeks 1-5's lines, entries and the model's
contest picks with the two week-2 games they need, is written by generate_contest.py (TASK-067,
TASK-068).
"""

from __future__ import annotations

import json
import re
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import Connection, text

from db.config import refuse_if_live, repo_root, resolve_test_database_url
from db.session import make_engine
from engine.core.backtest_summary import BacktestSummary
from engine.core.contest_rules import ContestRules
from engine.core.spec import ModelSpec
from engine.publish.reference import (
    insert_line_snapshots,
    upsert_games,
    upsert_season,
    upsert_sportsbooks,
    upsert_team_seasons,
    upsert_teams,
    upsert_venues,
)

FIXTURE_DIR = repo_root() / "python" / "db" / "seeds" / "fixture"
SOURCE = "fixture"
SPORT = "cfb"
NFL = "nfl"
WEEK = 6
BOOK = "consensus"


class FixtureDrift(ValueError):
    """The test DB holds a fixture row the files no longer describe, which a re-seed can't fix."""


def _load(name: str) -> dict[str, Any]:
    return json.loads((FIXTURE_DIR / name).read_text(encoding="utf-8"))


def load_teams() -> dict[str, Any]:
    return _load("teams.json")


def _seed_teams(conn: Connection, data: dict[str, Any]) -> dict[str, int]:
    teams = data["teams"]
    ids = upsert_teams(
        conn,
        SPORT,
        SOURCE,
        [{k: t[k] for k in ("source_id", "school", "abbreviation", "color")} for t in teams],
    )
    upsert_team_seasons(
        conn,
        [
            {
                "team_id": ids[t["source_id"]],
                "season": data["season"],
                "conference": t["conference"],
                "division": t["division"],
            }
            for t in teams
        ],
    )
    return ids


def _upsert_games(
    conn: Connection,
    season: int,
    games: list[dict[str, Any]],
    team_ids: dict[str, int],
    venue_ids: dict[str, int],
    sport: str = SPORT,
) -> dict[str, int]:
    """Games of `season`; a game with no `week` is week 6's. Returns ids by source id."""
    return upsert_games(
        conn,
        sport,
        SOURCE,
        [
            {
                "source_id": g["source_id"],
                "season": season,
                "week": g.get("week", WEEK),
                "season_type": "regular",
                "game_date": date.fromisoformat(g["game_date"]),
                "kickoff_at": datetime.fromisoformat(g["kickoff_at"]),
                "neutral_site": g["neutral_site"],
                "conference_game": g["conference_game"],
                "venue_id": None if g.get("venue") is None else venue_ids[g["venue"]],
                "home_team_id": team_ids[g["home"]],
                "away_team_id": team_ids[g["away"]],
                "home_points": g["home_points"],
                "away_points": g["away_points"],
                "status": g["status"],
                "period": g.get("period"),
                "clock": g.get("clock"),
            }
            for g in games
        ],
    )


def _insert_lines(
    conn: Connection, games: list[dict[str, Any]], game_ids: dict[str, int], book_id: int
) -> int:
    """The games' line snapshots from the one fixture book. Returns how many were new."""
    return insert_line_snapshots(
        conn,
        SOURCE,
        [
            {
                "game_id": game_ids[g["source_id"]],
                "book_id": book_id,
                "kind": line["kind"],
                "captured_at": _ts(line["captured_at"]),
                "spread_home": line["spread_home"],
            }
            for g in games
            for line in g["lines"]
        ],
    )


def _seed_week(
    conn: Connection, data: dict[str, Any], team_ids: dict[str, int]
) -> tuple[dict[str, int], int, int]:
    """Week 6: the season row, the book, the venue, the slate games and their lines. Returns
    the game ids by source id, the number of new line snapshots and the book's id."""
    season = data["season"]
    upsert_season(
        conn,
        {
            "sport_id": SPORT,
            "year": season["year"],
            "source": SOURCE,
            "start_date": date.fromisoformat(season["start_date"]),
            "end_date": date.fromisoformat(season["end_date"]),
            "current_week": season["current_week"],
            "weeks": season["weeks"],
        },
    )
    book_id = upsert_sportsbooks(conn, SOURCE, data["sportsbooks"])[BOOK]
    venue_ids = upsert_venues(conn, SOURCE, data["venues"])
    # The next season's calendar alone (no games yet), so the off-season names it (TASK-062).
    coming = data["next_season"]
    upsert_season(
        conn,
        {
            "sport_id": SPORT,
            "year": coming["year"],
            "source": SOURCE,
            "start_date": date.fromisoformat(coming["start_date"]),
            "end_date": date.fromisoformat(coming["end_date"]),
            "current_week": coming["current_week"],
            "weeks": coming["weeks"],
        },
    )
    game_ids = _upsert_games(conn, season["year"], data["games"], team_ids, venue_ids)
    return game_ids, _insert_lines(conn, data["games"], game_ids, book_id), book_id


# A scheduled run starts just before 6:00 AM ET on the Sunday its week begins and finishes at
# 6:00, after the previous week's games and before the M4.5 fixture pick at Sun 6:10 AM.
RUN_STARTS_AFTER = timedelta(hours=5, minutes=55)
RUN_FINISHES_AFTER = timedelta(hours=6)


def _ts(value: str | None) -> datetime | None:
    return None if value is None else datetime.fromisoformat(value)


def _jsonb(value: Any) -> str | None:
    """A bind value for `CAST(:x AS jsonb)`: NULL stays SQL NULL, not JSON null."""
    return None if value is None else json.dumps(value)


def _seed_versions(conn: Connection, data: dict[str, Any]) -> dict[str, int]:
    """Versions in parent-first order; an existing one is reused, never changed."""
    ids: dict[str, int] = {}
    for v in data["versions"]:
        spec = ModelSpec.model_validate(v["spec"])  # refuse a spec the engine can't build
        key = {
            "sport": data["sport"],
            "market": data["market"],
            "name": data["name"],
            "version": v["version"],
        }
        conn.execute(
            text(
                "INSERT INTO model_versions (sport_id, market, name, version, description, spec,"
                " spec_schema_version, parent_version_id, created_by, status, created_at)"
                " VALUES (:sport, :market, :name, :version, :description, CAST(:spec AS jsonb),"
                " :schema, :parent, 'system', :status, :created_at)"
                " ON CONFLICT (sport_id, market, name, version) WHERE deleted_at IS NULL"
                " DO NOTHING"
            ),
            {
                **key,
                "description": v["description"],
                "spec": _jsonb(v["spec"]),
                "schema": spec.spec_schema_version,
                "parent": None if v["parent"] is None else ids[v["parent"]],
                "status": v["status"],
                "created_at": _ts(v["created_at"]),
            },
        )
        found = conn.execute(
            text(
                "SELECT id, spec FROM model_versions WHERE sport_id = :sport AND market = :market"
                " AND name = :name AND version = :version AND deleted_at IS NULL"
            ),
            key,
        ).one()
        if found.spec != v["spec"]:
            # A version is reused, never changed, so a test DB seeded from an older models.json
            # would keep the old spec without a word (TASK-055 changed v1.0's).
            raise FixtureDrift(
                f"the test DB's {data['name']} {v['version']} spec differs from models.json:"
                " rebuild the test DB (drop and recreate its schema, then db:migrate:test and"
                " db:seed)"
            )
        ids[v["version"]] = found.id
    return ids


def _seed_run(conn: Connection, version_id: int, run: dict[str, Any]) -> int:
    """The version's run of this type for this season and week, inserted if missing."""
    key = ("run_type", "season", "season_type", "week")
    found = conn.execute(
        text(
            "SELECT id FROM model_runs WHERE model_version_id = :version_id"
            " AND run_type = :run_type AND season IS NOT DISTINCT FROM CAST(:season AS int)"
            " AND season_type IS NOT DISTINCT FROM CAST(:season_type AS text)"
            " AND week IS NOT DISTINCT FROM CAST(:week AS int)"
        ),
        {"version_id": version_id, **{k: run[k] for k in key}},
    ).scalar_one_or_none()
    if found is not None:
        return found
    return conn.execute(
        text(
            "INSERT INTO model_runs (model_version_id, run_type, season, season_type, week,"
            " as_of, status, requested_at, started_at, finished_at, fitted_params, metrics)"
            " VALUES (:version_id, :run_type, :season, :season_type, :week, :as_of, :status,"
            " :requested_at,"
            " :started_at, :finished_at, CAST(:fitted_params AS jsonb), CAST(:metrics AS jsonb))"
            " RETURNING id"
        ),
        {
            "version_id": version_id,
            **run,
            "fitted_params": _jsonb(run["fitted_params"]),
            "metrics": _jsonb(run["metrics"]),
        },
    ).scalar_one()


def _week_starts(week_data: dict[str, Any]) -> dict[int, datetime]:
    return {
        w["week"]: datetime.fromisoformat(w["start"])
        for w in week_data["season"]["weeks"]
        if w["season_type"] == "regular"
    }


def _scheduled_run(
    conn: Connection, version_id: int, season: int, week: int, as_of: datetime
) -> tuple[int, datetime]:
    """The version's weekly run, entering `week`. Returns its id and finish time."""
    finished = as_of + RUN_FINISHES_AFTER
    run_id = _seed_run(
        conn,
        version_id,
        {
            "run_type": "scheduled",
            "season": season,
            "season_type": "regular",
            "week": week,
            "as_of": as_of,
            "status": "succeeded",
            "requested_at": as_of + RUN_STARTS_AFTER,
            "started_at": as_of + RUN_STARTS_AFTER,
            "finished_at": finished,
            "fitted_params": None,
            "metrics": None,
        },
    )
    return run_id, finished


INSERT_RATING = text(
    "INSERT INTO team_ratings (model_run_id, model_version_id, team_id, season, season_type,"
    " week, as_of, rating, off_rating, def_rating, components, prior_weight, created_at)"
    " VALUES (:run_id, :version_id, :team_id, :season, 'regular', :week, :as_of, :rating, :off,"
    " :def, CAST(:components AS jsonb), :prior_weight, :created_at) ON CONFLICT DO NOTHING"
)


Units = dict[str, dict[str, Any]]  # week6_detail.json's units by team


def _units(detail: dict[str, Any]) -> tuple[int, Units]:
    """The week whose units week6_detail.json holds, and each team's off, def and components."""
    return detail["week"], {u["team"]: u for u in detail["units"]}


def _unit_columns(units: tuple[int, Units], team: str, week: int) -> dict[str, Any]:
    """A rating's off_rating, def_rating and components: the detail file's, in its week only."""
    unit_week, by_team = units
    unit = by_team.get(team, {}) if week == unit_week else {}
    return {
        "off": unit.get("off"),
        "def": unit.get("def"),
        "components": _jsonb(unit.get("components")),
    }


def _check_units(
    conn: Connection, version_id: int, season: int, units: tuple[int, Units]
) -> None:
    """Ratings are reused, never changed, so a test DB seeded before TASK-090 would keep its
    week-6 ratings without components (or with other ones) without a word."""
    week, by_team = units
    stored = {
        r.source_id: (r.off_rating, r.def_rating, r.components)
        for r in conn.execute(
            text(
                "SELECT t.source_id, r.off_rating, r.def_rating, r.components"
                " FROM team_ratings r JOIN teams t ON t.id = r.team_id"
                " JOIN model_runs m ON m.id = r.model_run_id"
                " WHERE r.model_version_id = :v AND r.season = :season"
                " AND r.season_type = 'regular' AND r.week = :week"
                " AND m.run_type = 'scheduled' AND t.source = :source AND t.source_id = ANY(:teams)"
            ),
            {
                "v": version_id,
                "season": season,
                "week": week,
                "source": SOURCE,
                "teams": list(by_team),
            },
        )
    }
    expected = {t: (u["off"], u["def"], u["components"]) for t, u in by_team.items()}
    if stored != expected:
        raise FixtureDrift(
            "the test DB's week-6 unit ratings differ from week6_detail.json: rebuild the test DB"
            " (drop and recreate its schema, then db:migrate:test and db:seed)"
        )


def _check_drivers(
    conn: Connection, run_id: int, predictions: list[dict[str, Any]], game_ids: dict[str, int]
) -> None:
    """Predictions are reused, never changed: a test DB seeded before TASK-090 would keep the
    board's driver labels without a word."""
    for p in predictions:
        stored = conn.execute(
            text("SELECT drivers FROM predictions WHERE model_run_id = :r AND game_id = :g"),
            {"r": run_id, "g": game_ids[p["game"]]},
        ).scalar_one()
        if stored != p.get("drivers"):
            raise FixtureDrift(
                f"the test DB's drivers for {p['game']} differ from models.json: rebuild the test"
                " DB (drop and recreate its schema, then db:migrate:test and db:seed)"
            )


def _seed_models(
    conn: Connection,
    data: dict[str, Any],
    week_data: dict[str, Any],
    team_ids: dict[str, int],
    game_ids: dict[str, int],
    units: tuple[int, Units],
) -> tuple[int, int, dict[str, int]]:
    """The registry, its backtests, the weekly ratings (week 6's with week6_detail.json's units)
    and the week-6 predictions. Returns the number of new ratings and predictions, and the
    version ids by version."""
    version_ids = _seed_versions(conn, data)
    for b in data["backtests"]:
        if b["metrics"] is not None:
            BacktestSummary.model_validate(b["metrics"])  # refuse a shape the API can't read
        run_id = _seed_run(
            conn,
            version_ids[b["version"]],
            {
                "run_type": "backtest",
                "season": None,
                "season_type": None,
                "week": None,
                "as_of": None,
                "status": b["status"],
                "requested_at": _ts(b["requested_at"]),
                "started_at": _ts(b["started_at"]),
                "finished_at": _ts(b["finished_at"]),
                "fitted_params": b["fitted_params"],
                "metrics": b["metrics"],
            },
        )
        stored = conn.execute(
            text("SELECT metrics FROM model_runs WHERE id = :id"), {"id": run_id}
        ).scalar_one()
        if stored != b["metrics"]:
            # A run is reused, never changed, so a test DB seeded before TASK-084 would keep the
            # old hand-written metrics without a word.
            raise FixtureDrift(
                f"the test DB's {data['name']} {b['version']} backtest metrics differ from"
                " models.json: rebuild the test DB (drop and recreate its schema, then"
                " db:migrate:test and db:seed)"
            )

    starts = _week_starts(week_data)
    ratings = data["ratings"]
    version_id = version_ids[ratings["version"]]
    prior = next(
        b["fitted_params"]["prior_weight_by_week"]
        for b in data["backtests"]
        if b["version"] == ratings["version"]
    )
    rating_rows: list[dict[str, Any]] = []
    runs: dict[int, tuple[int, datetime]] = {}
    for i, week in enumerate(ratings["weeks"]):
        runs[week] = _scheduled_run(conn, version_id, ratings["season"], week, starts[week])
        run_id, finished = runs[week]
        for team, by_week in ratings["teams"].items():
            rating_rows.append(
                {
                    "run_id": run_id,
                    "version_id": version_id,
                    "team_id": team_ids[team],
                    "season": ratings["season"],
                    "week": week,
                    "as_of": starts[week],
                    "rating": by_week[i],
                    **_unit_columns(units, team, week),
                    "prior_weight": prior[str(week)],
                    "created_at": finished,
                }
            )
    new_ratings = conn.execute(INSERT_RATING, rating_rows).rowcount

    preds = data["predictions"]
    run_id, finished = runs[preds["week"]]
    new_predictions = conn.execute(
        text(
            "INSERT INTO predictions (model_run_id, model_version_id, game_id, created_at,"
            " pred_margin, pred_total, home_win_prob, margin_sd, drivers)"
            " VALUES (:run_id, :version_id, :game_id, :created_at, :pred_margin, :pred_total,"
            " :home_win_prob, :margin_sd, CAST(:drivers AS jsonb))"
            " ON CONFLICT (model_run_id, game_id) DO NOTHING"
        ),
        [
            {
                "run_id": run_id,
                "version_id": version_ids[preds["version"]],
                "game_id": game_ids[p["game"]],
                "created_at": finished,
                "pred_margin": p["pred_margin"],
                "pred_total": p.get("pred_total"),
                "home_win_prob": p["home_win_prob"],
                "margin_sd": preds["margin_sd"],
                "drivers": _jsonb(p.get("drivers")),
            }
            for p in preds["games"]
        ],
    ).rowcount
    _check_drivers(conn, run_id, preds["games"], game_ids)
    return new_ratings, new_predictions, version_ids


def _seed_picks(
    conn: Connection,
    data: dict[str, Any],
    week_data: dict[str, Any],
    team_ids: dict[str, int],
    game_ids: dict[str, int],
    book_id: int,
    version_id: int,
) -> tuple[int, int, int]:
    """picks.json: the weeks 1-5 games and the week-6 games the slate doesn't show, their lines
    and the version's predictions under its weekly runs, then every pick at the snapshot it was
    made at. Returns the number of new line snapshots, predictions and picks."""
    season = data["season"]
    game_ids = {**game_ids, **_upsert_games(conn, season, data["games"], team_ids, {})}
    new_lines = _insert_lines(conn, data["games"], game_ids, book_id)

    starts = _week_starts(week_data)
    runs = {
        week: _scheduled_run(conn, version_id, season, week, starts[week])
        for week in sorted({p["week"] for p in data["predictions"] + data["picks"]})
    }
    new_predictions = conn.execute(
        text(
            "INSERT INTO predictions (model_run_id, model_version_id, game_id, created_at,"
            " pred_margin, home_win_prob, margin_sd)"
            " VALUES (:run_id, :version_id, :game_id, :created_at, :pred_margin, :home_win_prob,"
            " :margin_sd) ON CONFLICT (model_run_id, game_id) DO NOTHING"
        ),
        [
            {
                "run_id": runs[p["week"]][0],
                "version_id": version_id,
                "game_id": game_ids[p["game"]],
                "created_at": runs[p["week"]][1],
                "pred_margin": p["pred_margin"],
                "home_win_prob": p["home_win_prob"],
                "margin_sd": data["margin_sd"],
            }
            for p in data["predictions"]
        ],
    ).rowcount

    picked = [game_ids[p["game"]] for p in data["picks"]]
    prediction_ids = {
        (r.model_run_id, r.game_id): r.id
        for r in conn.execute(
            text(
                "SELECT id, model_run_id, game_id FROM predictions"
                " WHERE model_version_id = :v AND game_id = ANY(:games)"
            ),
            {"v": version_id, "games": picked},
        )
    }
    snapshot_ids = {
        (r.game_id, r.captured_at): r.id
        for r in conn.execute(
            text(
                "SELECT id, game_id, captured_at FROM line_snapshots"
                " WHERE source = :source AND book_id = :book AND kind = 'snapshot'"
                " AND game_id = ANY(:games)"
            ),
            {"source": SOURCE, "book": book_id, "games": picked},
        )
    }
    rows = []
    for p in data["picks"]:
        game_id = game_ids[p["game"]]
        rows.append(
            {
                "prediction_id": prediction_ids[(runs[p["week"]][0], game_id)],
                "version_id": version_id,
                "game_id": game_id,
                "snapshot_id": snapshot_ids[(game_id, _ts(p["snapshot"]["captured_at"]))],
                **{
                    k: p[k]
                    for k in (
                        "market", "side", "line", "price", "model_prob", "edge_pts",
                        "expected_value", "tier", "stake_units",
                    )
                },  # fmt: skip
                "created_at": _ts(p["created_at"]),
            }
        )
    new_picks = conn.execute(
        text(
            "INSERT INTO picks (prediction_id, model_version_id, game_id, line_snapshot_id,"
            " market, side, line, price, model_prob, edge_pts, expected_value, tier,"
            " stake_units, created_at)"
            " VALUES (:prediction_id, :version_id, :game_id, :snapshot_id, :market, :side, :line,"
            " :price, :model_prob, :edge_pts, :expected_value, :tier, :stake_units, :created_at)"
            " ON CONFLICT (prediction_id, market, line_snapshot_id) DO NOTHING"
        ),
        rows,
    ).rowcount
    return new_lines, new_predictions, new_picks


def _seed_filler(
    conn: Connection,
    data: dict[str, Any],
    models: dict[str, Any],
    week_data: dict[str, Any],
    team_ids: dict[str, int],
    book_id: int,
    version_id: int,
    units: tuple[int, Units],
) -> tuple[int, int, int]:
    """week6_filler.json: its new teams, their ratings under the version's weekly runs (week 6's
    with week6_detail.json's units), the games, their lines and the week's predictions under the
    week's run (TASK-055). Returns the number of new ratings, line snapshots and predictions."""
    season = data["season"]
    team_ids = {**team_ids, **_seed_teams(conn, data)}
    starts = _week_starts(week_data)
    prior = next(
        b["fitted_params"]["prior_weight_by_week"]
        for b in models["backtests"]
        if b["version"] == data["version"]
    )
    weeks = models["ratings"]["weeks"]
    runs = {w: _scheduled_run(conn, version_id, season, w, starts[w]) for w in weeks}
    new_ratings = conn.execute(
        INSERT_RATING,
        [
            {
                "run_id": runs[w][0],
                "version_id": version_id,
                "team_id": team_ids[r["team"]],
                "season": season,
                "week": w,
                "as_of": starts[w],
                "rating": r["by_week"][i],
                **_unit_columns(units, r["team"], w),
                "prior_weight": prior[str(w)],
                "created_at": runs[w][1],
            }
            for r in data["ratings"]
            for i, w in enumerate(weeks)
        ],
    ).rowcount

    game_ids = _upsert_games(conn, season, data["games"], team_ids, {})
    new_lines = _insert_lines(conn, data["games"], game_ids, book_id)
    run_id, finished = runs[data["week"]]
    new_predictions = conn.execute(
        text(
            "INSERT INTO predictions (model_run_id, model_version_id, game_id, created_at,"
            " pred_margin, home_win_prob, margin_sd)"
            " VALUES (:run_id, :version_id, :game_id, :created_at, :pred_margin, :home_win_prob,"
            " :margin_sd) ON CONFLICT (model_run_id, game_id) DO NOTHING"
        ),
        [
            {
                "run_id": run_id,
                "version_id": version_id,
                "game_id": game_ids[p["game"]],
                "created_at": finished,
                "pred_margin": p["pred_margin"],
                "home_win_prob": p["home_win_prob"],
                "margin_sd": models["predictions"]["margin_sd"],
            }
            for p in data["predictions"]
        ],
    ).rowcount
    return new_ratings, new_lines, new_predictions


def _seed_history(
    conn: Connection, detail: dict[str, Any], book_id: int, version_id: int
) -> tuple[int, int]:
    """week6_detail.json's histories (TASK-090): more pulls for a week-6 game already seeded, and
    the version's re-evaluated picks at them, each on the game's week-6 prediction. Returns the
    number of new line snapshots and picks."""
    games = {
        r.source_id: r.id
        for r in conn.execute(
            text(
                "SELECT id, source_id FROM games"
                " WHERE sport_id = :sport AND source = :s AND source_id = ANY(:ids)"
            ),
            {"sport": SPORT, "s": SOURCE, "ids": [h["game"] for h in detail["history"]]},
        )
    }
    new_lines = _insert_lines(
        conn,
        [
            {
                "source_id": h["game"],
                "lines": [{"kind": "snapshot", **s} for s in h["snapshots"]],
            }
            for h in detail["history"]
        ],
        games,
        book_id,
    )
    rows = []
    for h in detail["history"]:
        game_id = games[h["game"]]
        prediction_id = conn.execute(
            text(
                "SELECT p.id FROM predictions p JOIN model_runs r ON r.id = p.model_run_id"
                " WHERE p.model_version_id = :v AND p.game_id = :g AND r.run_type = 'scheduled'"
            ),
            {"v": version_id, "g": game_id},
        ).scalar_one()
        snapshot_ids = {
            r.captured_at: r.id
            for r in conn.execute(
                text(
                    "SELECT id, captured_at FROM line_snapshots WHERE source = :s AND book_id = :b"
                    " AND kind = 'snapshot' AND game_id = :g"
                ),
                {"s": SOURCE, "b": book_id, "g": game_id},
            )
        }
        for p in h["picks"]:
            rows.append(
                {
                    "prediction_id": prediction_id,
                    "version_id": version_id,
                    "game_id": game_id,
                    "snapshot_id": snapshot_ids[_ts(p["snapshot"])],
                    **{
                        k: p[k]
                        for k in (
                            "market", "side", "line", "price", "model_prob", "edge_pts",
                            "expected_value", "tier", "stake_units",
                        )
                    },  # fmt: skip
                    "created_at": _ts(p["created_at"]),
                }
            )
    new_picks = conn.execute(
        text(
            "INSERT INTO picks (prediction_id, model_version_id, game_id, line_snapshot_id,"
            " market, side, line, price, model_prob, edge_pts, expected_value, tier,"
            " stake_units, created_at)"
            " VALUES (:prediction_id, :version_id, :game_id, :snapshot_id, :market, :side, :line,"
            " :price, :model_prob, :edge_pts, :expected_value, :tier, :stake_units, :created_at)"
            " ON CONFLICT (prediction_id, market, line_snapshot_id) DO NOTHING"
        ),
        rows,
    ).rowcount
    return new_lines, new_picks


def _seed_nfl(conn: Connection, data: dict[str, Any], book_id: int) -> tuple[int, int]:
    """nfl.json: the NFL teams, the contest slate's NFL games and their lines from the fixture
    book. NFL teams have no team season (no conference). Returns the number of games and new
    line snapshots."""
    team_ids = upsert_teams(
        conn,
        NFL,
        SOURCE,
        [
            {k: t[k] for k in ("source_id", "school", "mascot", "abbreviation", "color")}
            for t in data["teams"]
        ],
    )
    game_ids = _upsert_games(conn, data["season"], data["games"], team_ids, {}, NFL)
    return len(game_ids), _insert_lines(conn, data["games"], game_ids, book_id)


def _seed_contest(
    conn: Connection, data: dict[str, Any], history: dict[str, Any]
) -> dict[str, int]:
    """contest.json and contest_history.json: the allowlisted user, the Splash work league, its
    contest lines and your entries for weeks 1-6, and your standing (TASK-067). The user is
    upserted by GitHub id and the contest reused by user and name; lines and entries skip a key
    already stored, and a standing is inserted only when the contest has none for its period.
    Returns the number of new lines, entries and standings."""
    user_id = conn.execute(
        text(
            "INSERT INTO users (github_id) VALUES (:github_id)"
            " ON CONFLICT (github_id) DO UPDATE SET github_id = EXCLUDED.github_id RETURNING id"
        ),
        data["user"],
    ).scalar_one()
    contest = data["contest"]
    rules = ContestRules.model_validate(contest["rules"])  # refuse rules the engine can't read
    conn.execute(
        text(
            "INSERT INTO contests (user_id, name, platform, season, rules)"
            " VALUES (:user_id, :name, :platform, :season, CAST(:rules AS jsonb))"
            " ON CONFLICT (user_id, name) WHERE deleted_at IS NULL DO NOTHING"
        ),
        {**contest, "user_id": user_id, "rules": rules.model_dump_json()},
    )
    contest_id = conn.execute(
        text(
            "SELECT id FROM contests WHERE user_id = :u AND name = :name AND deleted_at IS NULL"
        ),
        {"u": user_id, "name": contest["name"]},
    ).scalar_one()

    lines = history["lines"] + data["lines"]
    entries = history["entries"] + data["entries"]
    game_ids = {
        r.source_id: r.id
        for r in conn.execute(
            text("SELECT id, source_id FROM games WHERE source = :s AND source_id = ANY(:ids)"),
            {"s": SOURCE, "ids": sorted({x["game"] for x in lines + entries})},
        )
    }
    new_lines = conn.execute(
        text(
            "INSERT INTO contest_lines (contest_id, period, game_id, spread_home, captured_at,"
            " source) VALUES (:contest_id, :period, :game_id, :spread_home, :captured_at, :source)"
            " ON CONFLICT (contest_id, game_id, captured_at) DO NOTHING"
        ),
        [
            {
                "contest_id": contest_id,
                "period": x["period"],
                "game_id": game_ids[x["game"]],
                "spread_home": x["spread_home"],
                "captured_at": _ts(x["captured_at"]),
                "source": SOURCE,
            }
            for x in lines
        ],
    ).rowcount

    # Each entry is at its game's newest contest line captured before it was made.
    line_ids = conn.execute(
        text(
            "SELECT id, game_id, captured_at FROM contest_lines WHERE contest_id = :c"
            " ORDER BY captured_at"
        ),
        {"c": contest_id},
    ).all()
    rows = []
    for x in entries:
        game_id, made = game_ids[x["game"]], _ts(x["created_at"])
        assert made is not None
        line_id = [r.id for r in line_ids if r.game_id == game_id and r.captured_at < made][-1]
        rows.append(
            {
                "user_id": user_id,
                "contest_id": contest_id,
                "game_id": game_id,
                "line_id": line_id,
                "side": x["side"],
                "created_at": made,
            }
        )
    new_entries = conn.execute(
        text(
            "INSERT INTO contest_entries (user_id, contest_id, game_id, contest_line_id, side,"
            " created_at) VALUES (:user_id, :contest_id, :game_id, :line_id, :side, :created_at)"
            " ON CONFLICT (user_id, contest_id, game_id) WHERE deleted_at IS NULL DO NOTHING"
        ),
        rows,
    ).rowcount

    new_standings = 0
    for s in data["standings"]:
        new_standings += conn.execute(
            text(
                "INSERT INTO contest_standings (contest_id, period, position, field_size,"
                " points_behind_leader, note, entered_at)"
                " SELECT :c, :period, :position, :field_size, :points_behind_leader, :note,"
                " :entered_at"
                " WHERE NOT EXISTS ("
                " SELECT 1 FROM contest_standings WHERE contest_id = :c AND period = :period)"
            ),
            {**s, "c": contest_id, "entered_at": _ts(s["entered_at"])},
        ).rowcount
    return {"lines": new_lines, "entries": new_entries, "standings": new_standings}


def _seed_aliases(conn: Connection, data: dict[str, Any]) -> int:
    """contest.json's `splash` team aliases (TASK-070): each names a fixture team by its sport and
    source id. An alias already stored is skipped. Returns the number of new aliases."""
    new = 0
    for a in data["aliases"]:
        new += conn.execute(
            text(
                "INSERT INTO team_aliases (team_id, source, alias)"
                " SELECT t.id, 'splash', :alias FROM teams t"
                " WHERE t.sport_id = :sport AND t.source = :source AND t.source_id = :team"
                " ON CONFLICT (source, alias) DO NOTHING"
            ),
            {"alias": a["alias"], "sport": a["sport"], "team": a["team"], "source": SOURCE},
        ).rowcount
    return new


def _seed_contest_games(
    conn: Connection,
    history: dict[str, Any],
    picks: dict[str, Any],
    week_data: dict[str, Any],
    team_ids: dict[str, int],
    book_id: int,
    version_id: int,
) -> tuple[int, int]:
    """contest_history.json's own games (the two week-2 games its slates need, TASK-068), their
    lines and v1.0's predictions under the week's run, as picks.json's. Returns the number of new
    line snapshots and predictions."""
    season = picks["season"]
    game_ids = _upsert_games(conn, season, history["games"], team_ids, {})
    new_lines = _insert_lines(conn, history["games"], game_ids, book_id)
    starts = _week_starts(week_data)
    new_predictions = 0
    for p in history["predictions"]:
        run_id, finished = _scheduled_run(conn, version_id, season, p["week"], starts[p["week"]])
        new_predictions += conn.execute(
            text(
                "INSERT INTO predictions (model_run_id, model_version_id, game_id, created_at,"
                " pred_margin, home_win_prob, margin_sd)"
                " VALUES (:run_id, :version_id, :game_id, :created_at, :pred_margin,"
                " :home_win_prob, :margin_sd) ON CONFLICT (model_run_id, game_id) DO NOTHING"
            ),
            {
                "run_id": run_id,
                "version_id": version_id,
                "game_id": game_ids[p["game"]],
                "created_at": finished,
                "pred_margin": p["pred_margin"],
                "home_win_prob": p["home_win_prob"],
                "margin_sd": picks["margin_sd"],
            },
        ).rowcount
    return new_lines, new_predictions


def _seed_contest_picks(
    conn: Connection,
    data: dict[str, Any],
    history: dict[str, Any],
    week_data: dict[str, Any],
    season: int,
    version_id: int,
) -> int:
    """The model's weeks 1-5 contest picks (TASK-068): each at its game's newest contest line
    captured before it was made, on the prediction of the week's v1.0 run, with no price.
    Returns the number of new picks."""
    contest_id = conn.execute(
        text(
            "SELECT c.id FROM contests c JOIN users u ON u.id = c.user_id"
            " WHERE u.github_id = :github_id AND c.name = :name AND c.deleted_at IS NULL"
        ),
        {"github_id": data["user"]["github_id"], "name": data["contest"]["name"]},
    ).scalar_one()
    starts = _week_starts(week_data)
    runs = {
        p["period"]: _scheduled_run(conn, version_id, season, p["period"], starts[p["period"]])[0]
        for p in history["model_picks"]
    }
    lines = conn.execute(
        text(
            "SELECT l.id, l.game_id, l.captured_at, g.source_id FROM contest_lines l"
            " JOIN games g ON g.id = l.game_id WHERE l.contest_id = :c ORDER BY l.captured_at"
        ),
        {"c": contest_id},
    ).all()
    game_ids = {r.source_id: r.game_id for r in lines}
    prediction_ids = {
        (r.model_run_id, r.game_id): r.id
        for r in conn.execute(
            text(
                "SELECT id, model_run_id, game_id FROM predictions"
                " WHERE model_version_id = :v AND game_id = ANY(:games)"
            ),
            {"v": version_id, "games": list(game_ids.values())},
        )
    }
    rows = []
    for p in history["model_picks"]:
        game_id, made = game_ids[p["game"]], _ts(p["created_at"])
        assert made is not None
        line = [r for r in lines if r.game_id == game_id and r.captured_at < made][-1]
        rows.append(
            {
                "prediction_id": prediction_ids[(runs[p["period"]], game_id)],
                "version_id": version_id,
                "game_id": game_id,
                "line_id": line.id,
                **{k: p[k] for k in ("side", "model_prob", "edge_pts", "expected_value")},
                "created_at": made,
            }
        )
    return conn.execute(
        text(
            "INSERT INTO picks (prediction_id, model_version_id, game_id, contest_line_id, market,"
            " side, line, price, model_prob, edge_pts, expected_value, tier, stake_units,"
            " created_at)"
            " SELECT :prediction_id, :version_id, :game_id, l.id, 'spread', :side, l.spread_home,"
            " NULL, :model_prob, :edge_pts, :expected_value, NULL, 1.0, :created_at"
            " FROM contest_lines l WHERE l.id = :line_id"
            " ON CONFLICT (prediction_id, market, contest_line_id) DO NOTHING"
        ),
        rows,
    ).rowcount


def seed_fixture() -> None:
    refuse_if_live("seed the fixture")
    url = resolve_test_database_url()
    teams = load_teams()
    week = _load("week6.json")
    models = _load("models.json")
    picks = _load("picks.json")
    filler = _load("week6_filler.json")
    detail = _load("week6_detail.json")
    units = _units(detail)
    nfl = _load("nfl.json")
    with make_engine(url).begin() as conn:
        team_ids = _seed_teams(conn, teams)
        game_ids, lines, book_id = _seed_week(conn, week, team_ids)
        ratings, predictions, version_ids = _seed_models(
            conn, models, week, team_ids, game_ids, units
        )
        more_lines, more_predictions, new_picks = _seed_picks(
            conn, picks, week, team_ids, game_ids, book_id, version_ids[picks["version"]]
        )
        filler_ratings, filler_lines, filler_predictions = _seed_filler(
            conn, filler, models, week, team_ids, book_id, version_ids[filler["version"]], units
        )
        _check_units(conn, version_ids[detail["version"]], models["ratings"]["season"], units)
        history_lines, history_picks = _seed_history(
            conn, detail, book_id, version_ids[detail["version"]]
        )
        new_picks += history_picks
        filler_lines += history_lines
        nfl_games, nfl_lines = _seed_nfl(conn, nfl, book_id)
        contest_data, history = _load("contest.json"), _load("contest_history.json")
        v1 = version_ids[picks["version"]]
        contest_lines, contest_predictions = _seed_contest_games(
            conn, history, picks, week, team_ids, book_id, v1
        )
        contest = _seed_contest(conn, contest_data, history)
        aliases = _seed_aliases(conn, contest_data)
        contest_picks = _seed_contest_picks(conn, contest_data, history, week, picks["season"], v1)
    print(
        f"Seeded {len(teams['teams']) + len(filler['teams'])} fixture teams for"
        f" {teams['season']}, {len(week['games']) + len(picks['games']) + len(filler['games'])}"
        f" + {len(history['games'])} games and"
        f" {lines + more_lines + filler_lines + contest_lines} new line snapshots,"
        f" {len(models['versions'])} model versions, {ratings + filler_ratings} new ratings,"
        f" {predictions + more_predictions + filler_predictions + contest_predictions}"
        f" new predictions and {new_picks} new picks into the test DB; {len(nfl['teams'])} NFL"
        f" teams, {nfl_games} NFL games and {nfl_lines} new NFL line snapshots;"
        f" {contest['lines']} new contest lines, {contest['entries']} new entries,"
        f" {contest['standings']} new standings, {contest_picks} new model contest picks and"
        f" {aliases} new splash team aliases."
    )


# e2e's paste journey (TASK-072, D-175). Journey 3 pastes Week 6 into a contest with no lines and
# maps "Hou Texans" and "Jax", but contest_lines refuse DELETE and a mapped alias stays, so a
# second run against the same test DB would find the week confirmed and every name matched. Each
# run (and each Playwright project, which run in parallel) gets its own contest instead, on its own
# platform: aliases are keyed by the contest's platform, so the shared `splash` rows are never
# written, and the platform's aliases are reset to the `splash` ones but the two the journey maps.

PASTE_JOURNEY_MAPS = ("Hou Texans", "Jax")
_PROJECT = re.compile(r"[a-z]+")


def reset_paste_journey(conn: Connection, project: str) -> int:
    """Soft-delete the fixture user's live "Paste journey (<project>)" contest, insert a fresh one
    with the Splash work league's rules on platform `splash-e2e-<project>`, and reset that
    platform's aliases. Returns the new contest's id."""
    if not _PROJECT.fullmatch(project):
        raise ValueError(f"project must be lowercase letters, not {project!r}")
    data = _load("contest.json")
    name, platform = f"Paste journey ({project})", f"splash-e2e-{project}"
    rules = ContestRules.model_validate(data["contest"]["rules"])
    user_id = conn.execute(
        text("SELECT id FROM users WHERE github_id = :g"), {"g": data["user"]["github_id"]}
    ).scalar_one()  # seeded by `engine seed fixture`, which e2e runs after
    conn.execute(
        text(
            "UPDATE contests SET deleted_at = now()"
            " WHERE user_id = :u AND name = :n AND deleted_at IS NULL"
        ),
        {"u": user_id, "n": name},
    )
    contest_id = conn.execute(
        text(
            "INSERT INTO contests (user_id, name, platform, season, rules)"
            " VALUES (:u, :n, :p, :season, CAST(:rules AS jsonb)) RETURNING id"
        ),
        {
            "u": user_id,
            "n": name,
            "p": platform,
            "season": data["contest"]["season"],
            "rules": rules.model_dump_json(),
        },
    ).scalar_one()
    # Only the two names the journey maps are removed (schema review R1: no reload of the rest);
    # the other `splash` aliases are copied once and kept.
    params = {"p": platform, "maps": list(PASTE_JOURNEY_MAPS)}
    conn.execute(text("DELETE FROM team_aliases WHERE source = :p AND alias = ANY(:maps)"), params)
    conn.execute(
        text(
            "INSERT INTO team_aliases (team_id, source, alias)"
            " SELECT team_id, :p, alias FROM team_aliases"
            " WHERE source = 'splash' AND alias <> ALL(:maps)"
            " ON CONFLICT (source, alias) DO NOTHING"
        ),
        params,
    )
    return contest_id


def paste_journey(project: str) -> None:
    """`engine seed paste-journey --project <name>`: prints `{"contest_id": n}` for the spec."""
    refuse_if_live("reset the paste journey")
    with make_engine(resolve_test_database_url()).begin() as conn:
        contest_id = reset_paste_journey(conn, project)
    print(json.dumps({"contest_id": contest_id}))


# e2e's pick journey (TASK-073). Journey 4 adds and removes picks and enters a standing, and a
# contest's entries and standings are the owner's data, so the default Splash work league is read
# only. Each run (and each Playwright project) gets its own contest instead: the work league's
# rules and Week 6 lines (the same games, spreads and capture times), with no entries or standings.


def reset_pick_journey(conn: Connection, project: str) -> int:
    """Soft-delete the fixture user's live "Pick journey (<project>)" contest and insert a fresh
    one with the Splash work league's rules and Week 6 contest lines. Returns its id."""
    if not _PROJECT.fullmatch(project):
        raise ValueError(f"project must be lowercase letters, not {project!r}")
    data = _load("contest.json")
    name = f"Pick journey ({project})"
    rules = ContestRules.model_validate(data["contest"]["rules"])
    user_id = conn.execute(
        text("SELECT id FROM users WHERE github_id = :g"), {"g": data["user"]["github_id"]}
    ).scalar_one()  # seeded by `engine seed fixture`, which e2e runs after
    work_id = conn.execute(
        text("SELECT id FROM contests WHERE user_id = :u AND name = :n AND deleted_at IS NULL"),
        {"u": user_id, "n": data["contest"]["name"]},
    ).scalar_one()
    conn.execute(
        text(
            "UPDATE contests SET deleted_at = now()"
            " WHERE user_id = :u AND name = :n AND deleted_at IS NULL"
        ),
        {"u": user_id, "n": name},
    )
    contest_id = conn.execute(
        text(
            "INSERT INTO contests (user_id, name, platform, season, rules)"
            " VALUES (:u, :n, :p, :season, CAST(:rules AS jsonb)) RETURNING id"
        ),
        {
            "u": user_id,
            "n": name,
            "p": f"splash-e2e-pick-{project}",
            "season": data["contest"]["season"],
            "rules": rules.model_dump_json(),
        },
    ).scalar_one()
    conn.execute(
        text(
            "INSERT INTO contest_lines"
            " (contest_id, period, game_id, spread_home, captured_at, source)"
            " SELECT :new, period, game_id, spread_home, captured_at, source FROM contest_lines"
            " WHERE contest_id = :work AND period = :period"
        ),
        {"new": contest_id, "work": work_id, "period": WEEK},
    )
    return contest_id


def pick_journey(project: str) -> None:
    """`engine seed pick-journey --project <name>`: prints `{"contest_id": n}` for the spec."""
    refuse_if_live("reset the pick journey")
    with make_engine(resolve_test_database_url()).begin() as conn:
        contest_id = reset_pick_journey(conn, project)
    print(json.dumps({"contest_id": contest_id}))
