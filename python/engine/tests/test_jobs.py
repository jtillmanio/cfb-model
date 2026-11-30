"""`engine job results|lines` and their workflows (TASK-022): which weeks a job pulls, staging the
season in a scratch lake, never publishing past a failed check, and the workflow files' triggers.
CFBD is an httpx.MockTransport serving the lake fixture's 2025 week-1 records; Postgres is faked,
since publishing itself is TASK-020's (test_publish_staging.py)."""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from lake_fixture import FIXTURE, engine, write, write_fixture
from sqlalchemy import Connection, text

from db.config import repo_root
from db.release import script_directory, single_head
from engine import jobs
from engine.ingest import backfill
from engine.ingest.cfbd import CallBudget, CfbdClient
from engine.ingest.endpoints import ENDPOINTS
from engine.ingest.lake import LocalLake, raw_folder, raw_key

SUNDAY = "2025-08-24T10:00:00Z"  # 06:00 ET, the morning after the fixture's week-1 games
PROD = "postgresql://jobs:secret@ep-prod.example.neon.tech/cfb"
WORKFLOWS = repo_root() / ".github" / "workflows"
# The fixture's week-1 files a job pulls: written by the fake CFBD instead.
PULLED = {"games", "games_teams", "stats_game_advanced", "plays", "drives", "lines"}


def records(endpoint: str) -> list[Any]:
    (raw,) = [v for k, v in FIXTURE.items() if k.startswith(f"raw/cfbd/{endpoint}/")]
    return raw["records"]


PATHS = {e.path: name for name, e in ENDPOINTS.items()}


@pytest.fixture
def r2(empty_lake: LocalLake, monkeypatch: pytest.MonkeyPatch) -> LocalLake:
    """The shared lake: the fixture minus the files the job pulls, on the Sunday after week 1."""
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("FIXTURE_NOW", SUNDAY)
    monkeypatch.setenv("CFBD_API_KEY", "")
    write_fixture(
        empty_lake,
        {k: v for k, v in FIXTURE.items() if k.split("/")[2] not in PULLED},
    )
    return empty_lake


def serve(
    lake: LocalLake,
    monkeypatch: pytest.MonkeyPatch,
    games: Callable[[list[Any]], list[Any]],
    calendar: Callable[[int], list[Any]] | None = None,
) -> list[str]:
    """Route the job's CFBD client to the fixture's records, `/games` passed through `games` and
    `/calendar` from `calendar(year)` when given. A calendar request is logged with its year."""
    requests: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        name = PATHS[request.url.path]
        if name == "calendar":
            year = int(request.url.params["year"])
            requests.append(f"calendar year={year}")
            return httpx.Response(200, json=calendar(year) if calendar else records(name))
        requests.append(f"{name} week={request.url.params.get('week')}")
        body = games(records("games")) if name == "games" else records(name)
        return httpx.Response(200, json=body)

    http = httpx.Client(base_url="https://cfbd.test", transport=httpx.MockTransport(handler))
    client = CfbdClient("key", CallBudget(lake), http)
    monkeypatch.setattr(backfill, "client_for", lambda _lake: client)
    return requests


class Published:
    def __init__(self) -> None:
        self.staging: list[str] = []
        self.opened: list[str] = []
        self.steps: list[str] = []  # each transaction's begin and commit, and what ran in it
        self.isolation: list[str] = []


def fake_postgres(monkeypatch: pytest.MonkeyPatch, published: Published) -> None:
    @contextmanager
    def begin() -> Iterator[str]:
        published.steps.append("begin")
        yield "conn"
        published.steps.append("commit")

    class Engine:
        def execution_options(self, isolation_level: str) -> Engine:
            published.isolation.append(isolation_level)
            return self

        def begin(self) -> Any:
            return begin()

        def dispose(self) -> None:
            pass

    def make_engine(url: str) -> Engine:
        published.opened.append(url)
        return Engine()

    def publish_lake(lake: LocalLake, conn: str, *, report: Any) -> dict[str, int]:
        assert report.ok
        published.staging = lake.walk("staging")
        published.steps.append("publish")
        return {"teams": 9, "games": 5, "line_snapshots": 12}

    def reevaluate(conn: str, season: int, now: datetime) -> list[jobs.Repicked]:
        published.steps.append("reevaluate")
        return []

    monkeypatch.setattr(jobs, "make_engine", make_engine)
    monkeypatch.setattr(jobs, "publish_lake", publish_lake)
    monkeypatch.setattr(jobs, "reevaluate", reevaluate)


def refuse_postgres(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("a failed check must stop the job before Postgres")

    monkeypatch.setattr(jobs, "make_engine", refuse)
    monkeypatch.setattr(jobs, "publish_lake", refuse)


def live(monkeypatch: pytest.MonkeyPatch) -> None:
    """Production at PROD, its schema at the code's head: the guard's own tests are below."""
    monkeypatch.setenv("LIVE", "true")
    monkeypatch.setenv("PRODUCTION_DATABASE_URL_UNPOOLED", PROD)
    monkeypatch.setattr(jobs, "require_schema", lambda _url: None)


def ledger(lake: LocalLake) -> dict[str, int]:
    return json.loads(lake.read_text("cfbd_calls.json") or "{}")


# AC-2: ingest → transform → check → publish, and a failed check never publishes


def test_failed_check_never_publishes(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    def unscored_final(games: list[Any]) -> list[Any]:
        return [{**games[0], "homePoints": None}, *games[1:]]

    serve(r2, monkeypatch, unscored_final)
    refuse_postgres(monkeypatch)
    live(monkeypatch)
    summary = tmp_path / "summary.md"

    assert engine("job", "results", "--target", "live", "--summary", str(summary)) == 1

    text = summary.read_text(encoding="utf-8")
    assert "Nothing published" in text
    assert "FAIL final_has_score" in text
    assert r2.walk("staging") == []


def test_job_publishes_scratch_staging_under_live(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    requests = serve(r2, monkeypatch, lambda games: games)
    published = Published()
    fake_postgres(monkeypatch, published)
    live(monkeypatch)
    summary = tmp_path / "summary.md"

    assert engine("job", "results", "--target", "live", "--summary", str(summary)) == 0

    # The season /games file was missing, then the week's six endpoints, /games first.
    assert requests == [
        "games week=None",
        *(f"{name} week=1" for name in jobs.PULLS["results"]),
    ]
    assert ledger(r2) == {"2025-08": 7}
    assert published.opened == [PROD]
    assert "staging/games.parquet" in published.staging
    assert r2.walk("staging") == []  # the shared lake's staging/ is never written
    text = summary.read_text(encoding="utf-8")
    assert "CFBD calls this run: 7" in text
    assert "CFBD calls in 2025-08: 7/5000" in text
    assert "| teams | 10 | 9 |" in text  # /games fills in a team /teams lacks
    assert "| line_snapshots |" in text


def test_job_finds_due_weeks_in_an_r2_lake(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The scheduled runs read R2 through S3Lake, whose walk and list add their own "/".
    from moto import mock_aws

    from engine.ingest.lake import S3Lake, open_lake

    monkeypatch.setenv("LAKE_URI", "s3://cfb-lake-test")
    monkeypatch.setenv("R2_ACCOUNT_ID", "acct")
    monkeypatch.setenv("R2_DATA_LAKE_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("R2_DATA_LAKE_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("MOTO_S3_CUSTOM_ENDPOINTS", "https://acct.r2.cloudflarestorage.com")
    with mock_aws():
        lake = open_lake()
        assert isinstance(lake, S3Lake)
        lake.client.create_bucket(
            Bucket="cfb-lake-test", CreateBucketConfiguration={"LocationConstraint": "auto"}
        )
        for key in r2.walk("raw"):
            lake.write_new(key, r2.read(key))
        requests = serve(lake, monkeypatch, lambda games: games)  # type: ignore[arg-type]
        fake_postgres(monkeypatch, Published())
        live(monkeypatch)

        assert engine("job", "results", "--target", "live") == 0

        assert requests[-len(jobs.PULLS["results"]) :] == [
            f"{name} week=1" for name in jobs.PULLS["results"]
        ]


def test_a_new_season_keeps_team_and_venue_attributes(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 2026's first job: /teams and /venues are saved only under 2025 (the backfill files /venues
    # once). A scratch lake without them would stage teams and venues from /games alone, and the
    # upsert would write NULL mascots, colors and venue cities over production's rows.
    monkeypatch.setenv("FIXTURE_NOW", "2026-08-23T10:00:00Z")  # the Sunday a year on
    year = timedelta(days=364)

    def next_season(games: list[Any]) -> list[Any]:
        return [
            {**g, "season": 2026, "startDate": (datetime.fromisoformat(g["startDate"]) + year)
             .isoformat()}
            for g in games
        ]

    requests = serve(r2, monkeypatch, next_season)
    staged: dict[str, list[dict[str, Any]]] = {}

    def capture(lake: LocalLake, conn: str, *, report: Any) -> dict[str, int]:
        import io

        import pyarrow.parquet as pq

        for name in ("teams", "venues"):
            data = io.BytesIO(lake.read(f"staging/{name}.parquet"))
            staged[name] = pq.read_table(data).to_pylist()
        return {}

    fake_postgres(monkeypatch, Published())
    monkeypatch.setattr(jobs, "publish_lake", capture)
    live(monkeypatch)

    engine("job", "results", "--target", "live")

    assert "teams week=None" in requests  # the new season's /teams, pulled once
    venues = {str(v["id"]): v for v in records("venues")}
    cities = {str(v["source_id"]): v["city"] for v in staged["venues"]}
    assert venues and all(cities[i] == v["city"] for i, v in venues.items())
    teams = {str(t["id"]): t for t in records("teams")}
    mascots = {str(t["source_id"]): t["mascot"] for t in staged["teams"]}
    assert teams and all(mascots[i] == t["mascot"] for i, t in teams.items())


def test_a_second_run_reuses_final_files(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    requests = serve(r2, monkeypatch, lambda games: games)
    fake_postgres(monkeypatch, Published())
    live(monkeypatch)
    assert engine("job", "results", "--target", "live") == 0
    monkeypatch.setenv("FIXTURE_NOW", "2025-08-25T10:00:00Z")  # Monday: the week has settled
    assert engine("job", "results", "--target", "live") == 0
    assert engine("job", "results", "--target", "live") == 0

    week_pulls = [r for r in requests if r.endswith("week=1")]
    assert len(week_pulls) == 2 * len(jobs.PULLS["results"])  # Sunday's and Monday's, not the third


# TASK-065: the next season's calendar in the off-season

OFF_SEASON = "2026-02-15T13:00:00Z"  # Sun 08:00 ET: every 2025 game, the title game too, is played
CALENDAR_DATES = ("startDate", "endDate", "firstGameStart", "lastGameStart")


def calendar_of(year: int) -> list[Any]:
    """The fixture's 2025 calendar moved to `year` in whole weeks, so weekdays hold: 2026's
    opens on Saturday 2026-08-22."""
    by = timedelta(weeks=52 * (year - 2025))
    return [
        {
            **w,
            "season": year,
            **{
                k: (datetime.fromisoformat(w[k]) + by).strftime("%Y-%m-%dT%H:%M:%S.000Z")
                for k in CALENDAR_DATES
            },
        }
        for w in records("calendar")
    ]


def a_year_on(games: list[Any]) -> list[Any]:
    return [
        {**g, "season": g["season"] + 1,
         "startDate": (datetime.fromisoformat(g["startDate"]) + timedelta(weeks=52)).isoformat()}
        for g in games
    ]  # fmt: skip


@pytest.fixture
def off_season(empty_lake: LocalLake, monkeypatch: pytest.MonkeyPatch) -> LocalLake:
    """The shared lake in February: every fixture file, 2025's week 1 settled long ago."""
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("FIXTURE_NOW", OFF_SEASON)
    monkeypatch.setenv("CFBD_API_KEY", "")
    write_fixture(empty_lake)
    return empty_lake


def calendars(requests: list[str]) -> list[str]:
    return [r for r in requests if r.startswith("calendar")]


def publish_into(monkeypatch: pytest.MonkeyPatch, conn: Connection) -> None:
    """The job's real publish, into the rolled-back test connection; re-picking is faked."""

    @contextmanager
    def begin() -> Iterator[Connection]:
        yield conn

    class Engine:
        def execution_options(self, isolation_level: str) -> Engine:
            return self

        def begin(self) -> Any:
            return begin()

        def dispose(self) -> None:
            pass

    monkeypatch.setattr(jobs, "make_engine", lambda _url: Engine())
    monkeypatch.setattr(jobs, "reevaluate", lambda _conn, _season, _now: [])


def test_after_the_title_game_lines_pulls_the_next_calendar(
    off_season: LocalLake, monkeypatch: pytest.MonkeyPatch, db_conn: Connection, tmp_path: Path
) -> None:
    """TASK-065 AC-1: in February the job pulls 2026's calendar (no games), and the publish
    writes its `seasons` row, whose earliest week to come is what `/slate` gives as
    `next_kickoff_at` (D-164, TASK-062's test_the_offseason_slate_carries_the_next_kickoff)."""
    requests = serve(off_season, monkeypatch, lambda games: games, calendar_of)
    publish_into(monkeypatch, db_conn)
    live(monkeypatch)
    summary = tmp_path / "summary.md"

    assert engine("job", "lines", "--target", "live", "--summary", str(summary)) == 0

    assert calendars(requests) == ["calendar year=2026"]
    assert off_season.walk("raw/cfbd/games/season=2026") == []  # the calendar alone, no games
    weeks = db_conn.execute(
        text("SELECT weeks FROM seasons WHERE year = 2026 AND source = 'cfbd'")
    ).scalar_one()
    assert [(w["season_type"], w["week"], w["start"]) for w in weeks] == [
        ("regular", 1, "2026-08-22T07:00:00Z"),
        ("regular", 2, "2026-09-01T07:00:00Z"),
        ("regular", 3, "2026-09-07T07:00:00Z"),
        ("postseason", 1, "2026-12-12T08:00:00Z"),
    ]
    now = datetime.fromisoformat(OFF_SEASON)
    first = min(
        (w for w in weeks if datetime.fromisoformat(w["start"]) > now),
        key=lambda w: w["start"],
    )
    assert first["start"] == "2026-08-22T07:00:00Z"  # Saturday, the opening day
    assert datetime.fromisoformat(first["start"]).weekday() == 5
    assert "Next season's calendar: 2026, 4 weeks" in summary.read_text(encoding="utf-8")


def test_a_stored_next_calendar_costs_no_call(
    off_season: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    """TASK-065 AC-2: once 2026's calendar is saved, the next day's run makes no CFBD call."""
    requests = serve(off_season, monkeypatch, lambda games: games, calendar_of)
    published = Published()
    fake_postgres(monkeypatch, published)
    live(monkeypatch)
    assert engine("job", "lines", "--target", "live") == 0
    assert calendars(requests) == ["calendar year=2026"]
    spent, before = ledger(off_season), len(requests)

    monkeypatch.setenv("FIXTURE_NOW", "2026-02-16T13:00:00Z")
    assert engine("job", "lines", "--target", "live") == 0
    assert engine("job", "results", "--target", "live") == 0

    assert requests[before:] == []
    assert ledger(off_season) == spent
    assert "staging/calendar.parquet" in published.staging  # still staged, so still published


def test_an_empty_next_calendar_is_tried_again_a_day_later(
    off_season: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A pull before CFBD has the schedule saves no weeks; it isn't kept as the answer."""
    published: dict[int, list[Any]] = {2026: []}
    requests = serve(off_season, monkeypatch, lambda games: games, lambda year: published[year])
    fake_postgres(monkeypatch, Published())
    live(monkeypatch)
    start = datetime.fromisoformat(OFF_SEASON)

    def run_at(hours: int) -> list[str]:
        monkeypatch.setenv("FIXTURE_NOW", (start + timedelta(hours=hours)).isoformat())
        before = len(requests)
        assert engine("job", "lines", "--target", "live") == 0
        return calendars(requests[before:])

    assert run_at(0) == ["calendar year=2026"]  # empty
    assert run_at(23) == []  # under a day old
    published[2026] = calendar_of(2026)
    assert run_at(24) == ["calendar year=2026"]  # a day old: tried again, and found
    assert run_at(48) == []


def test_the_season_pulls_its_calendar_again_in_july(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The February copy may lack weeks CFBD adds later (the bowls `season_types` waits for), so
    the season's first in-season run pulls its calendar once more, and only once."""
    early = raw_key(raw_folder("calendar", 2026), datetime.fromisoformat(OFF_SEASON))
    write(r2, early, calendar_of(2026)[:2], {"year": 2026})
    requests = serve(r2, monkeypatch, a_year_on, calendar_of)
    fake_postgres(monkeypatch, Published())
    live(monkeypatch)

    for day in ("2026-07-01T13:00:00Z", "2026-07-02T13:00:00Z"):
        monkeypatch.setenv("FIXTURE_NOW", day)
        assert engine("job", "lines", "--target", "live") == 0

    assert calendars(requests) == ["calendar year=2026"]


def test_no_next_calendar_before_the_postseason_starts(
    off_season: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Early December every saved game is played, but the bowls aren't saved yet: 2025's
    calendar puts the postseason's start on 2025-12-13, so the season isn't over."""
    monkeypatch.setenv("FIXTURE_NOW", "2025-12-10T13:00:00Z")
    requests = serve(off_season, monkeypatch, lambda games: games, calendar_of)
    fake_postgres(monkeypatch, Published())
    live(monkeypatch)

    assert engine("job", "lines", "--target", "live") == 0

    assert calendars(requests) == []


def test_no_next_calendar_while_a_game_is_to_come(
    off_season: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A 2025 game still to come in February (one CFBD moved) keeps the season going."""

    def one_moved(games: list[Any]) -> list[Any]:
        return [{**games[0], "startDate": "2026-02-21T20:00:00.000Z"}, *games[1:]]

    requests = serve(off_season, monkeypatch, one_moved, calendar_of)
    fake_postgres(monkeypatch, Published())
    live(monkeypatch)

    assert engine("job", "lines", "--target", "live") == 0

    assert calendars(requests) == []


def unplayed(games: list[Any]) -> list[Any]:
    """The week-1 games as CFBD lists them before kickoff."""
    return [{**g, "completed": False, "homePoints": None, "awayPoints": None} for g in games]


def test_lines_pulls_next_unplayed_week(r2: LocalLake, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FIXTURE_NOW", "2025-08-21T23:00:00Z")  # Thursday 19:00 ET
    requests = serve(r2, monkeypatch, unplayed)
    fake_postgres(monkeypatch, Published())
    live(monkeypatch)

    assert engine("job", "lines", "--target", "live") == 0
    assert requests == ["games week=None", "games week=1", "lines week=1"]


def test_lines_reevaluates_after_the_publish_commits(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """TASK-046 AC-3: the picks are re-evaluated in a second transaction, once the snapshots are
    committed, so a failed pick never takes the snapshots with it."""
    monkeypatch.setenv("FIXTURE_NOW", "2025-08-21T23:00:00Z")
    serve(r2, monkeypatch, unplayed)
    published = Published()
    fake_postgres(monkeypatch, published)
    live(monkeypatch)
    summary = tmp_path / "summary.md"

    assert engine("job", "lines", "--target", "live", "--summary", str(summary)) == 0

    assert published.steps == ["begin", "publish", "commit", "begin", "reevaluate", "commit"]
    assert published.isolation == ["READ COMMITTED"]  # D-148's lock serializes only under it
    assert "no version has a scheduled run this season" in summary.read_text("utf-8")


def test_a_lines_job_whose_cfbd_times_out_exits_1_with_the_call_named(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """TASK-077 AC-5: three timeouts end the run at the first call, the summary names it, and it
    doesn't print the table that reads as if the publish ran."""
    sent: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(request.url.path)
        raise httpx.ReadTimeout("The read operation timed out")

    http = httpx.Client(base_url="https://cfbd.test", transport=httpx.MockTransport(handler))
    client = CfbdClient("key", CallBudget(r2), http, sleep=lambda _wait: None)
    monkeypatch.setattr(backfill, "client_for", lambda _lake: client)
    refuse_postgres(monkeypatch)
    live(monkeypatch)
    summary = tmp_path / "summary.md"

    assert engine("job", "lines", "--target", "live", "--summary", str(summary)) == 1

    text = summary.read_text("utf-8")
    assert "CFBD call failed; nothing published:" in text
    call = "CFBD /games year=2025 seasonType=regular classification=fbs"
    assert f"{call}: ReadTimeout after 3 attempts" in text
    assert "| Table | Staged rows | New rows |" not in text
    assert "- CFBD calls this run: 3" in text
    assert len(sent) == 3  # the first call to give up ends the run: no other week or endpoint
    assert ledger(r2) == {"2025-08": 3}


def test_a_failed_reevaluation_keeps_the_snapshots_and_exits_1(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    from engine.publish import picks

    monkeypatch.setenv("FIXTURE_NOW", "2025-08-21T23:00:00Z")
    serve(r2, monkeypatch, unplayed)
    published = Published()
    fake_postgres(monkeypatch, published)

    def refuse(conn: str, season: int, now: datetime) -> list[jobs.Repicked]:
        raise picks.PicksRefused("a pick for these games was made after the clock")

    monkeypatch.setattr(jobs, "reevaluate", refuse)
    live(monkeypatch)
    summary = tmp_path / "summary.md"

    assert engine("job", "lines", "--target", "live", "--summary", str(summary)) == 1

    assert published.steps[:3] == ["begin", "publish", "commit"]
    assert "commit" not in published.steps[3:]
    text = summary.read_text("utf-8")
    assert "Not re-evaluated; the picks were rolled back" in text
    assert "made after the clock" in text


def test_results_reevaluates_no_picks(r2: LocalLake, monkeypatch: pytest.MonkeyPatch) -> None:
    serve(r2, monkeypatch, lambda games: games)
    published = Published()
    fake_postgres(monkeypatch, published)
    live(monkeypatch)

    assert engine("job", "results", "--target", "live") == 0

    assert "reevaluate" not in published.steps


def test_a_job_refuses_production_without_live(
    r2: LocalLake, monkeypatch: pytest.MonkeyPatch
) -> None:
    serve(r2, monkeypatch, lambda games: games)
    refuse_postgres(monkeypatch)
    monkeypatch.setenv("PRODUCTION_DATABASE_URL_UNPOOLED", PROD)
    assert engine("job", "results", "--target", "live") == 2
    assert ledger(r2) == {}


# TASK-076: production's schema behind the code's migrations stops a job before anything


HEAD = single_head(script_directory())
BELOW_HEAD = script_directory().get_revision(HEAD).down_revision
assert isinstance(BELOW_HEAD, str)


def production_at(monkeypatch: pytest.MonkeyPatch, url: str) -> None:
    monkeypatch.setenv("LIVE", "true")
    monkeypatch.setenv("PRODUCTION_DATABASE_URL_UNPOOLED", url)


@pytest.mark.parametrize("kind", ["lines", "results"])
@pytest.mark.parametrize("revision", [BELOW_HEAD, None], ids=["below-head", "empty"])
def test_a_job_stops_when_production_is_behind(
    r2: LocalLake,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path_factory: pytest.TempPathFactory,
    stamped_url: Callable[[str | None], str],
    kind: str,
    revision: str | None,
) -> None:
    requests = serve(r2, monkeypatch, lambda games: games)
    refuse_postgres(monkeypatch)
    downloads: list[str] = []
    monkeypatch.setattr(jobs.nflverse, "pull", lambda *_a: downloads.append("nflverse"))
    production_at(monkeypatch, stamped_url(revision))
    before = r2.walk("")
    summary = tmp_path_factory.mktemp("summary") / "summary.md"  # outside the lake's folder

    assert engine("job", kind, "--target", "live", "--summary", str(summary)) == 4

    assert requests == []  # no CFBD call
    assert downloads == []  # nor nflverse's
    assert ledger(r2) == {}
    assert r2.walk("") == before  # nothing written to the lake
    text = summary.read_text(encoding="utf-8")
    assert f"production's schema is at `{revision or 'none'}`" in text
    assert f"this code's migration head `{HEAD}`" in text
    assert "Run the release workflow" in text
    assert "| Table |" not in text  # nothing was published, so no table says so


@pytest.mark.parametrize("ahead", [False, True], ids=["level", "ahead"])
def test_the_guard_passes_when_production_is_level_or_ahead(
    r2: LocalLake,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    stamped_url: Callable[[str | None], str],
    ahead: bool,
) -> None:
    requests = serve(r2, monkeypatch, lambda games: games)
    published = Published()
    fake_postgres(monkeypatch, published)
    # Ahead: a release has migrated production past this code and not promoted yet.
    url = stamped_url("9999_released_not_promoted" if ahead else HEAD)
    production_at(monkeypatch, url)

    assert engine("job", "results", "--target", "live") == 0

    assert requests  # it reached the pull
    assert published.opened == [url]
    warning = "9999_released_not_promoted, which this code's migrations don't know"
    assert (warning in capsys.readouterr().out) is ahead


# E: which weeks a job pulls


def game(week: int, start: datetime, season_type: str = "regular") -> dict[str, Any]:
    return {"id": week, "week": week, "seasonType": season_type, "startDate": start.isoformat()}


def test_results_pulls_unsettled_weeks_in_last_14_days() -> None:
    now = datetime(2025, 9, 7, 10, tzinfo=UTC)  # Sunday after week 2
    games = [
        game(0, now - timedelta(days=20)),
        game(1, now - timedelta(days=13)),  # Labor Day Monday: a week whose Sunday run was early
        game(2, now - timedelta(hours=12)),
        game(3, now + timedelta(days=5)),
    ]
    assert jobs.due_weeks("results", games, now) == [("regular", 1), ("regular", 2)]


def test_results_keeps_pulling_the_bowl_week() -> None:
    now = datetime(2026, 1, 4, 11, tzinfo=UTC)
    bowls = [
        {**game(1, datetime(2025, 12, 13, tzinfo=UTC), "postseason"), "id": 10},
        {**game(1, datetime(2026, 1, 1, tzinfo=UTC), "postseason"), "id": 11},
        {**game(1, datetime(2026, 1, 19, tzinfo=UTC), "postseason"), "id": 12},
    ]
    assert jobs.due_weeks("results", bowls, now) == [("postseason", 1)]
    assert jobs.due_weeks("lines", bowls, now) == [("postseason", 1)]
    assert jobs.current_season(now) == 2025


def test_lines_picks_the_earliest_week_not_kicked_off() -> None:
    now = datetime(2025, 11, 30, 13, tzinfo=UTC)
    games = [
        game(14, now - timedelta(days=1)),
        game(15, now + timedelta(days=6)),
        {**game(1, now + timedelta(days=20), "postseason"), "id": 99},
    ]
    assert jobs.due_weeks("lines", games, now) == [("regular", 15)]


def test_lines_takes_the_week_of_the_earliest_kickoff_to_come() -> None:
    """TASK-047: a game postponed to a later date keeps its old week; it no longer holds `lines`
    (and the weekly job) on that week while the coming week's games go unpulled."""
    now = datetime(2025, 10, 19, 13, tzinfo=UTC)  # Sunday after week 8
    games = [
        game(8, now - timedelta(days=1)),
        {**game(6, now + timedelta(days=34)), "id": 60},  # week 6's game, made up in November
        game(9, now + timedelta(days=4)),
        {**game(1, now + timedelta(days=60), "postseason"), "id": 99},
    ]
    assert jobs.due_weeks("lines", games, now) == [("regular", 9)]
    after_army_navy = datetime(2025, 12, 14, 13, tzinfo=UTC)
    assert jobs.due_weeks("lines", games, after_army_navy) == [("postseason", 1)]


def test_lines_stays_on_cfbd_week_1() -> None:
    """TASK-058 AC-3: `lines` pulls the week CFBD files a game under, and it files every bowl and
    CFP round under postseason week 1: a rated round is never a week to pull."""
    now = datetime(2025, 12, 28, 14, tzinfo=UTC)
    games = [
        {**game(1, now + timedelta(days=1), "postseason"), "id": 10},  # a bowl (round 1)
        {**game(1, now + timedelta(days=3), "postseason"), "id": 11},  # a quarterfinal (round 2)
    ]
    assert jobs.due_weeks("lines", games, now) == [("postseason", 1)]


def test_canceled_lists_unscored_games_counted_as_done() -> None:
    start = datetime(2025, 10, 4, 16, tzinfo=UTC)
    played = {**game(6, start), "completed": True, "homePoints": 21, "awayPoints": 7}
    unplayed = {**game(6, start), "id": 7, "completed": False, "homeTeam": "A", "awayTeam": "B"}
    later = start + timedelta(days=8)
    assert jobs.canceled([(played, later), (unplayed, later)]) == [
        f"7: B at A, regular week 6, started {start.isoformat()}"
    ]
    assert jobs.canceled([(unplayed, start + timedelta(days=2))]) == []


# AC-1: the workflows


def workflow(name: str) -> str:
    return (WORKFLOWS / name).read_text(encoding="utf-8")


@pytest.mark.parametrize("name", ["results.yml", "lines.yml", "rate-and-predict.yml"])
def test_workflows_dispatch_schedule_and_share_concurrency(name: str) -> None:
    text = workflow(name)
    assert re.search(r"^on:\n  workflow_dispatch:\n(    .*\n)*  schedule:\n", text, re.M)
    concurrency = r"^concurrency:\n  group: lake-publish\n  cancel-in-progress: false$"
    assert re.search(concurrency, text, re.M)
    assert "timeout-minutes: 10" in text
    assert 'LIVE: "true"' in text
    assert "--no-dev" not in text  # engine ingest needs the dev group (D-114)
    assert "uses: ./.github/actions/skip-if-dispatched" in text
    secrets = ("R2_DATA_LAKE_ACCESS_KEY_ID", "PRODUCTION_DATABASE_URL_UNPOOLED")
    for secret in secrets:
        assert re.search(rf"^\s+{secret}: \$\{{\{{ secrets\.{secret} \}}\}}$", text, re.M), secret


JOB_WORKFLOWS = ["results.yml", "lines.yml", "rate-and-predict.yml", "scores.yml"]
CHECKOUT_TARGET = (
    r"- name: Check out the code to run\n"
    r"(        if: .*\n)?"
    r"        uses: actions/checkout@v\d+\n"
    r"        with:\n"
    r"          ref: \$\{\{ steps\.production\.outputs\.ref \}\}\n"
    r"          path: target\n"
)


@pytest.mark.parametrize("name", JOB_WORKFLOWS)
def test_job_workflows_run_production_commit(name: str) -> None:
    """TASK-076 AC-1 and AC-2: each job looks up the commit production serves before it runs
    anything, checks that commit (or a hand run's `code_ref`) out into target/, and runs the
    engine from there, never from the dispatched ref's own tree."""
    text = workflow(name)
    lookup = re.search(
        r"- name: Find the commit production serves\n"
        r"        id: production\n"
        r"(        if: .*\n)?"
        r"        uses: \./\.github/actions/production-commit\n"
        r"        with:\n"
        r"          production-url: \$\{\{ vars\.PRODUCTION_URL \}\}\n"
        r"          bypass-secret: \$\{\{ secrets\.VERCEL_AUTOMATION_BYPASS_SECRET \}\}\n"
        r"          code-ref: \$\{\{ inputs\.code_ref \}\}\n",
        text,
    )
    checkout = re.search(CHECKOUT_TARGET, text)
    job = re.search(r"run: uv --directory target/python run engine job ", text)
    assert lookup and checkout and job
    assert lookup.start() < checkout.start() < job.start()
    assert "uv --directory python run engine job" not in text
    assert re.search(r"^      code_ref:\n(        .*\n)*        default: \"\"$", text, re.M)
    if "skip-if-dispatched" in text:  # a fallback that skips looks nothing up
        assert text.index("skip-if-dispatched") < lookup.start()
        assert lookup.group(1) == checkout.group(1) == (
            "        if: ${{ steps.guard.outputs.skip != 'true' }}\n"
        )


def test_the_production_commit_action_fails_the_job_on_no_commit() -> None:
    """TASK-076 AC-2: the shared step is `python -m db production-commit` (exit 1 and a summary
    naming the URL when health names no full SHA), and the backup uses it for its views."""
    action = (WORKFLOWS.parent / "actions" / "production-commit" / "action.yml").read_text("utf-8")
    assert "python -m db production-commit" in action
    assert '--workflow "$WORKFLOW"' in action
    assert "WORKFLOW: ${{ github.workflow }}" in action
    assert "PRODUCTION_URL: ${{ inputs.production-url }}" in action
    assert "VERCEL_AUTOMATION_BYPASS_SECRET: ${{ inputs.bypass-secret }}" in action
    backup = workflow("backup.yml")
    assert "uses: ./.github/actions/production-commit" in backup
    assert "uses: views" in backup
    assert "curl" not in backup


@pytest.mark.parametrize("name", ["results.yml", "lines.yml"])
def test_pulling_workflows_have_the_cfbd_key(name: str) -> None:
    assert re.search(
        r"^\s+CFBD_API_KEY: \$\{\{ secrets\.CFBD_API_KEY \}\}$", workflow(name), re.M
    )


def test_rate_and_predict_workflow_runs_the_weekly_job() -> None:
    """TASK-046 AC-4: the job under LIVE with the version's spec and 2026 settings, no CFBD key
    (it makes no call), and a dry_run input only a hand run sets."""
    text = workflow("rate-and-predict.yml")
    assert "CFBD_API_KEY" not in text
    step = r"^\s+run: (uv --directory target/python run engine job rate-and-predict .*)$"
    run = re.search(step, text, re.M)
    assert run, "no engine job rate-and-predict step"
    command = run.group(1)
    assert "--target live" in command
    assert "--spec engine/specs/efficiency-v1.1.json" in command  # TASK-063: postseason rounds
    assert "--choices engine/specs/efficiency-v1.1-2026.run.json" in command
    assert "--version v1.1 " in command
    assert re.search(r"^      dry_run:\n(        .*\n)*        default: \"false\"$", text, re.M)
    assert "inputs.dry_run == 'true' && '--dry-run' || ''" in command
    python = WORKFLOWS.parent.parent / "python"
    for path in ("engine/specs/efficiency-v1.1.json", "engine/specs/efficiency-v1.1-2026.run.json"):
        assert (python / path).is_file(), path


def test_the_committed_settings_match_the_spec_the_workflow_runs() -> None:
    """D-149: the 2026 settings are a backtest of the spec the workflow names, so a spec edit
    that leaves the settings file stale fails here, not on a Sunday run in production."""
    from engine.backtest import harness
    from engine.core.spec import ModelSpec
    from engine.publish import models

    specs = WORKFLOWS.parent.parent / "python" / "engine" / "specs"
    spec = ModelSpec.model_validate_json((specs / "efficiency-v1.1.json").read_text("utf-8"))
    run = json.loads((specs / "efficiency-v1.1-2026.run.json").read_text("utf-8"))

    # TASK-063: v1's spec with each CFP round rated after the rounds before it (D-151, D-161).
    v1 = json.loads((specs / "efficiency-v1.json").read_text("utf-8"))
    assert json.loads((specs / "efficiency-v1.1.json").read_text("utf-8")) == {
        **v1, "postseason": "rounds"
    }
    assert spec.postseason == "rounds"
    assert run["spec_hash"] == harness.spec_hash(spec)
    assert run["tuned_on"]["2026"] == list(range(2015, 2024))  # never a holdout season
    assert set(models.settings(spec, run, 2026)) == set(spec.tunables())


def crons(name: str) -> list[tuple[str, str]]:
    """Each schedule cron with the comment line above it."""
    lines = workflow(name).splitlines()
    return [
        (re.findall(r'cron: "([^"]+)"', line)[0], lines[i - 1])
        for i, line in enumerate(lines)
        if line.lstrip().startswith("- cron:")
    ]


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("results.yml", ["0 12 * * 0,1"]),
        ("lines.yml", ["0 14 * * *", "0 1 * * 5,6"]),
        ("rate-and-predict.yml", ["0 15 * * 0"]),
    ],
)
def test_fallback_crons_have_dst_comment(name: str, expected: list[str]) -> None:
    found = crons(name)
    assert [cron for cron, _ in found] == expected
    for _, comment in found:
        assert re.search(r"#.*ET.*EDT.*EST", comment), comment
