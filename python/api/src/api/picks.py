"""Picks (TASK-085, S-07): the week's market picks with how each has moved since it was made, the
earlier weeks of the season with their results, the season's record, and the week's best lines,
plus the shell block. One wave of `QUERIES` (docs/02-architecture.md › Non-functional
requirements: ≤ 6).

- **Week:** `/slate`'s: the one asked for, else the coming week (D-150); with neither (the
  off-season) no current week.
- **This week** is `/slate`'s games, lines and rules statements as they are, so each pick's line
  now, CLV and edge and cover now are the numbers This Week shows for the game. Edge and cover
  are for the side picked, at the line picked at (the stored pick) and against the current line
  (`/slate`'s model, turned to the pick's side). `clv` is against the close once the game has
  one by the API's clock, else None and `clv_so_far` is against the current line (D-140's sign).
  Sorted by tier (A, B, C, none), then edge now, largest first, then the cutoff.
- **Past weeks:** every earlier week of the season with a current market pick, newest first, each
  pick at the line it was made at with its close, CLV, score, result and units (`pick_outcomes`),
  sorted by tier, then edge at the pick. A team's rank isn't read for them (None).
- **Weeks:** the season's weeks with a game, for the week control (TASK-093): `/slate`'s rule
  (week 0 left out), read on the record statement to keep the wave at 6 queries.
- **Records:** `model_record`: a week's is its `week` row, plus its picks live and still to play;
  the season's is the newest week's `to_date` row, read as the shell reads it (`win_pct` and
  `roi_pct` 0–100), whichever week is asked.
- **Best lines:** `/slate`'s for the week (best_lines.py, `slate.best_from`).
- **One clock,** as `/slate`: no pick made after the API's clock. `model_record` reads none, so
  under a fixture time a pick stamped after it would count in a week's record (D-174's caveat).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel
from sqlalchemy import Connection, Row, text

from . import shell, slate
from .shell import ShellOut
from .slate import BestLinesOut, SeasonType, SlateGameOut, SlateTeamOut, SlateWeekOut, Week
from .wave import Query

Side = Literal["home", "away"]
Tier = Literal["A", "B", "C"]
QUERIES = ("shell", "games", "lines", "rules", "picks", "record")


class PickGameOut(BaseModel):
    id: int
    kickoff_at: datetime | None  # None: TBA
    game_date: date
    status: Literal["scheduled", "in_progress", "final", "canceled", "postponed"]
    neutral_site: bool
    away: SlateTeamOut
    home: SlateTeamOut
    away_points: int | None
    home_points: int | None
    period: int | None  # in progress only, as /slate's (D-178)
    clock: str | None


class PickOut(BaseModel):
    game: PickGameOut
    side: Side
    tier: Tier | None
    line: float  # spread_home picked at
    price: int
    picked_at: datetime
    current_spread_home: float | None  # this week: /slate's current line; past weeks: the close
    closing_spread_home: float | None  # once the game has started by the API's clock
    clv: float | None  # against the close, None until it exists
    clv_so_far: float | None  # against the current line: the "so far" figure before kickoff
    edge_at_pick: float  # points for `side` at the line picked at (the stored pick)
    cover_at_pick: float  # P(side covers) at the pick, as displayed then
    edge_now: float | None  # points for `side` against the current line (this week only)
    cover_now: float | None  # P(side covers the current line), as displayed (this week only)
    result: Literal["won", "lost", "push", "pending", "void"]
    units: float | None  # None while pending


class PicksRecordOut(BaseModel):
    wins: int
    losses: int
    pushes: int
    voids: int
    win_pct: float | None  # 0–100, pushes and voids out
    units: float
    roi_pct: float | None  # 0–100
    avg_clv: float | None


class PicksWeekRecordOut(PicksRecordOut):
    live: int  # picks whose game is in progress
    to_play: int  # picks whose game hasn't kicked off


class PicksWeekOut(BaseModel):
    season: int
    season_type: SeasonType
    week: int
    record: PicksWeekRecordOut
    picks: list[PickOut]


class PicksOut(BaseModel):
    season: int | None
    season_type: SeasonType | None
    week: int | None
    offseason: bool  # no week asked for and none to come
    weeks: list[SlateWeekOut]  # the season's weeks with games, oldest first; week 0 left out
    season_record: PicksRecordOut | None  # the season to date; None before its first pick
    current: PicksWeekOut | None  # None: the off-season
    past_weeks: list[PicksWeekOut]  # the season's earlier weeks with picks, newest first
    best_lines: BestLinesOut
    shell: ShellOut


def _team_columns(side: str, team: str, season: str) -> str:
    return (
        f"{team}.id AS {side}_id, {team}.school AS {side}_school,"
        f" {team}.abbreviation AS {side}_abbreviation, {team}.color AS {side}_color,"
        f" {team}.logo_url AS {side}_logo_url, {season}.division AS {side}_division,"
        f" {season}.conference AS {side}_conference, NULL::integer AS {side}_rank"
    )


# The season's games up to the week: the regular season before the postseason. Week 0 is in:
# its picks count in the season's record, so its week is one of the earlier weeks (the route
# can't ask for it, as `/slate`'s can't, but week 1's past weeks list it).
_UP_TO_WEEK = """g.sport_id = :sport
        AND g.season = (SELECT season FROM slate_week)
        AND g.season_type IN ('regular', 'postseason')
        AND (g.season_type = 'postseason', g.week) <= (
            (SELECT season_type FROM slate_week) = 'postseason', (SELECT week FROM slate_week)
        )"""

# The shown version's current market picks on the season's games through the week, by the clock
# (as slate.PICKS_SQL: a pick made after it hides itself and the one it replaced). The columns are
# slate.PICKS_SQL's, so `/slate`'s pick reading takes this week's rows as they are.
PICKS_SQL = text(
    f"""{slate._PREFIX}
    SELECT
        o.game_id, o.side, o.line, o.price, o.model_prob, o.edge_pts, o.tier, o.created_at,
        o.result, o.units, o.clv, o.clv_so_far, o.current_spread_home, o.closing_spread_home,
        g.season_type, g.week, g.kickoff_at, g.game_date, g.status, g.neutral_site,
        g.home_points, g.away_points, g.period, g.clock,
        {shell.CUTOFF} AS cutoff,
        {shell.CUTOFF} <= :now AS started,
        {_team_columns("home", "ht", "hs")},
        {_team_columns("away", "awt", "aws")}
    FROM pick_outcomes o
    JOIN games g ON g.id = o.game_id
    JOIN teams ht ON ht.id = g.home_team_id
    JOIN teams awt ON awt.id = g.away_team_id
    LEFT JOIN team_seasons hs ON hs.team_id = g.home_team_id AND hs.season = g.season
    LEFT JOIN team_seasons aws ON aws.team_id = g.away_team_id AND aws.season = g.season
    WHERE o.model_version_id = (SELECT id FROM shown)
        AND o.game_id = ANY(ARRAY(SELECT g.id FROM games g WHERE {_UP_TO_WEEK}))
        AND o.is_current
        AND o.line_source = 'market'
        AND o.created_at <= :now
    ORDER BY {shell.CUTOFF}, g.id
    """
)

# The season's weekly rows through the week, and the season to date: the newest week's to-date
# row (the shell's rule, TASK-083, whichever week is asked), so no other week's to-date row is
# graded. The last arm lists the season's weeks with a game (`breakdown = 'listed'`, no
# figures; slate.WEEKS_SQL's rule), which rides here to keep the wave at 6 queries. Version,
# season, breakdown and week are grouping columns, which Postgres applies below the view's
# GROUP BY; the view's window isn't partitioned by season, so the version's picks are read as
# the shell's record reads them.
RECORD_SQL = text(
    f"""{slate._PREFIX},
    newest AS (
        SELECT g.season_type, g.week
        FROM current_picks c
        JOIN games g ON g.id = c.game_id
        WHERE c.model_version_id = (SELECT id FROM shown)
            AND c.line_source = 'market'
            AND g.season = (SELECT season FROM slate_week)
        ORDER BY g.season_type = 'postseason' DESC, g.week DESC
        LIMIT 1
    )
    SELECT r.breakdown, r.season_type, r.week, r.wins, r.losses, r.pushes, r.voids, r.win_pct,
        r.units, r.roi_pct, r.avg_clv
    FROM model_record r
    WHERE r.model_version_id = (SELECT id FROM shown)
        AND r.season = (SELECT season FROM slate_week)
        AND r.breakdown = 'week'
        AND (r.season_type = 'postseason', r.week) <= (
            (SELECT season_type FROM slate_week) = 'postseason', (SELECT week FROM slate_week)
        )
    UNION ALL
    SELECT r.breakdown, r.season_type, r.week, r.wins, r.losses, r.pushes, r.voids, r.win_pct,
        r.units, r.roi_pct, r.avg_clv
    FROM model_record r
    WHERE r.model_version_id = (SELECT id FROM shown)
        AND r.season = (SELECT season FROM slate_week)
        AND r.breakdown = 'to_date'
        AND r.season_type = (SELECT season_type FROM newest)
        AND r.week = (SELECT week FROM newest)
    UNION ALL
    SELECT 'listed', g.season_type, g.week, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
    FROM games g
    WHERE g.sport_id = :sport AND g.season = (SELECT season FROM slate_week)
        AND g.week >= 1 AND g.season_type IN ('regular', 'postseason')
    GROUP BY g.season_type, g.week
    """
)


def queries(
    now: datetime, sport: str = shell.SPORT, week: Week | None = None, subject: str | None = None
) -> dict[str, Query]:
    """The wave's statements by name, in `QUERIES` order: `/slate`'s shell, games, lines and
    rules for the week, and the season's picks and records."""
    found = slate.queries(now, sport, week, subject)
    params = found["games"][1]
    return {
        "shell": found["shell"],
        "games": found["games"],
        "lines": found["lines"],
        "rules": found["rules"],
        "picks": (PICKS_SQL, params),
        "record": (RECORD_SQL, params),
    }


def _float(value: Decimal | float | None) -> float | None:
    return None if value is None else float(value)


def _for_side(home_edge: float, side: Side) -> float:
    """An edge stored or computed home-positive (> 0 likes home), for `side`."""
    return home_edge if side == "home" else -home_edge


def _record(row: Row[Any] | None) -> PicksRecordOut:
    if row is None:
        return PicksRecordOut(wins=0, losses=0, pushes=0, voids=0, win_pct=None, units=0.0,
                              roi_pct=None, avg_clv=None)  # fmt: skip
    return PicksRecordOut(
        wins=row.wins,
        losses=row.losses,
        pushes=row.pushes,
        voids=row.voids,
        win_pct=_float(row.win_pct),
        units=float(row.units),
        roi_pct=_float(row.roi_pct),
        avg_clv=_float(row.avg_clv),
    )


def _game(game: SlateGameOut) -> PickGameOut:
    return PickGameOut(
        id=game.id,
        kickoff_at=game.kickoff_at,
        game_date=game.game_date,
        status=game.status,
        neutral_site=game.neutral_site,
        away=game.away,
        home=game.home,
        away_points=game.away_points,
        home_points=game.home_points,
        period=game.period,
        clock=game.clock,
    )


def _current(game: SlateGameOut) -> PickOut:
    """This week's pick: `/slate`'s pick and model for the game, turned to the pick's side."""
    pick = game.pick
    assert pick is not None  # only games with a pick are passed
    model = game.model
    edge_now = cover_now = None
    if model is not None and model.edge is not None and model.cover_prob is not None:
        edge_now = _for_side(model.edge, pick.side)
        # The displayed probabilities of the two sides sum to 1 (the push left out, D-139).
        cover_now = model.cover_prob if model.side == pick.side else 1 - model.cover_prob
    return PickOut(
        game=_game(game),
        side=pick.side,
        tier=pick.tier,
        line=pick.line,
        price=pick.price,
        picked_at=pick.picked_at,
        current_spread_home=game.market.current_spread_home,
        closing_spread_home=game.market.closing_spread_home,
        clv=pick.clv,
        clv_so_far=pick.clv_so_far,
        edge_at_pick=_for_side(pick.edge, pick.side),
        cover_at_pick=pick.cover_prob,
        edge_now=edge_now,
        cover_now=cover_now,
        result=pick.result,
        units=pick.units,
    )


def _past(row: Row[Any]) -> PickOut:
    """An earlier week's pick, as `pick_outcomes` grades it; its game has started, so its close
    is game_market's."""
    close = _float(row.closing_spread_home) if row.started else None
    return PickOut(
        game=PickGameOut(
            id=row.game_id,
            kickoff_at=row.kickoff_at,
            game_date=row.game_date,
            status=row.status,
            neutral_site=row.neutral_site,
            away=slate._team(row, "away"),
            home=slate._team(row, "home"),
            away_points=row.away_points,
            home_points=row.home_points,
            period=row.period,
            clock=row.clock,
        ),
        side=row.side,
        tier=row.tier,
        line=float(row.line),
        price=row.price,
        picked_at=row.created_at,
        current_spread_home=close,
        closing_spread_home=close,
        clv=_float(row.clv) if close is not None else None,
        clv_so_far=None,
        edge_at_pick=_for_side(float(row.edge_pts), row.side),
        cover_at_pick=float(row.model_prob),
        edge_now=None,
        cover_now=None,
        result=row.result,
        units=_float(row.units),
    )


_TIER_ORDER = {"A": 0, "B": 1, "C": 2, None: 3}


def _sorted(picks: list[PickOut]) -> list[PickOut]:
    """Tier, then edge now (at the pick when there's no edge now), largest first; the picks come
    in cutoff order, which a stable sort keeps for ties."""
    return sorted(
        picks,
        key=lambda p: (
            _TIER_ORDER[p.tier],
            -(p.edge_now if p.edge_now is not None else p.edge_at_pick),
        ),
    )


def _week_record(row: Row[Any] | None, picks: Sequence[PickOut]) -> PicksWeekRecordOut:
    pending = [p for p in picks if p.result == "pending"]
    return PicksWeekRecordOut(
        **_record(row).model_dump(),
        live=sum(p.game.status == "in_progress" for p in pending),
        to_play=sum(p.game.status == "scheduled" for p in pending),
    )


def picks_from(
    found: Mapping[str, list[Row[Any]]], now: datetime, week: Week | None = None
) -> PicksOut:
    shell_out = shell.shell_from(found["shell"][0], now)
    if week is not None:
        season, season_type, number = week
    elif shell_out.week is not None and shell_out.season_type is not None:
        season, season_type, number = shell_out.season, shell_out.season_type, shell_out.week
    else:
        season = season_type = number = None
    offseason = week is None and shell_out.week is None

    this_week = {g.id for g in found["games"]}
    games = slate.week_from({
        "games": found["games"],
        "lines": found["lines"],
        "rules": found["rules"],
        "picks": [r for r in found["picks"] if r.game_id in this_week],
    })  # fmt: skip
    weekly = {(r.season_type, r.week): r for r in found["record"] if r.breakdown == "week"}
    to_date = next((r for r in found["record"] if r.breakdown == "to_date"), None)

    listed = sorted(
        (r for r in found["record"] if r.breakdown == "listed"),
        key=lambda r: (r.season_type == "postseason", r.week),
    )

    current = None
    if season is not None and season_type is not None and number is not None:
        picks = _sorted([_current(g) for g in games.games if g.pick is not None])
        current = PicksWeekOut(
            season=season,
            season_type=season_type,
            week=number,
            record=_week_record(weekly.get((season_type, number)), picks),
            picks=picks,
        )

    earlier: dict[tuple[str, int], list[PickOut]] = {}
    for r in found["picks"]:
        if r.game_id not in this_week:
            earlier.setdefault((r.season_type, r.week), []).append(_past(r))
    past_weeks = [
        PicksWeekOut(
            season=season,
            season_type=key[0],  # type: ignore[arg-type]  (the SQL reads regular or postseason)
            week=key[1],
            record=_week_record(weekly.get(key), rows),
            picks=_sorted(rows),
        )
        for key, rows in sorted(
            earlier.items(), key=lambda kv: (kv[0][0] == "postseason", kv[0][1]), reverse=True
        )
        if season is not None
    ]
    return PicksOut(
        season=season,
        season_type=season_type,
        week=number,
        offseason=offseason,
        weeks=[
            SlateWeekOut(season=season, season_type=r.season_type, week=r.week)
            for r in listed
            if season is not None
        ],
        season_record=None if to_date is None else _record(to_date),
        current=current,
        past_weeks=past_weeks,
        best_lines=slate.best_from(games),
        shell=shell_out,
    )


def load(
    conn: Connection,
    now: datetime,
    sport: str = shell.SPORT,
    week: Week | None = None,
    subject: str | None = None,
) -> PicksOut:
    """Picks on one connection (tests read it inside their rolled-back transaction)."""
    found = {
        name: list(conn.execute(sql, dict(params)).all())
        for name, (sql, params) in queries(now, sport, week, subject).items()
    }
    return picks_from(found, now, week)
