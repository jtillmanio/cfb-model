"""Performance (TASK-088, S-08): the shown version's live record and its breakdowns, and, kept
apart and never added in, its published backtest (D-071, D-189). One wave of `QUERIES`, four for
a season and three all-time (docs/02-architecture.md › Non-functional requirements: ≤ 6).

- **Version:** the shell's shown version (D-156), whichever season is asked.
- **Rules:** that version's pick rules (D-055), resolved as `/slate` resolves them with the newest
  succeeded weekly run's choices; None when its spec tunes a pick setting that run left unresolved.
- **Season:** the one asked, else the shell's (the coming week's; in the off-season the season
  just ended). Asked with `through` (a season type and week), only that season's weeks up to it
  count; otherwise every week with picks.
- **A season's record** is `model_record`'s, read as the shell reads it (D-142, TASK-083): the
  KPIs are the newest counted week's `to_date` row, the tiers and pick buckets its `tier` and
  `bucket` rows, and the weeks the `week` rows. The cumulative units and graded picks are the
  weeks' running sums (units are additive, so the last equals the `to_date` row).
- **Conference and favorite/underdog** tally the same picks (`pick_outcomes`, current market picks,
  no clock filter, so the set is the one `model_record` counts and each breakdown sums to the
  season). A pick's conference is the picked team's that season (`team_seasons`; none: None). A
  favorite lays points at the line picked at (a home pick below 0, an away pick above 0), an
  underdog takes them, and a line of 0 is a pick'em, listed only when it has picks (D-193).
- **All-time** (`scope="all"`): every season through the one asked. ROI and average CLV don't add
  across `model_record`'s per-season rows, so every all-time figure is tallied from the picks by
  the view's rules (`_Tally`), which a test holds to `model_record` on one season.
- **Percentages are 0–100** throughout, `model_record`'s scale; the backtest summary's fractions
  are converted. The 95% ranges are Wilson's (`engine.core.wilson_interval`, D-132), the
  break-even `engine.core.break_even(-110)`. A calibration bin's `gap` is hit rate minus
  predicted, in points (the board's sign: below zero is overconfident).
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel
from sqlalchemy import Connection, Row, text

from engine.core import BacktestSummary, break_even, wilson_interval
from engine.core.backtest_summary import RunRecord, Tally

from . import shell
from .shell import ShellOut
from .slate import SeasonType, SlateRulesOut, _rules, _rules_out
from .wave import Query

Scope = Literal["season", "all"]
Through = tuple[SeasonType, int]
QUERIES = ("shell", "record", "picks", "rules")
PRICE = -110  # market picks are priced at −110 (D-132)

_TIERS = ("A", "B", "C", None)
_BUCKETS = ("<2.5", "2.5-3.5", "3.5-5.0", "5.0-7.0", "7.0+")  # pick_outcomes' edge_bucket labels
_SIDES = ("favorite", "underdog", "pickem", None)


class PerfTallyOut(BaseModel):
    picks: int  # every current market pick, pending and void ones too
    wins: int
    losses: int
    pushes: int
    voids: int
    pending: int
    win_pct: float | None  # 0–100, pushes and voids out
    units: float
    roi_pct: float | None  # 0–100: units ÷ risked
    avg_clv: float | None  # points, over the non-void picks with a close


class PerfRecordOut(PerfTallyOut):
    win_pct_low: float | None  # Wilson's 95% range on the win %, 0–100
    win_pct_high: float | None


class PerfRowOut(PerfTallyOut):
    key: str | None  # a tier, edge bucket, conference or side; None: no tier or no conference


class PerfWeekOut(PerfTallyOut):
    season: int
    season_type: SeasonType
    week: int
    cumulative_units: float  # the season's (all-time: every season's) units through this week
    cumulative_graded: int  # wins and losses through this week: the backtest reference's picks


class PerfThroughOut(BaseModel):
    season: int
    season_type: SeasonType
    week: int


class BacktestAccuracyOut(BaseModel):
    games: int
    mae: float
    closing_mae: float


class BacktestTallyOut(BaseModel):
    picks: int
    wins: int
    losses: int
    pushes: int
    win_pct: float | None  # 0–100
    roi_pct: float | None  # 0–100


class BacktestRunOut(BacktestTallyOut):
    seasons: list[int]
    win_pct_low: float | None  # Wilson's 95% range, 0–100
    win_pct_high: float | None
    accuracy: BacktestAccuracyOut


class BacktestBucketOut(BacktestTallyOut):
    label: str


class BacktestTierOut(BacktestTallyOut):
    tier: Literal["A", "B", "C"]


class CalibrationBinOut(BaseModel):
    low_pct: float
    high_pct: float | None  # None: the top bin, 65%+
    count: int
    predicted_pct: float | None  # the bin's mean displayed cover probability; None when empty
    hit_rate_pct: float | None
    gap: float | None  # hit rate − predicted, points: below zero is overconfident


class GateOut(BaseModel):
    key: str
    name: str
    status: Literal["pass", "fail", "n/a"]
    detail: str


class BacktestOut(BaseModel):
    """The version's published summary (TASK-084), never added into the live numbers (D-071)."""

    validation: BacktestRunOut
    holdout: BacktestRunOut | None  # None: the version has no holdout run (v1.1's)
    accuracy: BacktestAccuracyOut  # the validation run's
    pick_buckets: list[BacktestBucketOut]
    pick_tiers: list[BacktestTierOut] | None  # None: published before the field (TASK-095)
    calibration: list[CalibrationBinOut]
    gates: list[GateOut]
    calibrated: bool  # the calibration gate passed


class PerformanceOut(BaseModel):
    scope: Scope
    season: int | None  # the season asked or shown; all-time runs through it
    seasons: list[int]  # the seasons with picks in these numbers
    through: PerfThroughOut | None  # the newest week counted; None with no live picks
    break_even_pct: float
    record: PerfRecordOut | None  # None: no live picks yet
    first_pick_at: datetime | None
    weeks: list[PerfWeekOut]  # oldest first
    tiers: list[PerfRowOut]
    buckets: list[PerfRowOut]
    conferences: list[PerfRowOut]  # most picks first, no conference last
    sides: list[PerfRowOut]  # favorite, underdog, then pick'em when it has picks
    backtest: BacktestOut | None
    rules: SlateRulesOut | None  # the shown version's pick rules (D-055)
    shell: ShellOut


# The asked season, else the shell's; the shown version is the shell's (shell.SHOWN reads its
# season). `through` bounds the asked season's weeks; NULL counts every week.
_PREFIX = f"""
    WITH {shell.COMING},
    {shell.SEASON},
    {shell.SHOWN},
    asked AS (
        SELECT coalesce(CAST(:season AS integer), (SELECT season FROM season)) AS season
    )"""

_THROUGH = """(
            CAST(:week AS integer) IS NULL
            OR ({alias}.season_type = 'postseason', {alias}.week)
                <= (CAST(:season_type AS text) = 'postseason', CAST(:week AS integer))
        )"""

# The asked season's weekly rows through the newest counted week, and that week's to-date, tier
# and bucket rows. Version, season, breakdown and week are grouping columns, which Postgres
# applies below the view's GROUP BY (as picks.RECORD_SQL).
RECORD_SQL = text(
    f"""{_PREFIX},
    newest AS (
        SELECT g.season_type, g.week
        FROM current_picks c
        JOIN games g ON g.id = c.game_id
        WHERE c.model_version_id = (SELECT id FROM shown)
            AND c.line_source = 'market'
            AND g.season = (SELECT season FROM asked)
            AND {_THROUGH.format(alias="g")}
        ORDER BY g.season_type = 'postseason' DESC, g.week DESC
        LIMIT 1
    )
    SELECT r.breakdown, r.season_type, r.week, r.tier, r.edge_bucket, r.picks, r.wins, r.losses,
        r.pushes, r.voids, r.pending, r.win_pct, r.units, r.roi_pct, r.avg_clv
    FROM model_record r
    WHERE r.model_version_id = (SELECT id FROM shown)
        AND r.season = (SELECT season FROM asked)
        AND r.breakdown = 'week'
        AND (r.season_type = 'postseason', r.week) <= (
            (SELECT season_type FROM newest) = 'postseason', (SELECT week FROM newest)
        )
    UNION ALL
    SELECT r.breakdown, r.season_type, r.week, r.tier, r.edge_bucket, r.picks, r.wins, r.losses,
        r.pushes, r.voids, r.pending, r.win_pct, r.units, r.roi_pct, r.avg_clv
    FROM model_record r
    WHERE r.model_version_id = (SELECT id FROM shown)
        AND r.season = (SELECT season FROM asked)
        AND r.breakdown IN ('to_date', 'tier', 'bucket')
        AND r.season_type = (SELECT season_type FROM newest)
        AND r.week = (SELECT week FROM newest)
    """
)

_PICK_COLUMNS = """
        o.season, o.season_type, o.week, o.side, o.line, o.tier, o.edge_bucket, o.result,
        o.units, o.risked, o.clv, o.created_at, ts.conference
    FROM pick_outcomes o
    JOIN games g ON g.id = o.game_id
    LEFT JOIN team_seasons ts
        ON ts.team_id = CASE o.side WHEN 'home' THEN g.home_team_id ELSE g.away_team_id END
        AND ts.season = g.season
    WHERE o.model_version_id = (SELECT id FROM shown)
        AND o.is_current
        AND o.line_source = 'market'"""

# The asked season's current market picks through `through`: the season's games are listed first,
# so the view reaches the picks index by version and game (as picks.PICKS_SQL).
SEASON_PICKS_SQL = text(
    f"""{_PREFIX}
    SELECT {_PICK_COLUMNS}
        AND o.game_id = ANY(ARRAY(
            SELECT g.id
            FROM games g
            WHERE g.sport_id = :sport
                AND g.season = (SELECT season FROM asked)
                AND {_THROUGH.format(alias="g")}
        ))
    """
)

# Every season's current market picks through the asked season and `through`: the version's
# picks are most of what the filter would list, so the view is read by version alone.
ALL_PICKS_SQL = text(
    f"""{_PREFIX}
    SELECT {_PICK_COLUMNS}
        AND (
            o.season < (SELECT season FROM asked)
            OR (o.season = (SELECT season FROM asked) AND {_THROUGH.format(alias="o")})
        )
    """
)


# The shown version's spec and its newest succeeded weekly run's fitted params, whose choices
# resolve a tuned pick setting. A version with no run keeps its row.
RULES_SQL = text(
    f"""{_PREFIX}
    SELECT v.spec, r.fitted_params
    FROM shown s
    JOIN model_versions v ON v.id = s.id
    LEFT JOIN LATERAL (
        SELECT fitted_params
        FROM model_runs
        WHERE model_version_id = v.id
            AND run_type = 'scheduled'
            AND status = 'succeeded'
            AND finished_at <= :now
        ORDER BY finished_at DESC, id DESC
        LIMIT 1
    ) r ON true
    """
)


def queries(
    now: datetime,
    sport: str = shell.SPORT,
    season: int | None = None,
    through: Through | None = None,
    scope: Scope = "season",
) -> dict[str, Query]:
    """The wave's statements by name: the shell, and for a season `model_record`'s rows; the
    picks and the pick rules either way."""
    season_type, week = through if through is not None else (None, None)
    params = {"now": now, "sport": sport, "season": season, "season_type": season_type,
              "week": week}  # fmt: skip
    found: dict[str, Query] = {"shell": shell.query(now, sport)}
    if scope == "season":
        found["record"] = (RECORD_SQL, params)
        found["picks"] = (SEASON_PICKS_SQL, params)
    else:
        found["picks"] = (ALL_PICKS_SQL, params)
    found["rules"] = (RULES_SQL, params)
    return found


def _float(value: Decimal | float | None) -> float | None:
    return None if value is None else float(value)


def _pct(value: float | None) -> float | None:
    return None if value is None else 100 * value


def _range(wins: int, losses: int) -> tuple[float | None, float | None]:
    bounds = wilson_interval(wins, losses)
    return (None, None) if bounds is None else (100 * bounds[0], 100 * bounds[1])


# The live tally


@dataclass
class _Tally:
    """`model_record`'s rules over pick rows: pushes in W-L-P, out of win %; ROI = units ÷
    risked (a push and a void risk 0, a pending pick nothing yet); CLV averaged over non-void
    picks with a close."""

    picks: int = 0
    wins: int = 0
    losses: int = 0
    pushes: int = 0
    voids: int = 0
    pending: int = 0
    units: Decimal = Decimal(0)
    risked: Decimal | None = None
    clvs: list[Decimal] = field(default_factory=lambda: [])

    def add(self, row: Row[Any]) -> None:
        self.picks += 1
        match row.result:
            case "won":
                self.wins += 1
            case "lost":
                self.losses += 1
            case "push":
                self.pushes += 1
            case "void":
                self.voids += 1
            case _:
                self.pending += 1
        if row.units is not None:
            self.units += row.units
        if row.risked is not None:
            self.risked = (self.risked or Decimal(0)) + row.risked
        if row.result != "void" and row.clv is not None:
            self.clvs.append(row.clv)

    def fields(self) -> dict[str, Any]:
        graded = self.wins + self.losses
        return {
            "picks": self.picks,
            "wins": self.wins,
            "losses": self.losses,
            "pushes": self.pushes,
            "voids": self.voids,
            "pending": self.pending,
            "win_pct": 100 * self.wins / graded if graded else None,
            "units": float(self.units),
            "roi_pct": float(100 * self.units / self.risked) if self.risked else None,
            "avg_clv": float(sum(self.clvs) / len(self.clvs)) if self.clvs else None,
        }


def _tallies(rows: Iterable[Row[Any]], key: Callable[[Row[Any]], Any]) -> dict[Any, _Tally]:
    found: dict[Any, _Tally] = {}
    for row in rows:
        found.setdefault(key(row), _Tally()).add(row)
    return found


def _view_fields(row: Row[Any]) -> dict[str, Any]:
    """A `model_record` row, as `_Tally.fields` gives a tally."""
    return {
        "picks": row.picks,
        "wins": row.wins,
        "losses": row.losses,
        "pushes": row.pushes,
        "voids": row.voids,
        "pending": row.pending,
        "win_pct": _float(row.win_pct),
        "units": float(row.units),
        "roi_pct": _float(row.roi_pct),
        "avg_clv": _float(row.avg_clv),
    }


def _record(fields: Mapping[str, Any]) -> PerfRecordOut:
    low, high = _range(fields["wins"], fields["losses"])
    return PerfRecordOut(**fields, win_pct_low=low, win_pct_high=high)


def _side(row: Row[Any]) -> str | None:
    """Favorite: laying points at the line picked at (`line` is the home spread). The engine never
    writes a spread pick without a line, but the column allows it: such a pick is listed under
    None, so the breakdown still sums to the season (schema review)."""
    if row.line is None:
        return None
    laid = -row.line if row.side == "home" else row.line
    return "favorite" if laid > 0 else "underdog" if laid < 0 else "pickem"


def _rows(fields: Mapping[Any, Mapping[str, Any]], order: Sequence[Any]) -> list[PerfRowOut]:
    return [PerfRowOut(key=k, **fields[k]) for k in order if k in fields]


def _conferences(rows: Sequence[Row[Any]]) -> list[PerfRowOut]:
    tallies = _tallies(rows, lambda r: r.conference)
    order = sorted(tallies, key=lambda k: (k is None, -tallies[k].picks, k or ""))
    return _rows({k: t.fields() for k, t in tallies.items()}, order)


def _weeks(season_rows: Sequence[tuple[int, str, int, dict[str, Any]]]) -> list[PerfWeekOut]:
    """Each week's fields, oldest first, with the running units and graded picks."""
    weeks: list[PerfWeekOut] = []
    units, graded = Decimal(0), 0
    ordered = sorted(season_rows, key=lambda w: (w[0], w[1] == "postseason", w[2]))
    for season, season_type, week, fields in ordered:
        units += Decimal(str(fields["units"]))
        graded += fields["wins"] + fields["losses"]
        weeks.append(PerfWeekOut(
            season=season, season_type=season_type, week=week,  # type: ignore[arg-type]
            cumulative_units=float(units), cumulative_graded=graded, **fields,
        ))  # fmt: skip
    return weeks


# The backtest


def _backtest_tally(t: Tally) -> dict[str, Any]:
    return {
        "picks": t.picks,
        "wins": t.wins,
        "losses": t.losses,
        "pushes": t.pushes,
        "win_pct": _pct(t.win_pct),
        "roi_pct": _pct(t.roi),
    }


def _run(run: RunRecord) -> BacktestRunOut:
    low, high = _range(run.wins, run.losses)
    return BacktestRunOut(
        **_backtest_tally(run),
        seasons=list(run.seasons),
        win_pct_low=low,
        win_pct_high=high,
        accuracy=BacktestAccuracyOut(**run.accuracy.model_dump()),
    )


def backtest_from(summary: BacktestSummary | None) -> BacktestOut | None:
    if summary is None:
        return None
    return BacktestOut(
        validation=_run(summary.validation),
        holdout=None if summary.holdout is None else _run(summary.holdout),
        accuracy=BacktestAccuracyOut(**summary.accuracy.model_dump()),
        pick_buckets=[
            BacktestBucketOut(label=b.label, **_backtest_tally(b)) for b in summary.pick_buckets
        ],
        pick_tiers=None
        if summary.pick_tiers is None
        else [BacktestTierOut(tier=t.tier, **_backtest_tally(t)) for t in summary.pick_tiers],
        calibration=[
            CalibrationBinOut(
                low_pct=100 * b.low,
                high_pct=_pct(b.high),
                count=b.count,
                predicted_pct=_pct(b.predicted),
                hit_rate_pct=_pct(b.hit_rate),
                gap=None if b.off is None else -b.off,
            )
            for b in summary.calibration
        ],
        gates=[GateOut(**g.model_dump()) for g in summary.gates],
        calibrated=summary.calibrated,
    )


# The response


def performance_from(
    found: Mapping[str, list[Row[Any]]],
    now: datetime,
    season: int | None = None,
    scope: Scope = "season",
) -> PerformanceOut:
    shell_row = found["shell"][0]
    shell_out = shell.shell_from(shell_row, now)
    picks = found["picks"]
    sides = {k: t.fields() for k, t in _tallies(picks, _side).items()}

    record = through = None
    weeks: list[PerfWeekOut] = []
    if scope == "season":
        asked = season if season is not None else shell_out.season
        rows = found["record"]
        to_date = next((r for r in rows if r.breakdown == "to_date"), None)
        if to_date is not None and asked is not None:
            record = _record(_view_fields(to_date))
            through = PerfThroughOut(season=asked, season_type=to_date.season_type,
                                     week=to_date.week)  # fmt: skip
            weeks = _weeks([(asked, r.season_type, r.week, _view_fields(r))
                            for r in rows if r.breakdown == "week"])  # fmt: skip
        tiers = {r.tier: _view_fields(r) for r in rows if r.breakdown == "tier"}
        buckets = {r.edge_bucket: _view_fields(r) for r in rows if r.breakdown == "bucket"}
    else:
        asked = season if season is not None else shell_out.season
        by_week = _tallies(picks, lambda r: (r.season, r.season_type, r.week))
        if picks:
            record = _record(_tallies(picks, lambda _: None)[None].fields())
            weeks = _weeks([(*k, t.fields()) for k, t in by_week.items()])
            newest = weeks[-1]
            through = PerfThroughOut(season=newest.season, season_type=newest.season_type,
                                     week=newest.week)  # fmt: skip
        tiers = {k: t.fields() for k, t in _tallies(picks, lambda r: r.tier).items()}
        buckets = {k: t.fields() for k, t in _tallies(picks, lambda r: r.edge_bucket).items()}

    version = found["rules"][0] if found["rules"] else None
    rules = _rules(version.spec, version.fitted_params or {}) if version else None

    return PerformanceOut(
        scope=scope,
        season=asked,
        seasons=sorted({r.season for r in picks}) if record is not None else [],
        through=through,
        break_even_pct=100 * break_even(PRICE),
        record=record,
        first_pick_at=min((r.created_at for r in picks), default=None),
        weeks=weeks,
        tiers=_rows(tiers, _TIERS),
        buckets=_rows(buckets, _BUCKETS),
        conferences=_conferences(picks),
        sides=_rows(sides, _SIDES),
        backtest=backtest_from(shell._summary(shell_row.backtest_metrics)),
        rules=_rules_out(rules),
        shell=shell_out,
    )


def load(
    conn: Connection,
    now: datetime,
    sport: str = shell.SPORT,
    season: int | None = None,
    through: Through | None = None,
    scope: Scope = "season",
) -> PerformanceOut:
    """Performance on one connection (tests read it inside their rolled-back transaction)."""
    found = {
        name: list(conn.execute(sql, dict(params)).all())
        for name, (sql, params) in queries(now, sport, season, through, scope).items()
    }
    return performance_from(found, now, season, scope)
