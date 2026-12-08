"""Writes week6_detail.json: what Game Detail (TASK-090) reads that the other fixture files don't
hold (docs/02-architecture.md › Seed data).

Run from python/: `uv run python db/seeds/fixture/generate_detail.py`. The test DB only (D-089);
db/tests/test_model_schema.py checks the file is exactly what `build()` returns.

- **Units:** every FBS team rated entering week 6 (models.json's teams and week6_filler.json's,
  114) gets `off` and `def` summing to its week-6 rating, and `components`, one entry per v1.0
  input (D-117, D-139: `{id: {off, def}}` in points), summing to them, so a unit matchup can rank
  each team's offense and defense among the week's teams. The top ten keep models.json's `off`
  and `def` (sample-data.md § 4); everyone else's split is drawn with a fixed seed.
- **The large instance** (docs/02 › Performance checks: Game Detail's large instance is fixture
  data): NC State @ Michigan State, a filler game still to play at the slate time, gets a pull
  every six hours between its Sunday and Thursday pulls, the line walking from MSU +10 to +5.5 and
  back. v1.0 re-evaluates at each pull as `engine.publish.picks` does (D-140): a row only when the
  side or tier changes, a pass once a standing pick drops. The newest row is a pass, so the game
  has no current pick and "9 picks", the record and its current line don't move.
"""

from __future__ import annotations

import importlib.util
import json
import random
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from engine.core import ModelSpec, NormalMargin, blended_margin, displayed_prob, expected_value
from engine.core.picks import pick
from engine.core.spec import fixed

HERE = Path(__file__).parent
SEED = 20261090
VERSION = "v1.0"
WEEK = 6
GAME = "2026-w6-ncst-msu"
PRICE = -110  # the fixture book quotes no price (D-132)
PICKED_AFTER = timedelta(minutes=8)  # the lines job picks a few minutes after its pull
FIRST_PULL = datetime.fromisoformat("2026-10-04T16:02:00+00:00")  # Sun 12:02 PM ET
EVERY = timedelta(hours=6)
# Michigan State's line at each pull from FIRST_PULL on, every six hours to Thu 6:02 PM ET, all
# between the game's Sunday (+10) and Thursday 9:02 PM ET (+10) pulls.
WALK = (10.0, 9.5, 8.5, 8.0, 7.0, 7.0, 6.5, 5.5, 5.5, 6.5, 7.5, 8.0, 8.5, 8.5, 9.0, 9.5, 9.5, 10.0)


def _load(name: str) -> dict[str, Any]:
    return json.loads((HERE / name).read_text(encoding="utf-8"))


def _dump_module() -> Any:
    """generate_picks.py's `dump`, so every generated file shares one layout."""
    spec = importlib.util.spec_from_file_location("generate_picks", HERE / "generate_picks.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _split(rng: random.Random, total: float, inputs: list[str]) -> dict[str, float]:
    """`total` in points over the inputs, each to a tenth, summing to it."""
    parts: dict[str, float] = {}
    for stat in inputs[:-1]:
        parts[stat] = round(total * rng.uniform(0.25, 0.45) + rng.uniform(-1.5, 1.5), 1)
    parts[inputs[-1]] = round(total - sum(parts.values()), 1)
    return parts


def _units(models: dict[str, Any], filler: dict[str, Any], inputs: list[str]) -> dict[str, Any]:
    rng = random.Random(SEED)
    ratings = models["ratings"]
    index = ratings["weeks"].index(WEEK)
    week6 = {t: r[index] for t, r in ratings["teams"].items()}
    week6 |= {r["team"]: r["by_week"][index] for r in filler["ratings"]}
    given = ratings["units"]["teams"]
    assert ratings["units"]["week"] == WEEK
    units: dict[str, Any] = {}
    for team in sorted(week6):
        rating = week6[team]
        if team in given:
            off, dfn = given[team]["off"], given[team]["def"]
            assert abs(off + dfn - rating) < 1e-9, team  # sample-data § 4's split sums
        else:
            off = round(rating * rng.uniform(0.35, 0.65) + rng.uniform(-3.0, 3.0), 1)
            dfn = round(rating - off, 1)
        o, d = _split(rng, off, inputs), _split(rng, dfn, inputs)
        units[team] = {
            "off": off,
            "def": dfn,
            "components": {s: {"off": o[s], "def": d[s]} for s in inputs},
        }
    return units


def _history(models: dict[str, Any], filler: dict[str, Any]) -> dict[str, Any]:
    (version,) = [v for v in models["versions"] if v["version"] == VERSION]
    (backtest,) = [b for b in models["backtests"] if b["version"] == VERSION]
    rules = (
        ModelSpec.model_validate(version["spec"])
        .resolve(backtest["fitted_params"]["choices"])
        .picks
    )
    dist = NormalMargin(models["predictions"]["margin_sd"])
    (pred,) = [p["pred_margin"] for p in filler["predictions"] if p["game"] == GAME]
    (game,) = [g for g in filler["games"] if g["source_id"] == GAME]
    pulls = [g["captured_at"] for g in [*game["lines"]] if g["captured_at"]]
    k = fixed(rules.market_shrinkage_k, "picks.market_shrinkage_k")

    snapshots: list[dict[str, Any]] = []
    picks: list[dict[str, Any]] = []
    held: tuple[str, str | None] | None = None
    for i, line in enumerate(WALK):
        at = FIRST_PULL + i * EVERY
        stamp = at.isoformat().replace("+00:00", "Z")
        assert pulls[0] < stamp < pulls[-1]
        snapshots.append({"captured_at": stamp, "spread_home": line})
        made = pick(pred, line, rules, dist)
        if made is None:
            if held is None:
                continue
            edge = blended_margin(pred, line, k) + line
            side = "home" if edge >= 0 else "away"
            prob = displayed_prob(pred, line, side, rules, dist)
            stored: dict[str, Any] = {"side": None, "tier": None, "stake_units": 0.0}
            held = None
        elif held == (made.side, made.tier):
            continue
        else:
            edge, prob = made.edge, made.prob
            stored = {"side": made.side, "tier": made.tier, "stake_units": 1.0}
            held = (made.side, made.tier)
        picks.append({
            "snapshot": stamp,
            "created_at": (at + PICKED_AFTER).isoformat().replace("+00:00", "Z"),
            "market": "spread",
            **stored,
            "line": line,
            "price": PRICE,
            "model_prob": round(prob, 4),
            "edge_pts": round(edge, 1),
            "expected_value": round(expected_value(prob, PRICE), 4),
        })  # fmt: skip
    assert held is None  # the newest row is a pass: no current pick
    return {"game": GAME, "snapshots": snapshots, "picks": picks}


def build() -> dict[str, Any]:
    models, filler = _load("models.json"), _load("week6_filler.json")
    (version,) = [v for v in models["versions"] if v["version"] == VERSION]
    inputs = [i["stat"] for i in version["spec"]["inputs"]]
    units = _units(models, filler, inputs)
    assert len(units) == 114  # every FBS team rated entering week 6 (02 › Seed data)
    return {
        "_source": (
            "Written by generate_detail.py (TASK-090); never edit by hand. `units`: each FBS"
            " team's v1.0 offense and defense entering week 6 and its components per input"
            " (D-139), the top ten's off/def from models.json (sample-data § 4), the rest drawn"
            " with a fixed seed. `history`: Game Detail's large instance, NC State @ Michigan"
            " State's pulls every six hours from Sunday to Thursday and v1.0's re-evaluated picks"
            " at them, the newest a pass. Times are UTC; spreads are home-side. Test DB only"
            " (D-089)."
        ),
        "version": VERSION,
        "week": WEEK,
        "inputs": inputs,
        "units": [{"team": t, **u} for t, u in units.items()],
        "history": [_history(models, filler)],
    }


if __name__ == "__main__":
    text = _dump_module().dump(build())
    (HERE / "week6_detail.json").write_text(text, encoding="utf-8", newline="\n")
