"""Game Detail's data (TASK-090): one game with everything S-03 draws. One wave of `QUERIES`
(docs/02-architecture.md › Non-functional requirements: ≤ 6).

- **Version and prediction:** the shell's shown version (`shell.SHOWN`, as `/slate`). The Number
  reads its newest prediction for the game from a succeeded `scheduled` or `adhoc` run finished
  by the API's clock and before the game's cutoff (found by game id, D-161), so once the game has
  kicked off it shows the pregame numbers; for a game still to play that is `/slate`'s run.
- **The Number** is `/slate`'s arithmetic on the same rows (`slate._market`, `_model`, `_pick`):
  the edge, side and displayed cover probability against the current line through `engine.core`,
  its tier the one `engine.core.pick` gives there (`best_lines.quote`), and the version's current
  market pick (`pick_outcomes` where `is_current`) with its CLV. **Frozen at kickoff:** once the
  cutoff has passed by the clock, the line is the close (the line at kickoff) and `frozen_at` is
  the cutoff.
- **Lines:** every pull captured by the clock, oldest first, priced like `game_market`, as
  `/slate` lists them: a pull after kickoff stays in the history, while The Number reads the
  close. A final game in a week before the coming week, or any final game in the off-season, is
  past (D-163): it returns its opening and closing lines only, as This Week draws it.
- **Histories:** the version's predictions of the game from runs finished by the clock and by
  the cutoff (as The Number's), oldest first, and its market pick rows made by the clock and
  before the cutoff, passes marked (D-140): nothing after kickoff (hard rule 4).
- **Drivers** (D-139): `Home field` and `<input label>: home|away offense vs home|away defense`,
  parsed into the input and each side's team. Any other label comes back as `other`.
- **Distribution:** the run's empirical margin, else a normal one at the prediction's σ (as
  `/slate`), centred on the margin the displayed cover probability reads (the prediction shrunk
  toward the line by `market_shrinkage_k × display_shrinkage_k`, D-143; the prediction itself at
  v1.0's 1 × 1), so the curve, the outcome split and The Number's cover % agree. Points are each
  whole-number margin's probability; the outcomes split it at the current line by the favourite.
- **Units:** each input's offense and defense in points (`team_ratings.components`, D-117) for
  both teams, and its percentile among the FBS teams the same run rated entering the week.
- **Records:** each team's wins and losses in that season's final games that kicked off before
  this one (computed on read, hard rule 1), and over the same games its record against the closing
  consensus line (`game_market`), with its last `FORM_GAMES` of those results, oldest first. A
  team covers when its margin plus its line is above 0 and pushes at 0; a final with no line is
  no result, in neither the ATS record nor the form.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from datetime import date, datetime
from typing import Any, Literal, cast

from pydantic import BaseModel
from sqlalchemy import Row, text

from engine.core import (
    INPUTS,
    EmpiricalMargin,
    MarginDistribution,
    NormalMargin,
    PickRules,
    blended_margin,
)
from engine.core.spec import fixed

from . import best_lines, shell, slate
from .shell import ShellOut
from .slate import SlateLineOut, SlateMarketOut, SlatePickOut, SlateRulesOut, SlateTeamOut
from .slate import SlateVenueOut as GameVenueOut
from .wave import Query

Side = Literal["home", "away"]
QUERIES = ("shell", "game", "lines", "predictions", "picks", "units")
SPREAD_POINTS = 4.0  # σ either side of the centre the distribution's points span
FORM_GAMES = 5  # the results Recent form draws
# The sign of a team's margin plus its line.
_AGAINST_LINE: dict[int, Literal["covered", "missed", "push"]] = {
    1: "covered",
    -1: "missed",
    0: "push",
}


class GameFormOut(BaseModel):
    """One final of the team's against its closing line."""

    season_type: Literal["regular", "postseason"]
    week: int
    result: Literal["covered", "missed", "push"]


class GameTeamOut(SlateTeamOut):
    wins: int  # that season's final games before this one
    losses: int
    ats_wins: int  # those with a closing line, against it
    ats_losses: int
    ats_pushes: int
    form: list[GameFormOut]  # the last `FORM_GAMES` of them, oldest first


class GameModelOut(BaseModel):
    pred_margin: float  # home − away
    home_win_prob: float
    margin_sd: float | None
    edge: float | None  # against the current line: > 0 likes home
    side: Side | None  # the side the edge favours
    cover_prob: float | None  # P(side covers), as displayed (D-143)
    tier: Literal["A", "B", "C"] | None  # only when the current line clears the pick rules
    run_id: int


class GamePredictionOut(BaseModel):
    run_id: int
    run_type: Literal["scheduled", "adhoc"]
    week: int  # the run's week (a CFP round for a `rounds` version, D-161)
    made_at: datetime
    pred_margin: float
    home_win_prob: float
    margin_sd: float | None
    shown: bool  # the prediction The Number reads


class GamePickRowOut(BaseModel):
    made_at: datetime
    kind: Literal["pick", "pass"]  # a pass: the re-evaluation dropped the pick (D-140)
    side: Side | None  # None on a pass
    tier: Literal["A", "B", "C"] | None
    line: float  # spread_home at the pull it was made at
    price: int | None
    edge: float  # at that line, > 0 likes home
    cover_prob: float  # of the side the edge favours, as displayed
    current: bool  # the pick The Number shows


class GameDriverOut(BaseModel):
    label: str  # as stored
    points: float  # home − away
    kind: Literal["home_field", "unit", "other"]
    input: str | None  # the input-registry id of a unit driver
    input_label: str | None
    offense: Side | None  # whose offense, for a unit driver
    defense: Side | None
    offense_team_id: int | None
    defense_team_id: int | None


class GameMarginPointOut(BaseModel):
    margin: int  # home − away
    prob: float


class GameOutcomesOut(BaseModel):
    """The margin split at the current line, from the favourite's side (home on a pick'em). The
    four add up to 1; a tie is left out (P(… | no tie)), as the win probability leaves it out,
    except on a pick'em, where it is the push."""

    spread_home: float
    favorite: Side
    underdog_wins: float
    favorite_wins_without_covering: float
    favorite_covers: float
    push: float


class GameDistributionOut(BaseModel):
    kind: Literal["normal", "empirical"]
    sd: float
    center: float  # the margin the displayed cover probability reads (home − away)
    points: list[GameMarginPointOut]  # whole-number margins, centre ± 4σ
    outcomes: GameOutcomesOut | None  # None: no line


class GameUnitSideOut(BaseModel):
    offense: float  # points against an average FBS team, higher better
    offense_pct: float  # 0–100 among the week's FBS teams in the run, higher better
    defense: float  # points against an average FBS team, higher better
    defense_pct: float


class GameUnitOut(BaseModel):
    input: str
    label: str
    home: GameUnitSideOut | None  # None: the team has no rating in the run (an FCS team)
    away: GameUnitSideOut | None


class GameOut(BaseModel):
    id: int
    season: int
    season_type: Literal["regular", "postseason"]
    week: int
    kickoff_at: datetime | None  # None: TBA
    game_date: date
    status: Literal["scheduled", "in_progress", "final", "canceled", "postponed"]
    neutral_site: bool
    venue: GameVenueOut | None
    away: GameTeamOut
    home: GameTeamOut
    away_points: int | None
    home_points: int | None
    period: int | None  # in progress only (D-178)
    clock: str | None
    cover: Literal["home", "away", "push"] | None  # final games only
    past_season: bool  # opening and closing lines only (D-163)
    frozen_at: datetime | None  # the cutoff once passed: The Number is pregame
    market: SlateMarketOut  # its snapshots are every pull by the clock (none when past)
    model: GameModelOut | None  # None: the version made no prediction for the game
    pick: SlatePickOut | None
    rules: SlateRulesOut | None
    predictions: list[GamePredictionOut]  # oldest first
    picks: list[GamePickRowOut]  # oldest first, passes included
    drivers: list[GameDriverOut]
    distribution: GameDistributionOut | None
    units: list[GameUnitOut]
    shell: ShellOut


_GAME_CUTOFF = shell.CUTOFF

# The game, the shown version and The Number's prediction; each statement starts with them, and
# CTEs a statement doesn't read aren't run.
_PREFIX = f"""
    WITH {shell.COMING},
    {shell.SEASON},
    {shell.SHOWN},
    the_game AS (
        SELECT g.id, {_GAME_CUTOFF} AS cutoff
        FROM games g
        WHERE g.id = :game AND g.sport_id = :sport
    ),
    number AS (
        SELECT p.id, p.pred_margin, p.home_win_prob, p.margin_sd, p.drivers, p.model_run_id,
            r.season, r.season_type, r.week AS run_week, r.fitted_params
        FROM predictions p
        JOIN model_runs r ON r.id = p.model_run_id
        WHERE p.game_id = (SELECT id FROM the_game)
            AND p.model_version_id = (SELECT id FROM shown)
            AND r.status = 'succeeded'
            AND r.run_type IN ('scheduled', 'adhoc')
            AND r.finished_at <= least(CAST(:now AS timestamptz), (SELECT cutoff FROM the_game))
        ORDER BY r.finished_at DESC, r.id DESC
        LIMIT 1
    )"""


def _record(side: str) -> str:
    """The team's wins and losses in its season's final games that kicked off before `g`, and
    `graded`: those with a closing line, oldest first, each with the sign of the team's margin plus
    its line. Read through the (sport_id, season, week) index: `games` has no index on its teams,
    so this reads the season's games, a few hundred rows, and keeps its own team's. `game_market`
    is joined laterally behind `OFFSET 0`, so each line is read for that game alone (D-188)."""
    team = f"g.{side}_team_id"
    cutoff = "coalesce(o.kickoff_at, (o.game_date + 1)::timestamp AT TIME ZONE 'America/New_York')"
    return f"""LEFT JOIN LATERAL (
        SELECT
            count(*) FILTER (WHERE (o.home_team_id = {team}) = (o.home_points > o.away_points))
                AS wins,
            count(*) FILTER (WHERE (o.home_team_id = {team}) = (o.home_points < o.away_points))
                AS losses,
            json_agg(
                json_build_object(
                    'season_type', o.season_type,
                    'week', o.week,
                    'sign', sign(
                        (o.home_points - o.away_points + om.closing_spread_home)
                        * CASE WHEN o.home_team_id = {team} THEN 1 ELSE -1 END
                    )
                )
                ORDER BY {cutoff}, o.id
            ) FILTER (WHERE om.closing_spread_home IS NOT NULL) AS graded
        FROM games o
        LEFT JOIN LATERAL (
            SELECT closing_spread_home FROM game_market WHERE game_id = o.id OFFSET 0
        ) om ON true
        WHERE (o.home_team_id = {team} OR o.away_team_id = {team})
            AND o.sport_id = g.sport_id
            AND o.season = g.season
            AND o.status = 'final'
            AND {cutoff} < {_GAME_CUTOFF}
    ) {side}_rec ON true"""


# `past`: final, and in a week before the coming week, or with no coming week (D-163). A team's
# rank is entering The Number's run's week, else the game's week (as `/slate`).
GAME_SQL = text(
    f"""{_PREFIX}
    SELECT
        g.id, g.season, g.season_type, g.week, g.kickoff_at, g.game_date, g.status,
        g.neutral_site, g.home_points, g.away_points, g.period, g.clock,
        {_GAME_CUTOFF} AS cutoff,
        {_GAME_CUTOFF} <= :now AS started,
        g.status = 'final' AND (
            NOT EXISTS (SELECT 1 FROM coming)
            OR (g.season, g.season_type = 'postseason', g.week)
                < (SELECT c.season, c.season_type = 'postseason', c.week FROM coming c)
        ) AS past_season,
        vn.name AS venue_name, vn.city AS venue_city, vn.state AS venue_state,
        {slate._team_columns("home", "ht", "hs", "hr")},
        {slate._team_columns("away", "awt", "aws", "ar")},
        home_rec.wins AS home_wins, home_rec.losses AS home_losses,
        home_rec.graded AS home_graded,
        away_rec.wins AS away_wins, away_rec.losses AS away_losses,
        away_rec.graded AS away_graded,
        gm.opening_spread_home, gm.current_spread_home, gm.closing_spread_home,
        n.pred_margin, n.home_win_prob, n.margin_sd, n.drivers, n.model_run_id, n.fitted_params,
        v.spec
    FROM games g
    JOIN teams ht ON ht.id = g.home_team_id
    JOIN teams awt ON awt.id = g.away_team_id
    LEFT JOIN team_seasons hs ON hs.team_id = g.home_team_id AND hs.season = g.season
    LEFT JOIN team_seasons aws ON aws.team_id = g.away_team_id AND aws.season = g.season
    LEFT JOIN number n ON true
    LEFT JOIN team_rankings hr ON hr.model_version_id = (SELECT id FROM shown)
        AND hr.season = g.season AND hr.season_type = g.season_type
        AND hr.week = coalesce(n.run_week, g.week) AND hr.team_id = g.home_team_id
    LEFT JOIN team_rankings ar ON ar.model_version_id = (SELECT id FROM shown)
        AND ar.season = g.season AND ar.season_type = g.season_type
        AND ar.week = coalesce(n.run_week, g.week) AND ar.team_id = g.away_team_id
    {_record("home")}
    {_record("away")}
    LEFT JOIN venues vn ON vn.id = g.venue_id
    LEFT JOIN game_market gm ON gm.game_id = g.id
    LEFT JOIN model_versions v ON v.id = (SELECT id FROM shown)
    WHERE g.id = :game AND g.sport_id = :sport
    """
)

LINES_SQL = text(
    """
    SELECT
        ls.captured_at,
        coalesce(
            min(ls.spread_home) FILTER (WHERE b.source_id = 'consensus'),
            (percentile_cont(0.5) WITHIN GROUP (ORDER BY ls.spread_home))::numeric
        ) AS spread_home
    FROM line_snapshots ls
    JOIN sportsbooks b ON b.id = ls.book_id
    WHERE ls.game_id = :game
        AND ls.kind = 'snapshot'
        AND ls.spread_home IS NOT NULL
        AND ls.captured_at <= :now
    GROUP BY ls.captured_at
    ORDER BY ls.captured_at
    """
)

PREDICTIONS_SQL = text(
    f"""{_PREFIX}
    SELECT p.model_run_id, r.run_type, r.week, p.created_at, p.pred_margin, p.home_win_prob,
        p.margin_sd, p.id = (SELECT id FROM number) AS shown
    FROM predictions p
    JOIN model_runs r ON r.id = p.model_run_id
    WHERE p.game_id = (SELECT id FROM the_game)
        AND p.model_version_id = (SELECT id FROM shown)
        AND r.status = 'succeeded'
        AND r.run_type IN ('scheduled', 'adhoc')
        AND r.finished_at <= least(CAST(:now AS timestamptz), (SELECT cutoff FROM the_game))
    ORDER BY r.finished_at, r.id
    """
)

# Every market pick row of the version for the game by the clock and before the cutoff, passes
# too, with pick_outcomes' grading for the picks. pick_outcomes' window partitions by game and
# version, so filtering both applies at the picks scan. As on `/slate`, a pick made after the
# clock (only under a fixture time) isn't shown, and `is_current` is the view's.
PICKS_SQL = text(
    f"""{_PREFIX},
    outcomes AS (
        SELECT o.pick_id, o.is_current, o.result, o.units, o.clv, o.clv_so_far,
            o.current_spread_home
        FROM pick_outcomes o
        WHERE o.game_id = (SELECT id FROM the_game)
            AND o.model_version_id = (SELECT id FROM shown)
            AND o.line_source = 'market'
    )
    SELECT p.id, p.side, p.line, p.price, p.model_prob, p.edge_pts, p.tier, p.created_at,
        coalesce(o.is_current, false) AS is_current, o.result, o.units, o.clv, o.clv_so_far,
        o.current_spread_home
    FROM picks p
    LEFT JOIN outcomes o ON o.pick_id = p.id
    WHERE p.game_id = (SELECT id FROM the_game)
        AND p.model_version_id = (SELECT id FROM shown)
        AND p.market = 'spread'
        AND p.line_snapshot_id IS NOT NULL
        AND p.created_at <= :now
        AND p.created_at < (SELECT cutoff FROM the_game)
    ORDER BY p.created_at, p.id
    """
)

# The run's FBS teams entering its week: the field each unit's percentile is among.
UNITS_SQL = text(
    f"""{_PREFIX}
    SELECT r.team_id, r.components
    FROM team_ratings r
    JOIN team_seasons ts ON ts.team_id = r.team_id AND ts.season = r.season
    WHERE r.model_version_id = (SELECT id FROM shown)
        AND r.season = (SELECT season FROM number)
        AND r.season_type = (SELECT season_type FROM number)
        AND r.week = (SELECT run_week FROM number)
        AND r.model_run_id = (SELECT model_run_id FROM number)
        AND ts.division = 'fbs'
        AND r.components IS NOT NULL
    """
)


def queries(game: int, now: datetime, sport: str = shell.SPORT) -> dict[str, Query]:
    """The wave's statements by name, in `QUERIES` order."""
    params = {"game": game, "now": now, "sport": sport}
    return {
        "shell": shell.query(now, sport),
        "game": (GAME_SQL, params),
        "lines": (LINES_SQL, params),
        "predictions": (PREDICTIONS_SQL, params),
        "picks": (PICKS_SQL, params),
        "units": (UNITS_SQL, params),
    }


def _float(value: Any) -> float | None:
    return None if value is None else float(value)


def _team(row: Row[Any], side: str) -> GameTeamOut:
    graded = [
        GameFormOut(
            season_type=g["season_type"], week=g["week"], result=_AGAINST_LINE[int(g["sign"])]
        )
        for g in getattr(row, f"{side}_graded") or []
    ]
    results = [g.result for g in graded]
    return GameTeamOut(
        **slate._team(row, side).model_dump(),
        wins=getattr(row, f"{side}_wins") or 0,
        losses=getattr(row, f"{side}_losses") or 0,
        ats_wins=results.count("covered"),
        ats_losses=results.count("missed"),
        ats_pushes=results.count("push"),
        form=graded[-FORM_GAMES:],
    )


def _market(row: Row[Any], snapshots: list[SlateLineOut]) -> SlateMarketOut:
    """`/slate`'s market, but past (D-163): the open and the close only; and frozen: the line at
    kickoff, the close, once the game has started."""
    if row.past_season:
        opening, closing = _float(row.opening_spread_home), _float(row.closing_spread_home)
        current = closing if closing is not None else _float(row.current_spread_home)
        return SlateMarketOut(
            opening_spread_home=opening,
            current_spread_home=current,
            closing_spread_home=closing,
            snapshots=[],
        )
    market = slate._market(row, snapshots)
    if row.started and market.closing_spread_home is not None:
        market = market.model_copy(update={"current_spread_home": market.closing_spread_home})
    return market


_DRIVER = re.compile(r"^(?P<label>.+): (?P<off>home|away) offense vs (?P<def>home|away) defense$")
_INPUT_BY_LABEL = {d.label: d.id for d in INPUTS}


def _drivers(row: Row[Any]) -> list[GameDriverOut]:
    team: dict[str, int] = {"home": row.home_id, "away": row.away_id}
    out: list[GameDriverOut] = []
    for d in row.drivers or []:
        label, points = d["label"], float(d["points"])
        found = _DRIVER.match(label)
        stat = _INPUT_BY_LABEL.get(found["label"]) if found else None
        if label == "Home field":
            out.append(GameDriverOut(
                label=label, points=points, kind="home_field", input=None, input_label=None,
                offense=None, defense=None, offense_team_id=None, defense_team_id=None,
            ))  # fmt: skip
        elif found and stat is not None:
            off, dfn = cast(Side, found["off"]), cast(Side, found["def"])
            out.append(GameDriverOut(
                label=label, points=points, kind="unit", input=stat, input_label=found["label"],
                offense=off, defense=dfn, offense_team_id=team[off], defense_team_id=team[dfn],
            ))  # fmt: skip
        else:
            out.append(GameDriverOut(
                label=label, points=points, kind="other", input=None, input_label=None,
                offense=None, defense=None, offense_team_id=None, defense_team_id=None,
            ))  # fmt: skip
    return out


def _outcomes(center: float, line: float, dist: MarginDistribution) -> GameOutcomesOut:
    need = -line  # the home side covers when the margin beats it
    if need == 0:  # a pick'em: covering is winning, and a tie is the push
        return GameOutcomesOut(
            spread_home=line,
            favorite="home",
            underdog_wins=dist.prob_below(center, 0.0),
            favorite_wins_without_covering=0.0,
            favorite_covers=dist.prob_above(center, 0.0),
            push=dist.prob_at(center, 0.0),
        )
    tie = dist.prob_at(center, 0.0)
    keep = 1 - tie
    if need > 0:  # home favoured
        underdog = dist.prob_below(center, 0.0)
        covers = dist.prob_above(center, need)
        push = dist.prob_at(center, need)
        between = dist.prob_below(center, need) - underdog - tie
        favorite: Side = "home"
    else:  # away favoured: it covers when the margin is below the line's
        underdog = dist.prob_above(center, 0.0)
        covers = dist.prob_below(center, need)
        push = dist.prob_at(center, need)
        between = dist.prob_above(center, need) - underdog - tie
        favorite = "away"
    return GameOutcomesOut(
        spread_home=line,
        favorite=favorite,
        underdog_wins=underdog / keep,
        favorite_wins_without_covering=between / keep,
        favorite_covers=covers / keep,
        push=push / keep,
    )


def _distribution(
    row: Row[Any], line: float | None, rules: PickRules | None, params: Mapping[str, Any]
) -> GameDistributionOut | None:
    if row.pred_margin is None:
        return None
    dist = slate._distribution(params, _float(row.margin_sd))
    if dist is None:
        return None
    pred = float(row.pred_margin)
    center = pred
    if rules is not None and line is not None:
        k = fixed(rules.market_shrinkage_k, "picks.market_shrinkage_k")
        display = fixed(rules.display_shrinkage_k, "picks.display_shrinkage_k")
        center = blended_margin(pred, line, k * display)
    assert isinstance(dist, NormalMargin | EmpiricalMargin)  # what slate._distribution returns
    sd = dist.sd
    low = math.floor(center - SPREAD_POINTS * sd)
    high = math.ceil(center + SPREAD_POINTS * sd)
    points = [
        GameMarginPointOut(
            margin=m,
            prob=dist.prob_below(center, m + 0.5) - dist.prob_below(center, m - 0.5),
        )
        for m in range(low, high + 1)
    ]
    return GameDistributionOut(
        kind="normal" if isinstance(dist, NormalMargin) else "empirical",
        sd=sd,
        center=center,
        points=points,
        outcomes=None if line is None else _outcomes(center, line, dist),
    )


def _percentile(value: float, field: Sequence[float]) -> float:
    """The share of the field below `value`, ties counting half (0–100, higher better)."""
    below = sum(v < value for v in field)
    equal = sum(v == value for v in field)
    return round(100 * (below + 0.5 * equal) / len(field), 1)


def _units(row: Row[Any], rated: Sequence[Row[Any]]) -> list[GameUnitOut]:
    if not rated:
        return []
    by_team: dict[int, Mapping[str, Any]] = {r.team_id: r.components for r in rated}
    stats = [d for d in INPUTS if all(d.id in c for c in by_team.values())]
    out: list[GameUnitOut] = []
    for d in stats:
        offs = [float(c[d.id]["off"]) for c in by_team.values()]
        defs = [float(c[d.id]["def"]) for c in by_team.values()]

        def side(team_id: int, stat: str = d.id, o: list[float] = offs, f: list[float] = defs):
            parts = by_team.get(team_id)
            if parts is None:
                return None
            off, dfn = float(parts[stat]["off"]), float(parts[stat]["def"])
            return GameUnitSideOut(
                offense=off,
                offense_pct=_percentile(off, o),
                defense=dfn,
                defense_pct=_percentile(dfn, f),
            )

        out.append(
            GameUnitOut(input=d.id, label=d.label, home=side(row.home_id), away=side(row.away_id))
        )
    return out


def _pick_rows(found: Sequence[Row[Any]]) -> list[GamePickRowOut]:
    return [
        GamePickRowOut(
            made_at=p.created_at,
            kind="pass" if p.side is None else "pick",
            side=p.side,
            tier=p.tier,
            line=float(p.line),
            price=p.price,
            edge=float(p.edge_pts),
            cover_prob=float(p.model_prob),
            current=p.is_current,
        )
        for p in found
    ]


def game_from(found: Mapping[str, Sequence[Row[Any]]], now: datetime) -> GameOut | None:
    """The game from the wave's rows; None when there is no such game."""
    if not found["game"]:
        return None
    row = found["game"][0]
    params: Mapping[str, Any] = row.fitted_params or {}
    rules = slate._rules(row.spec, params) if row.spec is not None else None
    snapshots = [
        SlateLineOut(captured_at=r.captured_at, spread_home=float(r.spread_home))
        for r in found["lines"]
    ]
    market = _market(row, snapshots)
    line = market.current_spread_home

    model = None
    numbers = slate._model(row, line, rules, params)
    if numbers is not None:
        tier = None
        dist = slate._distribution(params, _float(row.margin_sd))
        if line is not None and rules is not None and dist is not None:
            quote = best_lines.quote(line, best_lines.Model(
                pred_margin=numbers.pred_margin,
                rules=rules,
                dist=dist,
                pickable=row.home_division == "fbs" and row.away_division == "fbs",
            ))  # fmt: skip
            tier = quote.tier
        model = GameModelOut(
            **numbers.model_dump(),
            margin_sd=_float(row.margin_sd),
            tier=tier,
            run_id=row.model_run_id,
        )

    current = [p for p in found["picks"] if p.is_current]
    pick = slate._pick(current[-1], market) if current else None
    return GameOut(
        id=row.id,
        season=row.season,
        season_type=row.season_type,
        week=row.week,
        kickoff_at=row.kickoff_at,
        game_date=row.game_date,
        status=row.status,
        neutral_site=row.neutral_site,
        venue=None
        if row.venue_name is None
        else GameVenueOut(name=row.venue_name, city=row.venue_city, state=row.venue_state),
        away=_team(row, "away"),
        home=_team(row, "home"),
        away_points=row.away_points,
        home_points=row.home_points,
        period=row.period,
        clock=row.clock,
        cover=slate._cover(row, market),
        past_season=row.past_season,
        frozen_at=row.cutoff if row.started else None,
        market=market,
        model=model,
        pick=pick,
        rules=slate._rules_out(rules),
        predictions=[
            GamePredictionOut(
                run_id=p.model_run_id,
                run_type=p.run_type,
                week=p.week,
                made_at=p.created_at,
                pred_margin=float(p.pred_margin),
                home_win_prob=float(p.home_win_prob),
                margin_sd=_float(p.margin_sd),
                shown=bool(p.shown),
            )
            for p in found["predictions"]
        ],
        picks=_pick_rows(found["picks"]),
        drivers=_drivers(row),
        distribution=_distribution(row, line, rules, params),
        units=_units(row, found["units"]),
        shell=shell.shell_from(found["shell"][0], now),
    )


def load(conn: Any, game: int, now: datetime, sport: str = shell.SPORT) -> GameOut | None:
    """The game on one connection (tests read it inside their rolled-back transaction)."""
    found = {
        name: list(conn.execute(sql, dict(params)).all())
        for name, (sql, params) in queries(game, now, sport).items()
    }
    return game_from(found, now)
