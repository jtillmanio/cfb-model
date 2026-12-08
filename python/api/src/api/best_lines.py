"""Best lines (TASK-085, F-07): every game of a week still to kick off, against the best line
available to you, the market's or your contest's, ranked by the model's cover probability there.
Served on Picks › Best lines (`/picks`) and This Week's Best lines view (`/slate`), from the same
rows, so the two can't disagree.

- **Lines:** the market's is `/slate`'s current line (the newest pull by the API's clock, priced
  as `game_market`). The contest's is your first live contest's (the Contest page's default,
  D-175), its newest line for the game captured by the clock and before the game's cutoff (the
  import's rule, as the Contest page reads it).
- **Each line's quote** is the model against that line through `engine.core`, as `/slate`
  computes a game's numbers against the current line: the side the blended edge favours, that
  side's edge in points, and its displayed cover probability (D-143). Its tier is the one
  `engine.core.pick` gives at that line, so only a line that clears the version's pick rules
  (`min_edge_pts`, `min_prob`, and the game's two teams FBS, D-047) has one. This is what the line
  would be rated, not a stored pick's tier (unlike the Contest page's, D-186).
- **Best:** the line with the higher cover probability; a tie goes to the contest line, the one
  you can enter. With no model, the contest line when there is one.
- **Rank:** the best line's cover probability, then its edge, then the cutoff and the game (the
  games come in that order); a game with no model comes last.

This module holds the SQL pieces and the arithmetic, and imports only `engine.core`; the response
models are `/slate`'s (`slate.BestLinesOut`), which every screen that shows best lines returns.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from engine.core import MarginDistribution, PickRules, blended_margin, displayed_prob, pick
from engine.core.spec import fixed

from .shell import CUTOFF

Side = Literal["home", "away"]
Source = Literal["market", "contest"]
Tier = Literal["A", "B", "C"]

# Your first live contest (lowest id), the Contest screen's default until `user_settings` names
# one (M8.7, D-175). None without a caller (`:github` NULL) or a contest, so no contest lines.
CONTEST = """best_contest AS (
        SELECT c.id, c.name
        FROM contests c
        WHERE c.user_id = (SELECT u.id FROM users u WHERE u.github_id = :github)
            AND c.deleted_at IS NULL
        ORDER BY c.id
        LIMIT 1
    )"""

# Game `g`'s contest line: the contest's newest snapshot for it by the clock, before its cutoff,
# read through an index that leads with the contest (both of contest_lines' do).
CONTEST_JOIN = f"""LEFT JOIN LATERAL (
        SELECT l.spread_home
        FROM contest_lines l
        WHERE l.contest_id = (SELECT id FROM best_contest)
            AND l.game_id = g.id
            AND l.captured_at <= :now
            AND l.captured_at < {CUTOFF}
        ORDER BY l.captured_at DESC, l.id DESC
        LIMIT 1
    ) cl ON true"""

CONTEST_COLUMNS = (
    "cl.spread_home AS contest_spread_home,"
    " (SELECT id FROM best_contest) AS contest_id,"
    " (SELECT name FROM best_contest) AS contest_name"
)


@dataclass(frozen=True, slots=True)
class Quote:
    """The model against one line."""

    spread_home: float
    side: Side | None  # None: no model for the game
    edge: float | None  # points for `side`, ≥ 0
    cover_prob: float | None  # P(side covers this line), as displayed (D-143)
    tier: Tier | None  # only when the line clears the version's pick rules
    qualifies: bool  # the line clears the version's pick rules (`engine.core.pick`)


@dataclass(frozen=True, slots=True)
class Model:
    """What a game's quotes need: its prediction and its run's resolved rules and distribution."""

    pred_margin: float
    rules: PickRules
    dist: MarginDistribution
    pickable: bool  # both teams FBS that season (D-047)


@dataclass(frozen=True, slots=True)
class Line:
    key: int  # the game
    best: Source
    market: Quote | None
    contest: Quote | None

    @property
    def chosen(self) -> Quote:
        quote = self.market if self.best == "market" else self.contest
        assert quote is not None  # `best` names a line the game has
        return quote


def quote(spread_home: float, model: Model | None) -> Quote:
    if model is None:
        return Quote(spread_home, None, None, None, None, False)
    pred, rules = model.pred_margin, model.rules
    k = fixed(rules.market_shrinkage_k, "picks.market_shrinkage_k")
    edge = blended_margin(pred, spread_home, k) + spread_home  # > 0 likes home
    side: Side = "home" if edge >= 0 else "away"
    prob = displayed_prob(pred, spread_home, side, rules, model.dist)
    picked = pick(pred, spread_home, rules, model.dist) if model.pickable else None
    return Quote(
        spread_home=spread_home,
        side=side,
        edge=abs(edge),
        cover_prob=prob,
        tier=None if picked is None else picked.tier,
        qualifies=picked is not None,
    )


def line(key: int, market: float | None, contest: float | None, model: Model | None) -> Line | None:
    """The game's best line, or None when it has neither."""
    m = None if market is None else quote(market, model)
    c = None if contest is None else quote(contest, model)
    if m is None and c is None:
        return None
    if c is None:
        best: Source = "market"
    elif m is None or m.cover_prob is None or c.cover_prob is None:
        best = "contest"
    else:
        best = "market" if m.cover_prob > c.cover_prob else "contest"
    return Line(key, best, m, c)


def ranked(lines: list[Line]) -> list[Line]:
    """Best cover probability first, then edge; `lines` come in cutoff order, which a stable sort
    keeps for ties. Games with no model last."""

    def order(x: Line) -> tuple[bool, float, float]:
        chosen = x.chosen
        if chosen.cover_prob is None or chosen.edge is None:
            return (True, 0.0, 0.0)
        return (False, -chosen.cover_prob, -chosen.edge)

    return sorted(lines, key=order)
