"""`engine` CLI. Commands land here as each phase adds them (ingest, transform, rate, …)."""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path
from typing import TYPE_CHECKING, NoReturn, cast

from db.config import (
    MigrationTarget,
    UnsafeDatabaseError,
    direct_url,
    live_url,
    load_env,
    refuse_if_live,
)
from engine.contests import PRESETS
from engine.ingest.endpoints import ENDPOINTS, SEASON_TYPES, query

if TYPE_CHECKING:
    from engine.jobs import Kind

# A job stopped before anything because production's schema is behind the code's migrations
# (TASK-076): a release is due. Distinct from a failed check (1), a refusal (2) and the budget (3).
SCHEMA_BEHIND = 4


def _extra_params(parser: argparse.ArgumentParser, pairs: list[str]) -> dict[str, str]:
    extra: dict[str, str] = {}
    for pair in pairs:
        name, sep, value = pair.partition("=")
        if not sep or not name:
            parser.error(f"--param takes NAME=VALUE, not {pair!r}")
        extra[name] = value
    return extra


def _refuse(message: str) -> NoReturn:
    """A refusal or a missing prerequisite: exit 2, so it isn't read as a failed check (1)."""
    print(f"error: {message}", file=sys.stderr)
    sys.exit(2)


def _quality() -> None:
    """Run the data-quality checks on staging/ and exit 1 if any fails."""
    from engine.ingest.lake import open_lake
    from engine.transform import quality

    try:
        report = quality.run(open_lake())
    except quality.StagingMissingError as e:
        _refuse(str(e))
    print(report.render())
    if not report.ok:
        sys.exit(1)


def _publish(target: MigrationTarget) -> None:
    """Check staging/, then publish it to the target in one transaction."""
    from db.session import make_engine
    from engine.ingest.lake import open_lake
    from engine.publish.staging import publish_lake
    from engine.transform import quality

    lake = open_lake()
    try:
        report = quality.run(lake)
    except quality.StagingMissingError as e:
        _refuse(str(e))
    if not report.ok:
        print(report.render())
        print("Nothing published: fix the failed checks first.")
        sys.exit(1)
    try:
        url = direct_url(target)
    except UnsafeDatabaseError as e:
        _refuse(str(e))
    with make_engine(url).begin() as conn:
        new = publish_lake(lake, conn, report=report)
    print(f"Published to {target}. New rows: " + ", ".join(f"{t} {n}" for t, n in new.items()))


def _ingest_nflverse(season: int, target: MigrationTarget) -> None:
    """Download nflverse's schedule into the lake, stage the NFL tables from every saved file in
    memory, and publish them to the target in one transaction (TASK-069)."""
    from db.session import make_engine
    from engine.ingest import nflverse
    from engine.ingest.lake import open_lake
    from engine.publish.nfl import publish_nfl
    from engine.transform.nfl import stage

    try:
        url = direct_url(target)
    except UnsafeDatabaseError as e:
        _refuse(str(e))
    lake = open_lake()
    nflverse.pull(lake, season)
    rows = stage(lake)
    with make_engine(url).begin() as conn:
        new = publish_nfl(conn, rows["nfl_games"], rows["nfl_lines"], rows["nfl_venues"])
    print(
        f"Published {len(rows['nfl_games'])} NFL games to {target}. New rows: "
        + ", ".join(f"{t} {n}" for t, n in new.items())
    )


def _backfill(first: int, last: int, dry_run: bool, max_calls: int | None) -> None:
    """Print the dry run, or pull what it lists; exit 3 when the budget or --max-calls stops it."""
    from engine.ingest import backfill
    from engine.ingest.cfbd import BudgetExceededError, CallBudget
    from engine.ingest.lake import open_lake

    lake = open_lake()
    if dry_run:
        print(backfill.render(backfill.plan(lake, first, last), first, last, CallBudget(lake)))
        return
    try:
        calls = backfill.run(lake, first, last, backfill.client_for(lake), max_calls)
    except (BudgetExceededError, backfill.Stopped) as e:
        by = "the CFBD budget" if isinstance(e, BudgetExceededError) else "--max-calls"
        left = len(backfill.plan(lake, first, last))
        print(e)
        print(f"Stopped by {by}. Left: {left} calls (engine backfill --dry-run lists them).")
        sys.exit(3)
    print(f"Backfill {first}-{last} done: {calls} CFBD calls.")


def _sync(src: str, dst: str) -> None:
    from engine.ingest.backfill import sync_raw
    from engine.ingest.lake import open_lake

    copied = sync_raw(open_lake(src), open_lake(dst))
    print(f"Copied {len(copied)} raw files from {src} to {dst}.")


def _job_url(target: str) -> str:
    """Production only under LIVE=true, and dev only without it, so a job never mixes them."""
    live = os.environ.get("LIVE", "").strip().lower() in {"1", "true", "yes"}
    try:
        if target == "dev":
            refuse_if_live("publish a job to dev")
            return direct_url("dev")
        if not live:
            _refuse("a job publishes to production only under LIVE=true.")
        return live_url(None)
    except UnsafeDatabaseError as e:
        _refuse(str(e))


def _write_summary(text: str, summary_path: str | None) -> None:
    print(text)
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as f:
            f.write(text + "\n")


def _job(kind: Kind, target: str, summary_path: str | None) -> None:
    """Run one scheduled job; exit 1 if a check fails (nothing published), the `lines` pick
    re-evaluation fails (snapshots published, picks rolled back) or `lines` couldn't download
    nflverse's file (the rest published) or a CFBD call still fails after its retries (nothing
    published), 2 on a refusal, 3 when the CFBD budget stops it, 4 when production's schema is
    behind this code (nothing pulled or written). The summary is appended to `summary_path`
    whatever happens."""
    from engine import clock, jobs
    from engine.ingest.backfill import client_for
    from engine.ingest.cfbd import BudgetExceededError, CfbdUnavailable
    from engine.ingest.lake import open_lake

    url = _job_url(target)
    lake = open_lake()
    summary = jobs.Summary(kind, jobs.current_season(clock.now()), target)
    code = 0
    try:
        jobs.run(kind, lake, url, target=target, client=client_for(lake), summary=summary)
    except (jobs.JobFailed, jobs.PicksFailed, jobs.NflverseFailed):
        code = 1
    except CfbdUnavailable as e:
        print(e)
        code = 1
    except jobs.SchemaBehind as e:
        print(e)
        code = SCHEMA_BEHIND
    except BudgetExceededError as e:
        print(e)
        code = 3
    finally:
        _write_summary(summary.render(), summary_path)
    if code:
        sys.exit(code)


def _scores_job(target: str, sport: str, summary_path: str | None) -> None:
    """The near-live scores job (TASK-074); exit 1 if the nflverse download fails (the CFB
    updates written) or the CFBD call still fails after its retries (nothing written), 2 on a
    refusal, 3 when the CFBD budget stops it (nothing written), 4 when production's schema is
    behind this code (nothing pulled or written). The summary is appended to `summary_path`
    whatever happens."""
    from engine import clock, jobs, scores
    from engine.ingest.backfill import client_for
    from engine.ingest.cfbd import BudgetExceededError, CfbdUnavailable
    from engine.ingest.lake import open_lake

    url = _job_url(target)
    lake = open_lake()
    chosen: scores.Sport = "nfl" if sport == "nfl" else "all"
    summary = scores.Summary(jobs.current_season(clock.now()), target, chosen)
    code = 0
    try:
        client = client_for(lake) if chosen == "all" else None
        scores.run(lake, url, target=target, sport=chosen, client=client, summary=summary)
    except jobs.NflverseFailed:
        code = 1
    except CfbdUnavailable as e:
        print(e)
        code = 1
    except jobs.SchemaBehind as e:
        print(e)
        code = SCHEMA_BEHIND
    except BudgetExceededError as e:
        print(e)
        code = 3
    finally:
        _write_summary(summary.render(), summary_path)
    if code:
        sys.exit(code)


def _rate_job(args: argparse.Namespace) -> None:
    """The weekly rate-and-predict job; exit 1 if a check fails (nothing written), the fit fails
    (recorded as a failed run) or the point-in-time check fails (nothing written), 2 on a refusal
    (nothing written), 4 when production's schema is behind this code (nothing read or written).
    The summary is appended to `--summary` whatever happens."""
    import json
    from pathlib import Path

    from pydantic import ValidationError

    from engine import clock, jobs
    from engine.backtest import harness
    from engine.core.spec import ModelSpec
    from engine.ingest.lake import open_lake
    from engine.publish import models, picks
    from engine.transform.features import PointInTimeError

    url = _job_url(args.target)
    try:
        spec = ModelSpec.model_validate_json(Path(args.spec).read_text("utf-8"))
    except (OSError, ValidationError) as e:
        _refuse(f"--spec {args.spec}: {e}")
    run = None
    if args.choices:
        try:
            run = json.loads(Path(args.choices).read_text("utf-8"))
        except (OSError, ValueError) as e:
            _refuse(f"--choices {args.choices}: {e}")
    name = args.name or spec.base
    season = jobs.current_season(clock.now())
    summary = jobs.WeeklySummary(season, args.target, f"{name} {args.version}", args.dry_run)
    code, refusal = 0, None
    try:
        jobs.rate_and_predict(
            open_lake(),
            url,
            spec=spec,
            run=run,
            name=name,
            version=args.version,
            target=args.target,
            dry_run=args.dry_run,
            summary=summary,
        )
        if summary.run is not None and summary.run.error:
            code = 1
    except jobs.JobFailed:
        code = 1
    except jobs.SchemaBehind as e:
        print(e)
        code = SCHEMA_BEHIND
    except (models.RateRefused, picks.PicksRefused, harness.RefusedError) as e:
        refusal = str(e)
    except PointInTimeError as e:
        print(f"FAIL {e}")
        code = 1
    finally:
        _write_summary(summary.render(), args.summary)
    if refusal is not None:
        _refuse(refusal)
    if code:
        sys.exit(code)


def _week_range(parser: argparse.ArgumentParser, text: str) -> list[int]:
    first, sep, last = text.partition("-")
    try:
        weeks = list(range(int(first), int(last if sep else first) + 1))
    except ValueError:
        parser.error(f"--weeks takes WEEK or FIRST-LAST, not {text!r}")
    if not weeks:
        parser.error(f"--weeks {text}: the first week is after the last")
    return weeks


def _season_range(parser: argparse.ArgumentParser, text: str) -> list[int]:
    first, sep, last = text.partition("-")
    try:
        seasons = list(range(int(first), int(last if sep else first) + 1))
    except ValueError:
        parser.error(f"--seasons takes SEASON or FIRST-LAST, not {text!r}")
    if not seasons:
        parser.error(f"--seasons {text}: the first season is after the last")
    return seasons


def _backtest(args: argparse.Namespace, seasons: list[int]) -> None:
    """Walk the seasons forward and write the results; exit 1 if the point-in-time check fails,
    2 on a refusal (a locked holdout season, a refused input, nothing to tune on)."""
    from pathlib import Path

    from pydantic import ValidationError

    from engine import backtest, clock
    from engine.backtest import compare, harness, holdout, pick_rules
    from engine.core.spec import ModelSpec
    from engine.ingest.lake import open_lake
    from engine.models.efficiency import NoEarlierSeasonError
    from engine.sports.cfb.teams import UnmappedConferenceError
    from engine.transform.features import PointInTimeError

    try:
        spec = ModelSpec.model_validate_json(Path(args.spec).read_text("utf-8"))
    except (OSError, ValidationError) as e:
        _refuse(f"--spec {args.spec}: {e}")
    try:
        opened = holdout.guard(seasons, args.holdout, args.reason)
    except holdout.HoldoutRefusedError as e:
        _refuse(str(e))
    if args.compare and (args.model or opened):
        _refuse("--compare baselines compares the spec's own model on validation seasons only")
    name = args.model or spec.base
    factory = backtest.MODELS.get(name)
    if factory is None:
        known = ", ".join(sorted(backtest.MODELS))
        _refuse(f"no model is registered as {name!r} (registered: {known})")
    lake = open_lake()
    try:
        history = harness.load(lake)
        harness.prepare(spec, factory, history, seasons, args.tune_from)
        at = clock.now()
        if opened:
            holdout.record(lake, at, harness.spec_hash(spec), seasons, args.reason, name)
        result = harness.run(spec, factory, history, seasons, args.tune_from)
        others = (
            compare.run_baselines(spec, history, seasons, args.tune_from, result.choices)
            if args.compare
            else {}
        )
        versus = compare.compare(result.rows, others)  # before anything is written
    except (harness.RefusedError, NoEarlierSeasonError, UnmappedConferenceError) as e:
        _refuse(str(e))
    except PointInTimeError as e:
        print(f"FAIL {e}")
        sys.exit(1)
    folder = harness.write(
        lake, result, spec=spec, model=name, tune_from=args.tune_from, holdout=opened, at=at
    )
    for other, run in others.items():
        written = harness.write(
            lake, run, spec=spec, model=other, tune_from=args.tune_from, holdout=False, at=at
        )
        print(f"Wrote {written}/predictions.parquet ({other})")
    print(f"Backtest {seasons[0]}-{seasons[-1]} ({name}): {len(result.rows)} games predicted.")
    for season, choices in result.choices.items():
        if choices:
            tuning = result.tuned_on[season]
            settings = ", ".join(f"{path} = {value:g}" for path, value in choices.items())
            picks = result.pick_tuning.get(season)
            behind = ""
            if picks is not None:
                floor = "" if picks.floor_met else f", under {pick_rules.FLOOR}"
                behind = f", {picks.picks} tuning-season picks{floor}"
            print(f"  {season}: {settings} (tuned on {tuning[0]}-{tuning[-1]}{behind})")
    print(f"Wrote {folder}/predictions.parquet and run.json")
    if opened:
        print(f"Holdout runs so far: {holdout.count(lake)}")
    for v in versus:  # ASCII only: a cp1252 console can't print the minus sign
        d = v.difference
        if d is None or v.mae is None or v.model_mae is None:
            dropped = ", ".join(f"{n} {c}" for n, c in v.dropped.items())
            print(f"  {v.name}: no game to compare ({dropped} left out)")
            continue
        verdict = ("BEATS" if v.beats else "DOES NOT BEAT") if v.bar else "reported"
        print(
            f"  {v.name}: {v.games} games, MAE {v.mae:.2f} vs {name} {v.model_mae:.2f}, "
            f"difference {d.estimate:+.2f} [{d.low:+.2f}, {d.high:+.2f}] {verdict}"
        )
    if args.report:
        import json

        from engine.backtest import metrics, report

        tier = (backtest.matchup_tier, backtest.TIER_MATCHUPS)
        scored = metrics.compute(result.rows, spec, result.choices, holdout=opened, tier=tier)
        meta = json.loads(lake.read(f"{folder}/run.json"))  # the report reads what was written
        run = {
            key: meta[key]
            for key in ("model", "spec_hash", "spec", "tune_from", "choices", "tuned_on")
        }
        if "pick_tuning" in meta:
            run["pick_tuning"] = meta["pick_tuning"]
        md, page = report.write(Path(args.report), scored, {**run, "folder": folder}, versus)
        for gate_name, gate in scored.gates:  # the details hold − and ≤, which cp1252 lacks
            print(f"  {gate.status.upper():4} {gate_name}")
        print(f"Wrote {md} and {page}")


def _compare_runs(
    first: str, second: str, weeks: list[int] | None = None, postseason: bool = False
) -> None:
    """Pair two stored backtest runs by game, only regular-season `weeks` or only postseason
    games if asked; exit 2 if either is missing or they share none."""
    import io
    import json

    import pyarrow.parquet as pq

    from engine.backtest import compare
    from engine.core.spec import ModelSpec
    from engine.ingest.lake import open_lake

    lake = open_lake()
    rows = []
    runs = []
    for folder in (first, second):
        key = f"{folder.rstrip('/')}/predictions.parquet"
        if key not in lake.list(folder.rstrip("/")):
            _refuse(f"{key} isn't in the lake")
        runs.append(json.loads(lake.read(key.replace("predictions.parquet", "run.json"))))
        table = pq.read_table(io.BytesIO(lake.read(key))).to_pylist()
        if weeks is not None:
            table = [r for r in table if r["season_type"] == "regular" and r["week"] in weeks]
        if postseason:
            table = [r for r in table if r["season_type"] == "postseason"]
        rows.append(table)
    if weeks is not None:
        print(f"Only regular-season weeks {weeks[0]}-{weeks[-1]}")
    if postseason:
        print("Only postseason games")
    try:
        v = compare.runs(*rows)
    except ValueError as e:
        _refuse(str(e))
    d = v.difference  # ASCII only: a cp1252 console can't print the minus sign
    print(f"A {first}: MAE {v.mae_a:.2f}")
    print(f"B {second}: MAE {v.mae_b:.2f}")
    print(f"{v.games} shared games ({v.only_a} only in A, {v.only_b} only in B left out)")
    print(f"A - B: {d.estimate:+.3f} [{d.low:+.3f}, {d.high:+.3f}] (95%, weeks resampled)")
    print(v.verdict)
    shared = {r["game_source_id"] for r in rows[0]} & {r["game_source_id"] for r in rows[1]}
    print("Cover probabilities on the shared games, each graded by its own spec, pushes left out:")
    for label, table, run in zip("AB", rows, runs, strict=True):
        s = compare.cover_scores(
            [r for r in table if r["game_source_id"] in shared],
            ModelSpec.model_validate(run["spec"]),
            {int(season): c for season, c in run["choices"].items()},
        )
        brier = "n/a" if s.brier is None else f"{s.brier:.4f}"
        print(f"{label} ({s.distribution}): cover Brier {brier}")
        r = s.picks  # TASK-039 AC-4: a pick-rule variant is judged on ATS and calibration
        win = "n/a" if r.win_pct is None else f"{r.win_pct * 100:.1f}%"
        low, high = r.interval or (0.0, 0.0)
        roi = "n/a" if r.roi is None else f"{r.roi * 100:+.1f}%"
        print(
            f"{label} ATS vs closing: {r} on {r.graded} graded picks, win {win} "
            f"[{low * 100:.1f}, {high * 100:.1f}], ROI {roi}, calibration gate "
            f"{s.calibration.gate.status}"
        )
        for b in s.calibration.bins:
            if b.mean_prob is not None and b.hit_rate is not None:
                print(
                    f"  {label} {compare.bin_label(b)}: {b.count} games, predicted "
                    f"{b.mean_prob * 100:.1f}%, actual {b.hit_rate * 100:.1f}%"
                )


def _tiers(seasons: list[int]) -> None:
    """Map every staged FBS team-season to a tier; exit 1 if any is unmapped."""
    import io
    from collections import Counter

    import pyarrow.parquet as pq

    from engine.ingest.lake import open_lake
    from engine.sports.cfb.teams import UnmappedConferenceError, tier_of
    from engine.transform import staging_key

    lake = open_lake()
    key = staging_key("team_seasons")
    if key not in lake.list(key.rpartition("/")[0]):
        _refuse(f"{key} isn't in the lake: run engine transform --rebuild first")
    rows = pq.read_table(io.BytesIO(lake.read(key))).to_pylist()
    counts: Counter[str] = Counter()
    unmapped = []
    for r in rows:
        if r["classification"] != "fbs" or r["season"] not in seasons:
            continue
        try:
            counts[tier_of(r["season"], int(r["team_source_id"]), r["conference"], "fbs")] += 1
        except UnmappedConferenceError:
            unmapped.append(f"{r['season']} team {r['team_source_id']} ({r['conference']})")
    total = sum(counts.values()) + len(unmapped)
    print(f"{total} FBS team-seasons {seasons[0]}-{seasons[-1]}:")
    for tier, n in sorted(counts.items()):
        print(f"  {tier}: {n}")
    print(f"{len(unmapped)} unmapped")
    for line in unmapped:
        print(f"  {line}")
    if unmapped:
        sys.exit(1)


def _rate(args: argparse.Namespace) -> None:
    """Fit the spec entering the week and publish the run; exit 1 if the fit failed (recorded as
    a failed run) or the point-in-time check fails, 2 on a refusal (nothing written)."""
    import json
    from pathlib import Path

    from pydantic import ValidationError

    from engine.backtest import harness
    from engine.core.spec import ModelSpec
    from engine.ingest.lake import open_lake
    from engine.publish import models
    from engine.transform.features import PointInTimeError

    try:
        refuse_if_live(f"rate to {args.target}")
    except UnsafeDatabaseError as e:
        _refuse(str(e))
    try:
        spec = ModelSpec.model_validate_json(Path(args.spec).read_text("utf-8"))
    except (OSError, ValidationError) as e:
        _refuse(f"--spec {args.spec}: {e}")
    run = None
    if args.choices:
        try:
            run = json.loads(Path(args.choices).read_text("utf-8"))
        except (OSError, ValueError) as e:
            _refuse(f"--choices {args.choices}: {e}")
    name = args.name or spec.base
    try:
        choices = models.settings(spec, run, args.season)
        url = direct_url(args.target)
    except (models.RateRefused, UnsafeDatabaseError, RuntimeError) as e:
        _refuse(str(e))  # RuntimeError: the dev URL isn't set
    try:
        summary = models.publish(
            open_lake(),
            url,
            spec,
            choices,
            season=args.season,
            week=args.week,
            name=name,
            version=args.version,
            season_type=args.season_type,
        )
    except (models.RateRefused, harness.RefusedError) as e:
        _refuse(str(e))
    except PointInTimeError as e:  # the lake's check as it's loaded, or the fit's (nothing written)
        print(f"FAIL {e}")
        sys.exit(1)
    print(
        f"Run {summary.run_id} of {name} {args.version} entering {args.season} "
        f"{args.season_type} week {args.week} {summary.status} on {args.target}: "
        f"{summary.ratings} ratings, "
        f"{summary.predictions} predictions."
    )
    if summary.error:
        print(f"FAIL {summary.error}")
        sys.exit(1)


def _pick(args: argparse.Namespace) -> None:
    """Pick the week from the version's newest succeeded run at the engine's clock; exit 2 on a
    refusal (nothing written), 1 if a line isn't before a game's cutoff or the run's as_of is
    after it."""
    from engine import clock
    from engine.publish import picks
    from engine.transform.features import PointInTimeError

    try:
        refuse_if_live(f"pick on {args.target}")
        url = direct_url(args.target)
    except (UnsafeDatabaseError, RuntimeError) as e:
        _refuse(str(e))  # RuntimeError: the dev URL isn't set
    try:
        summary = picks.publish_picks(
            url,
            name=args.name,
            version=args.version,
            season=args.season,
            week=args.week,
            now=clock.now(),
            season_type=args.season_type,
        )
    except picks.PicksRefused as e:
        _refuse(str(e))
    except PointInTimeError as e:
        print(f"FAIL {e}")
        sys.exit(1)
    print(
        f"Run {summary.run_id} of {args.name} {args.version}, {args.season} {args.season_type} "
        f"week {args.week} on {args.target}: {summary.picks} picks, {summary.passes} passes "
        "written."
    )


def _positive_int(value: str) -> int:
    """A GitHub id: digits only, no sign, no leading zero, so a typo can't make another user."""
    if not re.fullmatch(r"[1-9][0-9]*", value):
        raise argparse.ArgumentTypeError(f"must be a positive integer, not {value!r}")
    return int(value)


def _contest_add(args: argparse.Namespace) -> None:
    """Create the account's contest on the target, or say it exists; exit 2 on a refusal."""
    from db.session import make_engine
    from engine.contests import add_contest

    try:
        if args.target == "live":
            url = live_url(args.env_file)
        else:
            refuse_if_live(f"add a contest to {args.target}")
            url = direct_url(cast(MigrationTarget, args.target))
    except (UnsafeDatabaseError, RuntimeError) as e:
        _refuse(str(e))  # RuntimeError: the URL isn't set
    with make_engine(url).begin() as conn:
        contest_id, created = add_contest(
            conn,
            github_id=args.github_id,
            name=args.name,
            platform=args.platform,
            season=args.season,
        )
    if created:
        print(f"Created contest {args.name!r} (id {contest_id}) on {args.target}.")
    else:
        print(
            f"Contest {args.name!r} already exists (id {contest_id}) on {args.target}: "
            "nothing written."
        )


def _publish_backtest(args: argparse.Namespace) -> None:
    """Publish a version's backtest summary to the target, or say it's there; exit 2 on a
    refusal (nothing written)."""
    from db.session import make_engine
    from engine import clock
    from engine.ingest.lake import open_lake
    from engine.publish import backtest

    try:
        if args.target == "live":
            url = live_url(args.env_file)
        else:
            refuse_if_live(f"publish a backtest to {args.target}")
            url = direct_url(cast(MigrationTarget, args.target))
    except (UnsafeDatabaseError, RuntimeError) as e:
        _refuse(str(e))  # RuntimeError: the URL isn't set
    try:
        # The lake is read and scored before a connection opens, as `engine rate` fits first.
        lake = open_lake()
        validation = backtest.score(lake, args.run)
        holdout = None if args.holdout_run is None else backtest.score(lake, args.holdout_run)
        with make_engine(url).begin() as conn:
            published = backtest.publish(
                conn, validation, holdout, name=args.name, version=args.version, now=clock.now()
            )
    except backtest.PublishRefused as e:
        _refuse(str(e))
    print(backtest.message(published, args.name, args.version, args.target))


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="engine")
    commands = parser.add_subparsers(dest="command", required=True)

    ingest = commands.add_parser(
        "ingest",
        help="Pull one CFBD endpoint into the raw lake (games also publishes to the dev DB), or "
        "nflverse's NFL schedule (published to --target)",
        description="One counted CFBD call, saved as Parquet under raw/cfbd/<endpoint>/ in "
        "LAKE_URI. A week saved after all its games completed is reused, never re-fetched. "
        "nflverse: the season's rows of nflverse's games.csv (no CFBD call), saved under "
        "raw/nflverse/games/, then the NFL games and lines staged from every saved nflverse file "
        "and published to --target.",
    )
    ingest.add_argument("endpoint", choices=[*ENDPOINTS, "nflverse"], help="%(choices)s")
    ingest.add_argument("--season", type=int, required=True)
    ingest.add_argument(
        "--target", choices=["dev", "test"], help="nflverse only: where to publish (default dev)"
    )
    ingest.add_argument("--week", type=int)
    ingest.add_argument("--season-type", default="regular", choices=SEASON_TYPES)
    ingest.add_argument(
        "--param",
        action="append",
        default=[],
        metavar="NAME=VALUE",
        help="Another CFBD query param, e.g. --param down=1 for ppa_predicted",
    )

    transform = commands.add_parser(
        "transform",
        help="Rebuild staging/ and features/ from raw/ with no API calls, then run the "
        "data-quality checks",
        description="Recreates every staged table in LAKE_URI from its raw files alone, then the "
        "point-in-time feature tables from those, then runs the checks. Exits 1 if a check fails "
        "(a feature row that reads a later game included), 2 if it refuses (LIVE=true).",
    )
    transform.add_argument(
        "--rebuild", action="store_true", required=True, help="Rebuild every staged table"
    )

    commands.add_parser(
        "check",
        help="Run the data-quality checks on staging/",
        description="Exits 1 if a check fails, 2 if staging/ hasn't been built.",
    )

    publish = commands.add_parser(
        "publish",
        help="Publish staged teams, venues, seasons, games and lines to Postgres",
        description="Runs the data-quality checks, then upserts every staged reference row and "
        "inserts new line snapshots in one transaction on the target's direct URL. Exits 1 "
        "before connecting if a check fails, 2 if staging/ hasn't been built.",
    )
    publish.add_argument("--target", required=True, choices=["dev", "test"])

    backfill = commands.add_parser(
        "backfill",
        help="Pull every CFBD endpoint the model uses for a range of seasons into the raw lake",
        description="Season by season: /games, the calendar, each completed week's box scores, "
        "plays and drives, then the season-level lines, stats, teams, preseason inputs and "
        "benchmark ratings. A pull whose saved file is final is skipped, so a stopped run "
        "resumes where it left off. Exits 3 when the month's CFBD budget or --max-calls stops it.",
    )
    backfill.add_argument("--from", dest="first", type=int, required=True, metavar="SEASON")
    backfill.add_argument("--to", dest="last", type=int, required=True, metavar="SEASON")
    backfill.add_argument(
        "--dry-run", action="store_true", help="Count the calls per endpoint; make none"
    )
    backfill.add_argument("--max-calls", type=int, help="Stop before call N + 1")

    lake = commands.add_parser("lake", help="Copy raw files between lakes")
    lake_commands = lake.add_subparsers(dest="lake_command", required=True)
    sync = lake_commands.add_parser(
        "sync",
        help="Copy every raw/cfbd/ and raw/nflverse/ file the source has and the target lacks",
        description="No CFBD calls, and no file in the target is overwritten. Each side is a "
        "LAKE_URI: a folder, or s3://<bucket>[/<prefix>] for R2.",
    )
    sync.add_argument("--from", dest="src", required=True, metavar="URI")
    sync.add_argument("--to", dest="dst", required=True, metavar="URI")

    job = commands.add_parser(
        "job",
        help="Run a scheduled job: pull and publish results or lines, or rate, predict and pick",
        description="results: every week with a game in the last 14 days (scores, box scores, "
        "advanced stats, plays, drives, closing lines); lines: the next week's games and lines, "
        "then each version's picks re-evaluated against them. The season is staged in a scratch "
        "lake, checked, and published in one transaction. rate-and-predict: no CFBD call; every "
        "season rebuilt in a scratch lake and checked, the coming week (postseason week 1 is "
        "every bowl and CFP game) fit as the backtest fits it, and a scheduled run, its ratings, "
        "predictions and picks inserted in one transaction. scores: one CFBD /scoreboard call "
        "saved to the lake, each matched CFB game's status, points and live clock updated (never "
        "a new game, never a final one), and the season's NFL games from nflverse while a "
        "contest's NFL game is live. Exits 1 if a check fails (nothing "
        "published), a fit fails, the pick re-evaluation fails or the nflverse download fails, "
        "2 on a refusal, 3 when the CFBD budget stops it.",
    )
    job.add_argument("kind", choices=["results", "lines", "scores", "rate-and-predict"])
    job.add_argument(
        "--sport",
        choices=["all", "nfl"],
        help="scores: all (CFBD's scoreboard, one call, and the NFL when a contest's NFL game is "
        "live) or nfl (no CFBD call); default all",
    )
    job.add_argument(
        "--target",
        required=True,
        choices=["dev", "live"],
        help="live needs LIVE=true and PRODUCTION_DATABASE_URL_UNPOOLED (the workflows set both)",
    )
    job.add_argument(
        "--summary",
        metavar="PATH",
        help="Append the run's summary as markdown ($GITHUB_STEP_SUMMARY)",
    )
    job.add_argument(
        "--spec", metavar="FILE", help="rate-and-predict: the version's ModelSpec as JSON"
    )
    job.add_argument(
        "--choices",
        metavar="RUN_JSON",
        help="rate-and-predict: a backtest's run.json that scored the season (its settings)",
    )
    job.add_argument(
        "--name", help="rate-and-predict: the version's name (default: the spec's base)"
    )
    job.add_argument(
        "--version",
        default="v1.0",
        help="rate-and-predict: the version, created as candidate if missing (default %(default)s)",
    )
    job.add_argument(
        "--dry-run",
        action="store_true",
        help="rate-and-predict: do everything, then roll the transaction back",
    )

    commands.add_parser(
        "fallback",
        add_help=False,
        help="Say whether a scheduled run is a late fallback to skip (the workflow guard, D-129)",
        description="Arguments are forwarded to engine.fallback: --event, --schedule, "
        "--workflow, --summary. Writes skip=true|false to $GITHUB_OUTPUT.",
    )

    bt = commands.add_parser(
        "backtest",
        help="Replay seasons week by week for a model spec (walk-forward, rolling-origin)",
        description="Predicts every FBS-vs-FBS game with a closing line in the seasons, each "
        "week fit only on games finished before it, each season's tuned settings chosen on "
        "earlier seasons (docs/04-model.md § 9). Reads staging/ and features/ in LAKE_URI and "
        "writes backtests/<run>/predictions.parquet and run.json; --report also writes the "
        "metrics and gates (04 § 9.4) as report.md and report.html. Exits 1 if the point-in-time "
        "check fails, 2 on a refusal.",
    )
    bt.add_argument("--spec", required=True, metavar="FILE", help="A ModelSpec as JSON")
    bt.add_argument("--seasons", required=True, metavar="FIRST-LAST", help="e.g. 2016-2023")
    bt.add_argument(
        "--tune-from",
        type=int,
        default=2015,
        metavar="SEASON",
        help="The first tuning season (default %(default)s; 2014 is warm-up only)",
    )
    bt.add_argument("--model", help="A registered model to run instead of the spec's base")
    bt.add_argument(
        "--holdout",
        action="store_true",
        help="Open the locked holdout seasons (2024-2025); needs --reason, and is recorded",
    )
    bt.add_argument("--reason", help="Why the holdout is being opened")
    bt.add_argument(
        "--report", metavar="DIR", help="Write the metrics and gates to DIR/report.md and .html"
    )
    bt.add_argument(
        "--compare",
        choices=["baselines"],
        help="Also run the Rung 0 baselines with this run's settings and compare them on the "
        "same games (04 § 9.5-9.6); the report gains the comparison",
    )

    cmp = commands.add_parser(
        "compare",
        help="Compare two stored backtest runs on the games both scored (paired bootstrap)",
        description="Reads backtests/<run>/predictions.parquet for each run in LAKE_URI and "
        "prints each MAE and A's absolute error minus B's with its 95% interval, whole weeks "
        "resampled (docs/04-model.md § 9.5). Exits 2 if a run is missing or they share no game.",
    )
    cmp.add_argument("first", metavar="RUN_A", help="e.g. backtests/20261027T120000000000Z-abc")
    cmp.add_argument("second", metavar="RUN_B")
    only = cmp.add_mutually_exclusive_group()
    only.add_argument(
        "--weeks",
        metavar="FIRST-LAST",
        help="Only these regular-season weeks, e.g. 1-3 (where the preseason prior matters most)",
    )
    only.add_argument(
        "--postseason",
        action="store_true",
        help="Only postseason games, e.g. a spec with postseason rounds against one_week (each "
        "season's postseason week resampled whole)",
    )

    tiers = commands.add_parser(
        "tiers",
        help="Check every staged FBS team-season maps to a conference tier",
        description="Reads staging/team_seasons.parquet and prints each tier's count (Power 4, "
        "G5) and every FBS team-season whose conference has no tier (docs/04-model.md § 10.4). "
        "Exits 1 if any is unmapped.",
    )
    tiers.add_argument("--seasons", required=True, metavar="FIRST-LAST", help="e.g. 2014-2025")

    rate = commands.add_parser(
        "rate",
        help="Fit a model entering one week and publish the run, ratings and predictions",
        description="Fits the spec on every game finished before the week's first kickoff, as "
        "the backtest does (postseason week 1 is every bowl and CFP game), predicts each of the "
        "week's staged games, and inserts a new model run with its ratings and predictions in "
        "one transaction on the target's direct URL (re-running inserts another run). A failed "
        "fit is recorded as a failed run (exit 1); a refusal writes nothing (exit 2). Refused "
        "under LIVE=true.",
    )
    rate.add_argument("--spec", required=True, metavar="FILE", help="A ModelSpec as JSON")
    rate.add_argument("--season", type=int, required=True)
    rate.add_argument(
        "--week",
        type=int,
        required=True,
        help="Rate entering this week; the CFP round for a postseason spec with postseason rounds",
    )
    rate.add_argument("--season-type", default="regular", choices=SEASON_TYPES)
    rate.add_argument("--target", required=True, choices=["dev", "test"])
    rate.add_argument(
        "--choices",
        metavar="RUN_JSON",
        help="A backtest's run.json: the settings it chose for the season (a tuned spec needs it)",
    )
    rate.add_argument("--name", help="The model version's name (default: the spec's base)")
    rate.add_argument(
        "--version",
        default="v1.0",
        help="The model version, created as dev if it doesn't exist (default %(default)s)",
    )

    pick = commands.add_parser(
        "pick",
        help="Write spread picks from a model run, and re-evaluate them when lines move",
        description="Reads the version's newest succeeded run for the week and "
        "picks each predicted game against the newest line snapshot before its kickoff, "
        "inserting a pick only where the side or tier changes (a pass row where a pick stops "
        "qualifying), in one transaction on the target's direct URL. Games already kicked off "
        "are skipped. A refusal writes nothing (exit 2). Refused under LIVE=true.",
    )
    pick.add_argument("--season", type=int, required=True)
    pick.add_argument(
        "--week",
        type=int,
        required=True,
        help="The week the run rated; the CFP round for a postseason run of a rounds spec",
    )
    pick.add_argument("--season-type", default="regular", choices=SEASON_TYPES)
    pick.add_argument("--target", required=True, choices=["dev", "test"])
    pick.add_argument("--name", required=True, help="The model version's name")
    pick.add_argument("--version", default="v1.0", help="The model version (default %(default)s)")

    seed = commands.add_parser("seed", help="Load seed data into the test DB")
    seed.add_argument("what", choices=["fixture", "paste-journey", "pick-journey"])
    seed.add_argument(
        "--project",
        help="paste-journey, pick-journey: the Playwright project (lowercase) whose contest"
        " to reset (TASK-072, TASK-073)",
    )

    contest = commands.add_parser("contest", help="Create a contest (TASK-075)")
    contest_commands = contest.add_subparsers(dest="contest_command", required=True)
    contest_add = contest_commands.add_parser(
        "add",
        help="Upsert a GitHub account's user and insert its contest with the platform's preset",
        description="Upserts the users row by --github-id (the API token's sub) and inserts one "
        "live contest called --name with the platform's preset rules, in one transaction. Run "
        "again, it writes nothing and says the contest exists. test and dev refuse under "
        "LIVE=true; live is production, reached only through --env-file or "
        "PRODUCTION_DATABASE_URL_UNPOOLED (D-015), and only the owner runs it. Exit 2 on a "
        "refusal.",
    )
    contest_add.add_argument(
        "--github-id",
        required=True,
        type=_positive_int,
        help="The account's numeric GitHub id (gh api user --jq .id); never commit it",
    )
    contest_add.add_argument("--name", required=True, help="The contest's name")
    contest_add.add_argument("--platform", required=True, choices=sorted(PRESETS))
    contest_add.add_argument("--season", required=True, type=int)
    contest_add.add_argument("--target", required=True, choices=["dev", "test", "live"])
    contest_add.add_argument(
        "--env-file", type=Path, help="Only with --target live: the file holding production's URL"
    )

    pub_bt = commands.add_parser(
        "publish-backtest",
        help="Publish a version's backtest summary to model_runs (TASK-084)",
        description="Scores a backtest run in the lake (backtests/<run>/, as engine backtest "
        "wrote it) and, with --holdout-run, the same spec's holdout run, as the report does, and "
        "inserts one model_runs row for the version: run_type backtest, metrics its summary "
        "(docs/03-data-model.md). Run again with the same runs, it writes nothing and says so. "
        "Refuses a version that doesn't exist or whose spec isn't the runs'. test and dev refuse "
        "under LIVE=true; live is production, reached only through --env-file or "
        "PRODUCTION_DATABASE_URL_UNPOOLED (D-015), and only the owner runs it. Exit 2 on a "
        "refusal.",
    )
    pub_bt.add_argument(
        "--run", required=True, help="The validation run's lake folder, e.g. backtests/<run>"
    )
    pub_bt.add_argument("--holdout-run", help="The same spec's holdout run's lake folder")
    pub_bt.add_argument("--name", required=True, help="The model version's name")
    pub_bt.add_argument("--version", required=True, help="The model version, e.g. v1.1")
    pub_bt.add_argument("--target", required=True, choices=["dev", "test", "live"])
    pub_bt.add_argument(
        "--env-file", type=Path, help="Only with --target live: the file holding production's URL"
    )

    if (argv if argv is not None else sys.argv[1:])[:1] == ["fallback"]:
        from engine import fallback

        sys.exit(fallback.main((argv if argv is not None else sys.argv[1:])[1:]))
    args = parser.parse_args(argv)

    if args.command == "ingest" and args.endpoint == "nflverse":
        if args.week is not None or args.param or args.season_type != "regular":
            ingest.error("nflverse takes --season and --target only")
        load_env()
        _ingest_nflverse(args.season, args.target or "dev")
    elif args.command == "ingest":
        if args.target is not None:
            ingest.error("--target is nflverse's; a CFBD ingest takes none")
        extra = _extra_params(ingest, args.param)
        try:
            query(args.endpoint, args.season, args.week, args.season_type, extra)
        except ValueError as e:
            ingest.error(str(e))
        load_env()
        if args.endpoint == "games":
            from engine.ingest import games

            games.ingest_games(args.season, args.week, args.season_type, direct_url("dev"))
        else:
            from engine.ingest import endpoints
            from engine.ingest.lake import open_lake

            endpoints.pull(
                open_lake(), args.endpoint, args.season, args.week, args.season_type, extra
            )
    elif args.command == "transform":
        load_env()  # before the LIVE check, so a LIVE in .env.local counts
        from engine.ingest.lake import open_lake
        from engine.transform import rebuild
        from engine.transform.features import PointInTimeError

        try:
            rebuild(open_lake())
        except UnsafeDatabaseError as e:
            _refuse(str(e))
        except PointInTimeError as e:  # a failed check: no feature or `TABLES` file replaced
            print(f"FAIL {e}")
            sys.exit(1)
        _quality()
    elif args.command == "check":
        load_env()
        _quality()
    elif args.command == "publish":
        load_env()
        _publish(args.target)
    elif args.command == "backfill":
        if args.first > args.last:
            backfill.error("--from must not be after --to.")
        load_env()
        _backfill(args.first, args.last, args.dry_run, args.max_calls)
    elif args.command == "lake":
        load_env()
        _sync(args.src, args.dst)
    elif args.command == "job":
        weekly = args.kind == "rate-and-predict"
        if weekly and not args.spec:
            job.error("rate-and-predict needs --spec")
        if not weekly and (args.spec or args.choices or args.name or args.dry_run):
            job.error("--spec, --choices, --name and --dry-run are rate-and-predict's")
        if args.kind != "scores" and args.sport:
            job.error("--sport is the scores job's")
        load_env()
        if weekly:
            _rate_job(args)
        elif args.kind == "scores":
            _scores_job(args.target, args.sport or "all", args.summary)
        else:
            _job(args.kind, args.target, args.summary)
    elif args.command == "backtest":
        seasons = _season_range(bt, args.seasons)
        load_env()
        _backtest(args, seasons)
    elif args.command == "compare":
        weeks = None if args.weeks is None else _week_range(cmp, args.weeks)
        load_env()
        _compare_runs(args.first, args.second, weeks, args.postseason)
    elif args.command == "tiers":
        seasons = _season_range(tiers, args.seasons)
        load_env()
        _tiers(seasons)
    elif args.command == "rate":
        load_env()  # before the LIVE check, so a LIVE in .env.local counts
        _rate(args)
    elif args.command == "pick":
        load_env()  # before the LIVE check, so a LIVE in .env.local counts
        _pick(args)
    elif args.command == "contest":
        if args.env_file is not None and args.target != "live":
            contest_add.error("--env-file is only for --target live")
        load_env()  # before the LIVE check, so a LIVE in .env.local counts
        _contest_add(args)
    elif args.command == "publish-backtest":
        if args.env_file is not None and args.target != "live":
            pub_bt.error("--env-file is only for --target live")
        load_env()  # before the LIVE check, so a LIVE in .env.local counts
        _publish_backtest(args)
    elif args.command == "seed":
        load_env()
        from engine.fixture import paste_journey, pick_journey, seed_fixture

        if args.what in ("paste-journey", "pick-journey"):
            if not args.project:
                parser.error(f"seed {args.what} needs --project")
            (paste_journey if args.what == "paste-journey" else pick_journey)(args.project)
        else:
            seed_fixture()


if __name__ == "__main__":
    main()
