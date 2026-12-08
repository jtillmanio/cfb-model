"""The app shell's data, carried in every screen endpoint's response (TASK-054 draws it): the
season and coming week, the shown model version and its season record, when lines were last
pulled and whether they're stale, and the week's pick count. One statement, so a screen spends
one query of its budget on it (docs/02-architecture.md › Components › 2).

- **Coming week:** the week of the earliest game cutoff still to come (`kickoff_at`, or the end
  of `game_date` in Eastern time when the kickoff is TBA, as `current_picks`), the regular season
  first on a tie (D-150's `due_weeks`). None once every stored game has started: the season is
  then the last one with games and its record is `final`.
- **Shown version:** the (sport, `spread`) `production` version, else the newest `candidate` with
  a `succeeded` `scheduled` run that season (production's v1.0 is paper-traded as `candidate`,
  D-144). M23's model switcher replaces this (D-147).
- **Record:** `model_record`'s newest `to_date` row for the version and season (D-142: the newest
  week's to-date row is the season; `win_pct` 0–100). The newest week is found first, from the
  version's current market picks, and the view is read for that week alone, so no other week's
  to-date row is graded (TASK-083).
- **Lines updated:** the newest `snapshot` `captured_at` up to now on the season's games (each
  `lines` pull inserts a row per book at its `captured_at`; a later one, at a fixture time before
  it, hasn't happened yet). **Stale:** more than 24 h before now while a week
  is still to come (docs/02 › Non-functional requirements, D-096); exactly 24 h is not stale.
- **Calibrated** (TASK-085): the shown version's newest `succeeded` `backtest` run finished by
  now (D-189) has a calibration gate of `pass`; its gate failing or `n/a`, no summary, or one that
  doesn't parse is not calibrated, and every screen shows the "uncalibrated" label (F-37 AC-2,
  04 § 9.4). While not calibrated, `calibration_bin` is the bin the banner quotes
  (`BacktestSummary.quoted_bin`: the failing bin with the most games), else None.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ValidationError
from sqlalchemy import Connection, Row, TextClause, text

from engine.core import BacktestSummary

SPORT = "cfb"
STALE_AFTER = timedelta(hours=24)


class ShellModelOut(BaseModel):
    name: str
    version: str


class ShellRecordOut(BaseModel):
    wins: int
    losses: int
    pushes: int
    win_pct: float | None
    units: float
    avg_clv: float | None


class ShellBinOut(BaseModel):
    """A calibration bin of the shown version's backtest (fractions, as the summary holds them)."""

    low: float
    high: float | None  # None: the top bin, 65%+
    count: int
    predicted: float | None  # the bin's mean displayed cover probability
    hit_rate: float | None


class ShellOut(BaseModel):
    season: int | None
    season_type: Literal["regular", "postseason"] | None
    week: int | None
    model: ShellModelOut | None
    record: ShellRecordOut | None
    record_label: Literal["live", "final"] | None
    lines_updated_at: datetime | None
    stale: bool
    picks: int | None
    # The off-season (no coming week): the next season and its first week still ahead, from
    # `seasons.weeks` (D-164). None in season, or when no later season's calendar is stored.
    next_season: int | None
    next_week: int | None
    # Whether the shown version's cover probabilities are calibrated (its backtest's calibration
    # gate passed): False turns on the "uncalibrated" label on every screen.
    calibrated: bool
    calibration_bin: ShellBinOut | None  # the bin the label's banner quotes while uncalibrated


# Each CTE reads only the ones before it, and each is one row at most. The record and pick reads
# filter the views by scalar subqueries, which Postgres applies at the picks scan (the views'
# partitions and GROUP BY hold the version and season), so only the shown version is graded.
CUTOFF = "coalesce(g.kickoff_at, (g.game_date + 1)::timestamp AT TIME ZONE 'America/New_York')"

# The coming week and the shown version, shared with the other screens' statements (slate.py) so
# every screen agrees with its shell. `SHOWN` reads `SEASON`, which reads `COMING`.
COMING = f"""coming AS (
        SELECT g.season, g.season_type, g.week
        FROM games g
        WHERE g.sport_id = :sport AND {CUTOFF} > :now
        ORDER BY {CUTOFF}, g.season_type = 'postseason', g.week
        LIMIT 1
    )"""

# The season the shown version is chosen for: the coming week's, else the latest with games.
SEASON = """season AS (
        SELECT coalesce(
            (SELECT season FROM coming),
            (SELECT max(season) FROM games WHERE sport_id = :sport)
        ) AS season
    )"""

SHOWN = """shown AS (
        SELECT v.id, v.name, v.version
        FROM model_versions v
        WHERE v.sport_id = :sport
            AND v.market = 'spread'
            AND v.deleted_at IS NULL
            AND (
                v.status = 'production'
                OR (
                    v.status = 'candidate'
                    AND EXISTS (
                        SELECT 1
                        FROM model_runs r
                        WHERE r.model_version_id = v.id
                            AND r.run_type = 'scheduled'
                            AND r.status = 'succeeded'
                            AND r.season = (SELECT season FROM season)
                    )
                )
            )
        ORDER BY v.status = 'production' DESC, v.created_at DESC, v.id DESC
        LIMIT 1
    )"""

# The earliest week still ahead in a season after `season`, only with no coming week (D-164).
# CFBD's calendar `start` is UTC ISO text; weeks are numbered as CFBD does (opening Saturday: 1).
NEXT_WEEK = """next_week AS (
        SELECT s.year AS season, (w.value ->> 'week')::int AS week,
            (w.value ->> 'start')::timestamptz AS start
        FROM seasons s
        CROSS JOIN LATERAL jsonb_array_elements(s.weeks) AS w
        WHERE s.sport_id = :sport
            AND s.year > (SELECT season FROM season)
            AND (w.value ->> 'start')::timestamptz > :now
            AND NOT EXISTS (SELECT 1 FROM coming)
        ORDER BY start, s.year
        LIMIT 1
    )"""

SHELL_SQL = text(
    f"""
    WITH {COMING},
    {SEASON},
    {SHOWN},
    {NEXT_WEEK},
    newest AS (
        SELECT g.season_type, g.week
        FROM current_picks c
        JOIN games g ON g.id = c.game_id
        WHERE c.model_version_id = (SELECT id FROM shown)
            AND c.line_source = 'market'
            AND g.season = (SELECT season FROM season)
        ORDER BY g.season_type = 'postseason' DESC, g.week DESC
        LIMIT 1
    ),
    record AS (
        SELECT r.wins, r.losses, r.pushes, r.win_pct, r.units, r.avg_clv
        FROM model_record r
        WHERE r.model_version_id = (SELECT id FROM shown)
            AND r.season = (SELECT season FROM season)
            AND r.breakdown = 'to_date'
            AND r.season_type = (SELECT season_type FROM newest)
            AND r.week = (SELECT week FROM newest)
        ORDER BY r.season_type = 'postseason' DESC, r.week DESC
        LIMIT 1
    ),
    week_picks AS (
        SELECT count(*) AS n
        FROM current_picks c
        JOIN games g ON g.id = c.game_id
        WHERE c.model_version_id = (SELECT id FROM shown)
            AND c.line_source = 'market'
            AND (g.season, g.season_type, g.week)
                = (SELECT season, season_type, week FROM coming)
    ),
    backtest AS (
        SELECT r.metrics
        FROM model_runs r
        WHERE r.model_version_id = (SELECT id FROM shown)
            AND r.run_type = 'backtest'
            AND r.status = 'succeeded'
            AND r.finished_at <= :now
        ORDER BY r.finished_at DESC, r.id DESC
        LIMIT 1
    ),
    lines AS (
        SELECT max(l.captured_at) AS at
        FROM line_snapshots l
        JOIN games g ON g.id = l.game_id
        WHERE l.kind = 'snapshot'
            AND l.captured_at <= :now
            AND g.sport_id = :sport
            AND g.season = (SELECT season FROM season)
    )
    SELECT
        s.season,
        c.season_type,
        c.week,
        sh.name AS model_name,
        sh.version AS model_version,
        rec.wins,
        rec.losses,
        rec.pushes,
        rec.win_pct,
        rec.units,
        rec.avg_clv,
        (SELECT n FROM week_picks) AS picks,
        (SELECT at FROM lines) AS lines_updated_at,
        nw.season AS next_season,
        nw.week AS next_week,
        nw.start AS next_start,
        (SELECT metrics FROM backtest) AS backtest_metrics
    FROM season s
    LEFT JOIN coming c ON true
    LEFT JOIN shown sh ON true
    LEFT JOIN record rec ON true
    LEFT JOIN next_week nw ON true
    """
)


def query(now: datetime, sport: str = SPORT) -> tuple[TextClause, dict[str, Any]]:
    """The statement and its parameters, for a screen's wave (wave.run_wave)."""
    return SHELL_SQL, {"now": now, "sport": sport}


def _float(value: Decimal | float | None) -> float | None:
    return None if value is None else float(value)


def _summary(metrics: Any) -> BacktestSummary | None:
    if metrics is None:
        return None
    try:
        return BacktestSummary.model_validate(metrics)
    except ValidationError:
        return None


def shell_from(row: Row[Any], now: datetime) -> ShellOut:
    has_week = row.week is not None
    has_model = row.model_name is not None
    record = None
    if row.wins is not None:
        record = ShellRecordOut(
            wins=row.wins,
            losses=row.losses,
            pushes=row.pushes,
            win_pct=_float(row.win_pct),
            units=float(row.units),
            avg_clv=_float(row.avg_clv),
        )
    updated = row.lines_updated_at
    summary = _summary(row.backtest_metrics)
    calibrated = summary is not None and summary.calibrated
    quoted = None if summary is None or calibrated else summary.quoted_bin()
    shown_bin = None
    if quoted is not None:
        shown_bin = ShellBinOut(
            low=quoted.low,
            high=quoted.high,
            count=quoted.count,
            predicted=quoted.predicted,
            hit_rate=quoted.hit_rate,
        )
    return ShellOut(
        season=row.season,
        season_type=row.season_type,
        week=row.week,
        model=ShellModelOut(name=row.model_name, version=row.model_version) if has_model else None,
        record=record,
        record_label=None if record is None else ("live" if has_week else "final"),
        lines_updated_at=updated,
        stale=has_week and updated is not None and now - updated > STALE_AFTER,
        picks=row.picks if has_week and has_model else None,
        next_season=row.next_season,
        next_week=row.next_week,
        calibrated=calibrated,
        calibration_bin=shown_bin,
    )


def load(conn: Connection, now: datetime, sport: str = SPORT) -> ShellOut:
    """The shell on one connection (tests read it inside their rolled-back transaction)."""
    sql, params = query(now, sport)
    return shell_from(conn.execute(sql, params).one(), now)
