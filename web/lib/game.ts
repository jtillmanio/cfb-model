import type { Tier } from "@/components/tier-badge";

import type { components } from "./api-types";
import {
  formatBet,
  formatClv,
  formatCoverPct,
  formatEdge,
  formatKickoff,
  formatLineNumber,
  formatLiveClock,
  formatLiveScore,
  formatMargin,
  formatModelLine,
  formatOrdinal,
  formatPercent,
  formatPoints,
  formatPrice,
  formatRecord,
  formatSpread,
  formatThreshold,
  formatUnits,
  formatWinPct,
  formatWinRate,
  signed,
  zoneLabel,
} from "./format";
import { coverStanding, SLATE_ZONE } from "./slate";

// Game Detail (S-03, TASK-091): what the page derives from `GET /api/py/games/{id}` (TASK-090,
// D-192) before drawing the header, The Number, the status band and Line movement. Pure and
// clock-free: the API's clock decided what the response holds (frozen at kickoff, live, final), and
// the zone is passed in. Every number is the response's, through format.ts; thresholds come from
// its `rules` (D-055), never a constant here.

export type Game = components["schemas"]["GameOut"];
export type GameTeam = components["schemas"]["GameTeamOut"];
export type Side = "home" | "away";

/** Every time on the page is Eastern until Settings' time zone lands (M8.8), as This Week's. */
export const GAME_ZONE = SLATE_ZONE;

/** The route's `[id]`: a positive whole number, or null (the page shows not-found, no API call). */
export function parseGameId(raw: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

const other = (side: Side): Side => (side === "home" ? "away" : "home");

function abbr(team: GameTeam): string {
  return team.abbreviation ?? team.school;
}

function abbrs(game: Game): { home: string; away: string } {
  return { home: abbr(game.home), away: abbr(game.away) };
}

/** `Texas vs Oklahoma` at a neutral site, else `Purdue @ Ohio State` (away first). */
export function gameTitle(game: Game): string {
  return `${game.away.school} ${game.neutral_site ? "vs" : "@"} ${game.home.school}`;
}

/** The side a line favours: home when `spread_home` is negative or zero (a pick'em reads from home). */
function favouriteOf(spreadHome: number): Side {
  return spreadHome > 0 ? "away" : "home";
}

/** A line from one side: negative when that side is favoured (`−7`). */
function fromSide(spreadHome: number, side: Side): number {
  return side === "home" ? spreadHome : -spreadHome;
}

// ---------------------------------------------------------------------------------------------
// Header

export type HeaderTeam = {
  school: string;
  abbreviation: string;
  rank: number | null;
  /** `5-0`: wins and losses in that season's finals before this game (D-192). */
  record: string;
  /** `3-2`, `3-2-1`: the same finals against the closing line, pushes only when there are any. */
  ats: string;
  fcs: boolean;
  color: string | null;
  logoUrl: string | null;
};

export type HeaderView = {
  title: string;
  separator: "vs" | "@";
  neutral: boolean;
  away: HeaderTeam;
  home: HeaderTeam;
  /** `Sat 10/10 · 7:30 PM ET`, `Sat 10/10 · TBA`. */
  kickoff: string;
  /** `Live · Q3 9:12`, `Final`, `Postponed`; null for a game still to play. */
  status: string | null;
  /** `Cotton Bowl, Dallas · neutral site`; null with no venue on a home field. */
  venue: string | null;
};

function atsRecord(team: GameTeam): string {
  return formatRecord(team.ats_wins, team.ats_losses, team.ats_pushes);
}

function headerTeam(team: GameTeam): HeaderTeam {
  return {
    school: team.school,
    abbreviation: abbr(team),
    rank: team.rank,
    record: formatRecord(team.wins, team.losses),
    ats: atsRecord(team),
    fcs: team.division !== null && team.division !== "fbs",
    color: team.color,
    logoUrl: team.logo_url,
  };
}

/** The game's date in the zone as `Sat 10/10`. */
function dayAndDate(game: Game, zone: string): string {
  if (game.kickoff_at === null) {
    const [year, month, day] = game.game_date.slice(0, 10).split("-").map(Number);
    const at = new Date(Date.UTC(year, month - 1, day));
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(at);
    return `${weekday} ${month}/${day}`;
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date(game.kickoff_at));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("month")}/${get("day")}`;
}

function kickoffText(game: Game, zone: string): string {
  if (game.kickoff_at === null) return `${dayAndDate(game, zone)} · TBA`;
  const at = new Date(game.kickoff_at);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(at);
  return `${dayAndDate(game, zone)} · ${time} ${zoneLabel(at, zone)}`;
}

function statusText(game: Game): string | null {
  switch (game.status) {
    case "in_progress": {
      const clock = formatLiveClock(game.period, game.clock);
      return clock === null ? "Live" : `Live · ${clock}`;
    }
    case "final":
      return "Final";
    case "postponed":
      return "Postponed";
    case "canceled":
      return "Canceled";
    default:
      return null;
  }
}

export function headerView(game: Game, zone: string = GAME_ZONE): HeaderView {
  const venue = game.venue
    ? [game.venue.name, game.venue.city].filter(Boolean).join(", ")
    : null;
  return {
    title: gameTitle(game),
    separator: game.neutral_site ? "vs" : "@",
    neutral: game.neutral_site,
    away: headerTeam(game.away),
    home: headerTeam(game.home),
    kickoff: kickoffText(game, zone),
    status: statusText(game),
    venue: game.neutral_site ? `${venue ? `${venue} · ` : ""}neutral site` : venue,
  };
}

// ---------------------------------------------------------------------------------------------
// The Number

export type PickedLine = {
  /** `Picked at`, `Not a pick`, `No prediction`. */
  label: string;
  /** The bet, set in bold after the label (`OU +6.5`); null when there is none. */
  bet: string | null;
  /** What follows (`now OU +6.5 · CLV 0.0`, `below v1.0's 2.5-pt threshold`). */
  tail: string | null;
};

export type SparkDay = {
  /** 0–1 along the sparkline, where the day's first pull sits. */
  at: number;
  /** `Sun`. */
  label: string;
  /** The newest pull's day. */
  latest: boolean;
};

/** A day label's width as a share of the sparkline at its narrowest (a phone's market cell). */
const DAY_LABEL = 0.16;

/** One label per day at its first pull; one that would run into the label before it is skipped,
 *  except the newest day's, which takes that label's place. The labels at the two ends sit inside
 *  the line, the rest centred on their pull. */
function sparkDays(pulls: number[], zone: string): SparkDay[] {
  if (pulls.length < 2) return [];
  const latest = dayKey(pulls.at(-1)!, zone);
  const out: SparkDay[] = [];
  const ends: number[] = [];
  let previous: string | null = null;
  for (const [i, t] of pulls.entries()) {
    const key = dayKey(t, zone);
    if (key === previous) continue;
    previous = key;
    const at = i / (pulls.length - 1);
    const left = at < DAY_LABEL / 2 ? at : at > 1 - DAY_LABEL / 2 ? at - DAY_LABEL : at - DAY_LABEL / 2;
    if (key === latest) {
      // The first day's label stays: it says where the line starts.
      while (out.length > 1 && left < ends.at(-1)!) {
        out.pop();
        ends.pop();
      }
    }
    if (out.length > 0 && left < ends.at(-1)!) continue;
    ends.push(left + DAY_LABEL);
    out.push({ at, label: weekdayOf(t, zone), latest: key === latest });
  }
  return out;
}

export type EdgeView =
  | { kind: "pick"; text: string; tier: Tier; line1: string; line2: string }
  | { kind: "none"; text: string; line1: string; line2: string }
  | { kind: "noline"; text: string; line1: string; line2: string };

export type NumberView = {
  /** `Point spread · Model v1.0 · updated Sun 6:00 AM ET`, or `Pregame · frozen at kickoff · Model v1.0`. */
  sub: string;
  frozen: boolean;
  picked: PickedLine;
  market: {
    /** `Market · consensus`, `Closing line · consensus` once frozen. */
    label: string;
    /** `TEX −6.5`, `No line`. */
    value: string;
    hasLine: boolean;
    /** `Opened TEX −7`, `Opened MICH −9 · no move`, `FCS game · checked every snapshot`. */
    sub: string;
    /** Every pull from the current favourite's side (more favoured is more negative). */
    spark: number[];
    /** The day labels under the sparkline. */
    days: SparkDay[];
  };
  /** Null when the version made no prediction for the game. */
  model: { value: string; sub: string } | null;
  edge: EdgeView | null;
  cover: {
    /** The side's bet the cover % is for (`OU +6.5`); null with no line. */
    bet: string | null;
    /** `65%`, or `—` with no line. */
    text: string;
    /** 0–100 for the bar; null with no line. */
    fill: number | null;
    /** Fill with the edge colour (a pick), else neutral. */
    pick: boolean;
    /** Break-even at the price, 0–100, for the tick. */
    breakeven: number;
    /** `Tick = 52.4% break-even at −110`. */
    note: string;
  } | null;
  win: {
    favourite: string;
    favouritePct: string;
    /** 0–100, the favourite's share of the bar. */
    favouriteShare: number;
    underdog: string;
    underdogPct: string;
    /** The favourite is home (the bar's colours follow the team, not the order). */
    favouriteSide: Side;
    sub: string;
  } | null;
};

const STANDARD_PRICE = -110;

/** Break-even win rate at an American price: 110 / 210 at −110. */
function breakEven(price: number): number {
  return price < 0 ? -price / (-price + 100) : 100 / (price + 100);
}

function versionLabel(game: Game): string {
  return game.shell.model?.version ?? "the model";
}

/** Why a game with a line isn't a pick, from the version's rules: `below v1.0's 2.5-pt threshold`. */
function notAPickReason(game: Game): string {
  const { model, rules } = game;
  const version = versionLabel(game);
  if (model === null) return "no prediction";
  if (model.edge === null) return "no line to bet";
  if (rules === null) return "no pick rules for this version";
  if (Math.abs(model.edge) < rules.min_edge_pts) {
    return `below ${version}'s ${formatThreshold(rules.min_edge_pts)}-pt threshold`;
  }
  if (model.cover_prob !== null && model.cover_prob < rules.min_prob) {
    return `below ${version}'s ${formatCoverPct(rules.min_prob)} cover floor`;
  }
  return "the pick rules pass on it";
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isFcsGame(game: Game): boolean {
  return [game.away, game.home].some((t) => t.division !== null && t.division !== "fbs");
}

function modelSub(game: Game, predMargin: number): string {
  const by = formatMargin(predMargin);
  if (by === formatMargin(0)) return "Even";
  const side: Side = predMargin > 0 ? "home" : "away";
  const where = game.neutral_site ? "on a neutral field" : side === "home" ? "at home" : "on the road";
  return `${game[side].school} by ${by} ${where}`;
}

function winSub(game: Game, favourite: Side, favouritePct: number): string {
  if (game.market.current_spread_home === null) return "Model only; no market to compare";
  if (favouritePct < 60) return "Close to a coin flip";
  return `${game[favourite].school} is a clear favorite`;
}

export function numberView(game: Game, zone: string = GAME_ZONE): NumberView {
  const names = abbrs(game);
  const { market, model, pick, rules } = game;
  const frozen = game.frozen_at !== null;
  const current = market.current_spread_home;
  const version = versionLabel(game);
  const shown = game.predictions.find((p) => p.shown);

  const sub = frozen
    ? `Pregame · frozen at kickoff · Model ${version}`
    : `Point spread · Model ${version}${
        shown ? ` · updated ${formatKickoff(shown.made_at, game.game_date, { zone })}` : ""
      }`;

  // The market cell.
  const favourite = current === null ? "home" : favouriteOf(current);
  const spark = market.snapshots.map((s) => fromSide(s.spread_home, favourite));
  let marketSub: string;
  if (current === null) {
    marketSub = isFcsGame(game) ? "FCS game · checked every snapshot" : "No line posted yet";
  } else if (market.opening_spread_home === null) {
    marketSub = frozen ? "Closed at kickoff" : "No opening line recorded";
  } else {
    const opened = `Opened ${formatSpread(market.opening_spread_home, names.home, names.away)}`;
    const moved =
      market.opening_spread_home !== current || market.snapshots.some((s) => s.spread_home !== current);
    marketSub = frozen ? `${opened} · closed at kickoff` : moved ? opened : `${opened} · no move`;
  }

  // What was picked, or why nothing was.
  let picked: PickedLine;
  if (model === null) {
    picked = { label: "No prediction", bet: null, tail: "the model has no line for this game" };
  } else if (pick !== null && current !== null) {
    const now = formatBet(current, pick.side, names.home, names.away);
    const clv = frozen ? pick.clv : pick.clv_so_far;
    const clvText = clv === null ? "" : ` · CLV ${signed(clv, 1)}`;
    picked = {
      label: "Picked at",
      bet: formatBet(pick.line, pick.side, names.home, names.away),
      tail: `${frozen ? "closed" : "now"} ${now}${clvText}`,
    };
  } else {
    picked = { label: "Not a pick", bet: null, tail: notAPickReason(game) };
  }

  // Edge.
  let edge: EdgeView | null = null;
  if (model !== null) {
    if (model.edge === null || current === null) {
      edge = {
        kind: "noline",
        text: "—",
        line1: "Needs a market line",
        line2: isFcsGame(game)
          ? "Books often skip FCS games. Checked with every line snapshot."
          : "Checked with every line snapshot.",
      };
    } else {
      const text = formatEdge(model.edge, names.home, names.away);
      if (model.tier !== null && model.side !== null && rules !== null) {
        const line = pick?.side === model.side ? pick.line : current;
        edge = {
          kind: "pick",
          text,
          tier: model.tier,
          line1: `Pick: ${formatBet(line, model.side, names.home, names.away)}`,
          line2: `Tier ${model.tier} = edge of ${formatThreshold(rules.tiers[model.tier])}+ pts`,
        };
      } else {
        edge = { kind: "none", text, line1: "Not a pick", line2: capitalise(notAPickReason(game)) };
      }
    }
  }

  // Cover chance: the side the edge favours, at the current line (D-143's displayed probability).
  let cover: NumberView["cover"] = null;
  if (model !== null) {
    const price = pick?.price ?? STANDARD_PRICE;
    const be = breakEven(price);
    const note = `Tick = ${formatWinRate(be)} break-even at ${formatPrice(price)}`;
    if (model.cover_prob === null || model.side === null || current === null) {
      cover = { bet: null, text: "—", fill: null, pick: false, breakeven: be * 100, note };
    } else {
      cover = {
        bet: formatBet(current, model.side, names.home, names.away),
        text: formatCoverPct(model.cover_prob),
        fill: model.cover_prob * 100,
        pick: model.tier !== null,
        breakeven: be * 100,
        note,
      };
    }
  }

  // Win chance, straight up: the model's favourite first.
  let win: NumberView["win"] = null;
  if (model !== null) {
    const homePct = Math.round(model.home_win_prob * 100);
    const fav: Side = model.home_win_prob >= 0.5 ? "home" : "away";
    const favPct = fav === "home" ? homePct : 100 - homePct;
    win = {
      favourite: names[fav],
      // The two shares come from one rounding, so they always add to 100.
      favouritePct: formatPercent(favPct / 100),
      favouriteShare: favPct,
      underdog: names[other(fav)],
      underdogPct: formatPercent((100 - favPct) / 100),
      favouriteSide: fav,
      sub: winSub(game, fav, favPct),
    };
  }

  return {
    sub,
    frozen,
    picked,
    market: {
      label: frozen && current !== null ? "Closing line · consensus" : "Market · consensus",
      value: formatSpread(current, names.home, names.away),
      hasLine: current !== null,
      sub: marketSub,
      spark,
      days: sparkDays(
        market.snapshots.map((s) => Date.parse(s.captured_at)),
        zone,
      ),
    },
    model: model === null ? null : { value: formatModelLine(model.pred_margin, names.home, names.away), sub: modelSub(game, model.pred_margin) },
    edge,
    cover,
    win,
  };
}

// ---------------------------------------------------------------------------------------------
// The gap: the model's and the market's margins on one axis, the edge between them

export type GapTick = { at: number; label: string };

export type GapView = {
  /** Positions are 0–100 along the axis. */
  model: { at: number; label: string };
  market: { at: number; label: string };
  edge: { from: number; to: number; label: string };
  ticks: GapTick[];
};

/** From the market favourite's side: `TEX by 6.5`, `OU by 2`, `Even`. */
function byLabel(value: number, favourite: string, underdog: string, digits: "model" | "market"): string {
  if (formatMargin(value) === formatMargin(0)) return "Even";
  const text = digits === "model" ? formatMargin(value) : formatPoints(value);
  return `${value > 0 ? favourite : underdog} by ${text}`;
}

export function gapView(game: Game): GapView | null {
  const { model } = game;
  const current = game.market.current_spread_home;
  if (model === null || current === null || model.edge === null) return null;
  const names = abbrs(game);
  const fav = favouriteOf(current);
  const favName = names[fav];
  const dogName = names[other(fav)];
  // Margins from the market favourite's side: positive is that team winning.
  const modelMargin = fav === "home" ? model.pred_margin : -model.pred_margin;
  const marketMargin = -fromSide(current, fav);
  const lo = Math.min(0, modelMargin, marketMargin) - 1;
  const hi = Math.max(0, modelMargin, marketMargin) + 2.5;
  const range = hi - lo;
  const step = range <= 12 ? 2 : range <= 30 ? 5 : 10;
  const at = (v: number) => ((v - lo) / range) * 100;
  const ticks: GapTick[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    ticks.push({ at: at(v), label: byLabel(v, favName, dogName, "market") });
  }
  return {
    model: { at: at(modelMargin), label: `Model · ${byLabel(modelMargin, favName, dogName, "model")}` },
    market: { at: at(marketMargin), label: `Market · ${byLabel(marketMargin, favName, dogName, "market")}` },
    edge: {
      from: at(Math.min(modelMargin, marketMargin)),
      to: at(Math.max(modelMargin, marketMargin)),
      label: `${formatMargin(model.edge)}-pt edge`,
    },
    ticks,
  };
}

// ---------------------------------------------------------------------------------------------
// The explanation under the gap

export type Explainer = { text: string; backtest: string | null };

export function explainer(game: Game): Explainer | null {
  const { model, rules } = game;
  if (model === null) return null;
  const current = game.market.current_spread_home;
  // Compared as printed, so a model at 6.46 against a 6.5 line is not "only 6.5".
  const modelBy = Number(formatMargin(model.pred_margin));
  const modelByText = formatMargin(model.pred_margin);
  const modelEven = modelByText === formatMargin(0);
  const modelSide: Side = model.pred_margin > 0 ? "home" : "away";
  const modelText = modelEven ? "The model has it even." : null;

  if (current === null || model.edge === null) {
    const projects = modelEven ? "an even game" : `${game[modelSide].school} by ${modelByText}`;
    return {
      text: `No sportsbook has posted a line for this game yet, so there is nothing to disagree with. The model still projects ${projects}.`,
      backtest: null,
    };
  }

  const fav = favouriteOf(current);
  const marketBy = Math.abs(current);
  const marketText =
    marketBy === 0 ? "The market has it even." : `The market has ${game[fav].school} by ${formatPoints(marketBy)}.`;
  const same = modelSide === fav && modelBy > 0;
  const only = same && modelBy < marketBy ? "only " : "";
  const modelSentence =
    modelText ?? `The model has ${game[modelSide].school} by ${only}${modelByText}.`;
  const gap = formatMargin(model.edge);

  let verdict: string;
  if (model.tier !== null && model.side !== null) {
    const pickSide = model.side;
    const getting = fromSide(current, pickSide) > 0;
    verdict = `That ${gap}-point gap is the edge, and it points to ${game[pickSide].school} ${
      getting ? "getting" : "giving"
    } the points.`;
  } else if (rules !== null && Math.abs(model.edge) < rules.min_edge_pts) {
    verdict = `A ${gap}-point gap is under the ${formatThreshold(rules.min_edge_pts)} points ${versionLabel(
      game,
    )} needs, so there is no pick.`;
  } else {
    verdict = `The ${gap}-point gap isn't a pick: ${notAPickReason(game)}.`;
  }

  // The backtest's calibration bin (the shell's, D-190) when this cover % falls inside it.
  const bin = game.shell.calibration_bin;
  const prob = model.cover_prob;
  const inBin =
    bin !== null &&
    bin.predicted !== null &&
    bin.hit_rate !== null &&
    prob !== null &&
    prob >= bin.low &&
    (bin.high === null || prob < bin.high);
  const backtest = inBin
    ? `Backtest check: picks the model rated ${formatWinRate(bin.predicted!)} actually won ${formatWinRate(bin.hit_rate!)}.`
    : null;

  return { text: `${marketText} ${modelSentence} ${verdict}`, backtest };
}

// ---------------------------------------------------------------------------------------------
// The status band: live and final games (Game Detail States, Pass C1 C3a/b/e/f)

export type BandFact = { label: string; value: string; tone: "ink" | "pos" | "neg" | "push"; cover?: boolean };

export type BandView = {
  kind: "live" | "final";
  /** `LIVE · Q3 9:12`, `FINAL`. */
  tag: string;
  /** `PUR 3 · OSU 24`, `UNLV 24 · BSU 31`: away first, under the LIVE or FINAL tag. */
  score: string;
  result: {
    /** `…` live, `✓` / `✗` / `=` graded, null with no pick. */
    glyph: string | null;
    tone: "pos" | "neg" | "push" | "ink" | "muted";
    title: string;
    sub: string;
  };
  facts: BandFact[];
};

function leadText(game: Game): string {
  const away = game.away_points ?? 0;
  const home = game.home_points ?? 0;
  if (away === home) return "Tied";
  const leader: Side = home > away ? "home" : "away";
  return `${game[leader].school} leads by ${Math.abs(home - away)}`;
}

export function bandView(game: Game): BandView | null {
  const live = game.status === "in_progress";
  const final = game.status === "final";
  if (!live && !final) return null;
  const names = abbrs(game);
  const { pick, model, market } = game;
  const away = game.away_points ?? 0;
  const home = game.home_points ?? 0;
  const close = market.closing_spread_home ?? market.current_spread_home;
  const closeFact: BandFact[] =
    close === null ? [] : [{ label: "Closing line", value: formatSpread(close, names.home, names.away), tone: "ink" }];

  if (live) {
    const clock = formatLiveClock(game.period, game.clock);
    const facts: BandFact[] = [...closeFact];
    let result: BandView["result"];
    if (pick !== null) {
      const bet = formatBet(pick.line, pick.side, names.home, names.away);
      const standing = coverStanding(away, home, pick.side, pick.line);
      const title =
        standing.state === "covering"
          ? `${bet} · Covering by ${formatPoints(standing.cushion)}`
          : standing.state === "push"
            ? `${bet} · On the number`
            : `${bet} · Not covering yet`;
      const needs = standing.needs !== null ? `; ${game[pick.side].school} needs ${standing.needs}+` : "";
      result = {
        glyph: "…",
        tone: standing.state === "covering" ? "pos" : standing.state === "push" ? "push" : "neg",
        title,
        sub: `${leadText(game)}${needs}. Not final until it's final.`,
      };
      if (pick.clv !== null) {
        facts.push({ label: "CLV", value: formatClv(pick.clv), tone: clvTone(pick.clv) });
      }
      facts.push({ label: "Pregame cover", value: formatCoverPct(pick.cover_prob), tone: "ink", cover: true });
    } else {
      result = { glyph: null, tone: "muted", title: "Not a pick", sub: `${leadText(game)}. Not final until it's final.` };
      if (model?.cover_prob != null) {
        facts.push({ label: "Pregame cover", value: formatCoverPct(model.cover_prob), tone: "ink", cover: true });
      }
    }
    return {
      kind: "live",
      tag: clock === null ? "LIVE" : `LIVE · ${clock}`,
      score: formatLiveScore(names.away, away, names.home, home),
      result,
      facts,
    };
  }

  // Final.
  const facts: BandFact[] = [];
  let result: BandView["result"];
  const winner: Side | null = home === away ? null : home > away ? "home" : "away";
  const margin = Math.abs(home - away);
  const scoreLine =
    winner === null ? "It ended in a tie." : `${game[winner].school} won by ${margin}.`;
  if (pick !== null && (pick.result === "won" || pick.result === "lost" || pick.result === "push")) {
    const bet = formatBet(pick.line, pick.side, names.home, names.away);
    const words = { won: "Covered", lost: "Missed", push: "Push" } as const;
    result = {
      glyph: pick.result === "won" ? "✓" : pick.result === "lost" ? "✗" : "=",
      tone: pick.result === "won" ? "pos" : pick.result === "lost" ? "neg" : "push",
      title: `${bet} · ${words[pick.result]}`,
      sub: `${scoreLine} Pick ${pick.result === "push" ? "pushed" : pick.result}.`,
    };
    if (pick.clv !== null) facts.push({ label: "Final CLV", value: formatClv(pick.clv), tone: clvTone(pick.clv) });
    if (pick.units !== null) {
      facts.push({ label: "Units", value: formatUnits(pick.units), tone: pick.units > 0 ? "pos" : pick.units < 0 ? "neg" : "push" });
    }
  } else {
    const covered =
      game.cover === null || close === null
        ? "No pick"
        : game.cover === "push"
          ? "No pick · push"
          : `No pick · ${formatBet(close, game.cover, names.home, names.away)} covered`;
    result = { glyph: null, tone: "muted", title: covered, sub: scoreLine };
    facts.push(...closeFact);
  }
  if (model !== null && winner !== null) {
    facts.push({
      label: "Straight up",
      value: `${names[winner]} won · model had ${formatWinPct(model.home_win_prob, names.home, names.away)}`,
      tone: "ink",
    });
  }
  return {
    kind: "final",
    tag: "FINAL",
    score: formatLiveScore(names.away, away, names.home, home),
    result,
    facts,
  };
}

function clvTone(clv: number): BandFact["tone"] {
  const tenths = Math.round(clv * 10);
  return tenths > 0 ? "pos" : tenths < 0 ? "neg" : "push";
}

// ---------------------------------------------------------------------------------------------
// Line movement (F-06): a step through every pull, or a past season's open and close

export type LinePoint = {
  /** Epoch ms of the pull. */
  t: number;
  /** The line from the favourite's side (more favoured is more negative). */
  value: number;
  /** `−7`, `+1`, `PK`. */
  label: string;
  /** The first pull or a new number: drawn as a larger dot. */
  changed: boolean;
  /** Its number is printed: every change, or past MAX_LABELS changes only the open, the latest
   *  and the most and least favoured lines, so a busy week stays readable. */
  labelled: boolean;
};

/** More changes than this and only the open, the latest and the extremes are labelled. */
const MAX_LABELS = 8;

export type LineChart =
  | { kind: "none"; caption: string }
  | {
      kind: "openclose";
      /** `TEX`. */
      team: string;
      caption: string;
      open: { value: number; label: string };
      close: { value: number; label: string };
    }
  | {
      kind: "steps";
      team: string;
      caption: string;
      points: LinePoint[];
      /** Epoch ms of kickoff; null for TBA. */
      kickoff: number | null;
      /** `Kickoff Sat 7:30 PM`. */
      kickoffLabel: string | null;
      /** The current pick's line when it was made, from the favourite's side. */
      pick: { t: number; value: number; label: string } | null;
      /** Epoch ms of the first pull of each day, for the axis (`Sun`, `Mon`). */
      dayTicks: number[];
      /** The y axis' extent and ticks, from the favourite's side. */
      domain: [number, number];
      yTicks: number[];
      summary: string;
    };

/** `Sun` for an instant in the zone. */
export function weekdayOf(t: number, zone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short" }).format(new Date(t));
}

function dayKey(t: number, zone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).format(
    new Date(t),
  );
}

export function lineChart(game: Game, zone: string = GAME_ZONE): LineChart {
  const names = abbrs(game);
  const { market } = game;

  if (game.past_season) {
    const open = market.opening_spread_home;
    const close = market.closing_spread_home ?? market.current_spread_home;
    if (open === null || close === null) return { kind: "none", caption: "No lines were stored for this game" };
    const fav = favouriteOf(close);
    return {
      kind: "openclose",
      team: names[fav],
      caption: `${game[fav].school} spread · opening and closing line only (past season)`,
      open: { value: fromSide(open, fav), label: formatLineNumber(open, fav) },
      close: { value: fromSide(close, fav), label: formatLineNumber(close, fav) },
    };
  }

  const snaps = market.snapshots;
  if (snaps.length === 0) {
    return { kind: "none", caption: isFcsGame(game) ? "No line yet: books often skip FCS games" : "No line posted yet" };
  }

  const reference = market.current_spread_home ?? snaps.at(-1)!.spread_home;
  const fav = favouriteOf(reference);
  const points: LinePoint[] = snaps.map((s, i) => ({
    t: Date.parse(s.captured_at),
    value: fromSide(s.spread_home, fav),
    label: formatLineNumber(s.spread_home, fav),
    changed: i === 0 || s.spread_home !== snaps[i - 1].spread_home,
    labelled: false,
  }));
  const changes = points.filter((p) => p.changed).length;
  const lowest = Math.min(...points.map((p) => p.value));
  const highest = Math.max(...points.map((p) => p.value));
  const firstAt = (value: number) => points.findIndex((p) => p.value === value);
  for (const [i, p] of points.entries()) {
    p.labelled =
      changes <= MAX_LABELS
        ? p.changed
        : i === 0 || i === points.length - 1 || i === firstAt(lowest) || i === firstAt(highest);
  }

  const kickoff = game.kickoff_at === null ? null : Date.parse(game.kickoff_at);
  const kickoffLabel =
    game.kickoff_at === null
      ? null
      : `Kickoff ${formatKickoff(game.kickoff_at, game.game_date, { zone, inTable: true })}`;

  const pick = game.pick
    ? {
        t: Date.parse(game.pick.picked_at),
        value: fromSide(game.pick.line, fav),
        label: `Picked ${formatBet(game.pick.line, game.pick.side, names.home, names.away)}`,
      }
    : null;

  const seen = new Set<string>();
  const dayTicks: number[] = [];
  for (const p of points) {
    const key = dayKey(p.t, zone);
    if (!seen.has(key)) {
      seen.add(key);
      dayTicks.push(p.t);
    }
  }

  const values = [...points.map((p) => p.value), ...(pick ? [pick.value] : [])];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo;
  const step = span <= 3 ? 0.5 : span <= 8 ? 1 : 2;
  const domain: [number, number] = [Math.floor(lo / step) * step - step / 2, Math.ceil(hi / step) * step + step / 2];
  const yTicks: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + 1e-9; v += step) yTicks.push(v);

  const first = points.at(0)!;
  const last = points.at(-1)!;
  const frozen = game.frozen_at !== null;
  const caption = `${game[fav].school} spread at each line snapshot · opened ${first.label}, ${frozen ? "closed" : "now"} ${last.label}`;
  const moves = points.filter((p, i) => i > 0 && p.changed).length;
  const summary =
    moves === 0
      ? `${game[fav].school} opened ${first.label} and hasn't moved.`
      : `Opened ${game[fav].school} ${first.label}, moved ${moves} ${moves === 1 ? "time" : "times"}, ${frozen ? "closed" : "now"} ${last.label}.`;

  return {
    kind: "steps",
    team: names[fav],
    caption,
    points,
    kickoff,
    kickoffLabel,
    pick,
    dayTicks,
    domain,
    yTicks,
    summary,
  };
}

// ---------------------------------------------------------------------------------------------
// The three panels under The Number (TASK-092): drivers, the margin distribution, the unit matchup.
// The UI never computes model math: the points, the outcome split and the percentiles are the
// response's; what is done here is orientation (which side is positive), running totals, whole-
// number rounding that still adds to 100, and words.

/** A prediction exists: the three panels draw from it, live and final games included (D-192). */
export function panelsShown(game: Game): boolean {
  return game.model !== null;
}

/** Strip float noise from a running sum, and the sign of a zero. */
function tidy(value: number): number {
  return Math.round(value * 1e9) / 1e9 + 0;
}

const nameOf = (game: Game, side: Side): string => game[side].school;

// Prediction drivers: a waterfall from the model's favourite's side.

export type DriverRow = {
  /** `Texas pass offense vs Oklahoma pass defense`, `Home field (neutral site)`. */
  label: string;
  /** From the reference side: positive helps it. */
  value: number;
  /** `+3.8`, `−2.4`, `0.0`. */
  points: string;
  /** `= +2.2`: the running total after this row. */
  running: string;
  /** The running total before and after this row, from the reference side. */
  before: number;
  after: number;
  /** The abbreviation of the team the row helps; null when it is even. */
  team: string | null;
  side: Side | null;
};

export type DriversView = {
  /** The side drawn as positive: the model's favourite (home on an even model line). */
  reference: Side;
  /** Each side's abbreviation and colour, for the "Helps …" chips. */
  teams: Record<Side, { abbr: string; color: string | null }>;
  subtitle: string;
  rows: DriverRow[];
  total: { value: number; text: string; team: string; line: string };
  /** The axis runs from −domain to +domain. */
  domain: number;
  ticks: number[];
  plain: string;
  math: string;
};

/** `pass` for `Pass EPA/play`; null for an input whose name isn't one word. */
function unitWord(inputLabel: string | null): string | null {
  const found = inputLabel === null ? null : /^(\w+) EPA\/play$/.exec(inputLabel);
  return found ? found[1].toLowerCase() : null;
}

function driverLabel(game: Game, d: Game["drivers"][number]): string {
  if (d.kind === "home_field") return game.neutral_site ? `${d.label} (neutral site)` : d.label;
  if (d.kind !== "unit" || d.offense === null || d.defense === null) return d.label;
  const off = nameOf(game, d.offense);
  const def = nameOf(game, d.defense);
  const word = unitWord(d.input_label);
  if (word !== null) return `${off} ${word} offense vs ${def} ${word} defense`;
  return `${off} offense vs ${def} defense${d.input_label ? ` · ${d.input_label.toLowerCase()}` : ""}`;
}

export function driversView(game: Game): DriversView | null {
  const { model } = game;
  if (model === null || game.drivers.length === 0) return null;
  const names = abbrs(game);
  const reference: Side = model.pred_margin >= 0 ? "home" : "away";
  const flip = reference === "home" ? 1 : -1;
  // Largest first, as the boards draw them; the sort is stable, so ties keep the response's order.
  const drivers = [...game.drivers].sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  let run = 0;
  const rows: DriverRow[] = drivers.map((d) => {
    const value = tidy(d.points * flip);
    const before = run;
    run = tidy(run + value);
    const even = signed(value, 1) === signed(0, 1);
    const side: Side | null = even ? null : value > 0 ? reference : other(reference);
    return {
      label: driverLabel(game, d),
      value,
      points: signed(value, 1),
      running: `= ${signed(run, 1)}`,
      before,
      after: run,
      team: side === null ? null : names[side],
      side,
    };
  });

  const totalValue = tidy(model.pred_margin * flip);
  const biggest = Math.max(totalValue, ...rows.flatMap((r) => [Math.abs(r.value), Math.abs(r.before), Math.abs(r.after)]));
  const step = biggest <= 8 ? 2 : biggest <= 20 ? 5 : 10;
  const half = Math.max(4, Math.ceil(biggest / step) * step);
  const ticks: number[] = [];
  for (let v = -half; v <= half; v += step) ticks.push(v);

  const refName = nameOf(game, reference);
  const otherName = nameOf(game, other(reference));
  const lead = formatMargin(model.pred_margin);
  const even = lead === formatMargin(0);
  const units = rows.filter((_, i) => drivers[i].kind !== "home_field");
  const top = units.filter((r) => r.value > 0).sort((a, b) => b.value - a.value)[0];
  const answer = units.filter((r) => r.value < 0).sort((a, b) => a.value - b.value)[0];
  const current = game.market.current_spread_home;
  const plain = [
    "Read top to bottom: each bar starts where the last one ended.",
    top ? `${refName}'s biggest push is ${top.label} (${top.points}).` : null,
    answer ? `${otherName}'s best answer is ${answer.label} (${answer.points}).` : null,
    even ? "Altogether the model has it even." : `Altogether the model has ${refName} ahead by ${lead}.`,
    current === null ? null : `The market line is ${formatSpread(current, names.home, names.away)}.`,
  ]
    .filter((part) => part !== null)
    .join(" ");

  // The sum as the rows read: from the favourite's side, in their order.
  const terms = rows.map((r, i) => {
    const text = formatMargin(Math.abs(r.value));
    const negative = r.points.startsWith("−");
    return i === 0 ? `${negative ? "−" : ""}${text}` : `${negative ? "−" : "+"} ${text}`;
  });
  const math =
    `Each term is one stat's weight times one team's rating, minus the other team's, in points. ` +
    `Positive helps ${refName}, negative helps ${otherName}: ${terms.join(" ")} = ${signed(totalValue, 1)}. ` +
    `Home field is part of the sum, and is 0.0 at a neutral site.`;

  return {
    reference,
    teams: {
      home: { abbr: names.home, color: game.home.color },
      away: { abbr: names.away, color: game.away.color },
    },
    subtitle: even ? "Why the model has it even" : `Why the model has ${refName} by ${lead}`,
    rows,
    total: {
      value: totalValue,
      text: signed(totalValue, 1),
      team: names[reference],
      line: `= model line ${formatModelLine(model.pred_margin, names.home, names.away)}`,
    },
    domain: half,
    ticks,
    plain,
    math,
  };
}

// Projected margin: the distribution's curve, the market line, the covering side's area, the split.

export type DistributionPoint = {
  /** The final margin from the positive side's view (positive: that side wins by x). */
  x: number;
  /** The share of outcomes landing on this whole-number margin. */
  p: number;
  /** `p` where the model's side covers, else 0: the shaded area. */
  cover: number;
};

export type SplitPart = {
  key: "underdog" | "between" | "covers" | "push";
  label: string;
  /** A whole percent; the parts add to 100. */
  pct: number;
  /** The model's side covers in this part (the bar tints it like the curve's shaded area). */
  covering: boolean;
};

/** One side of the market line, labelled inside the curve: `OU covers`, `65%`. */
export type SideLabel = { name: string; pct: string };

export type DistributionView = {
  /** The market favourite's side (the model's when there is no line): the right of the axis. */
  positive: Side;
  subtitle: string;
  points: DistributionPoint[];
  domain: [number, number];
  ticks: { value: number; label: string }[];
  model: { x: number; label: string };
  market: { x: number; label: string } | null;
  cover: { side: Side; team: string; text: string; pick: boolean } | null;
  /** Each side's chance to cover, left and right of the market line; null with no model side. */
  sides: { negative: SideLabel; positive: SideLabel } | null;
  /** `Final margin · Oklahoma wins ← → Texas wins`. */
  axisTitle: string;
  split: { parts: SplitPart[] } | null;
  caption: string;
  plain: string;
  math: string;
};

/** Whole percents of `values` (summing to about 1) that add to exactly 100 (largest remainder). */
function wholePercents(values: number[]): number[] {
  const scaled = values.map((v) => v * 100);
  const floors = scaled.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = scaled.map((v, i) => ({ i, rest: v - floors[i] })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors;
}

export function distributionView(game: Game): DistributionView | null {
  const { model, distribution: dist } = game;
  if (model === null || dist === null) return null;
  const names = abbrs(game);
  const out = dist.outcomes;
  const positive: Side = out ? out.favorite : dist.center >= 0 ? "home" : "away";
  const negative = other(positive);
  const flip = positive === "home" ? 1 : -1;
  const centre = tidy(dist.center * flip);

  const spread = out ? Math.abs(out.spread_home) : null;
  const coverSide: Side | null = out && model.side !== null && model.cover_prob !== null ? model.side : null;
  const covers = (x: number): boolean => {
    if (coverSide === null || spread === null) return false;
    return coverSide === positive ? x > spread : x < spread;
  };
  const points: DistributionPoint[] = dist.points
    .map((pt) => {
      const x = tidy(pt.margin * flip);
      return { x, p: pt.prob, cover: covers(x) ? pt.prob : 0 };
    })
    .sort((a, b) => a.x - b.x);

  const sd = dist.sd;
  let lo = Math.floor((centre - 2.5 * sd) / 10) * 10;
  let hi = Math.ceil((centre + 2.5 * sd) / 10) * 10;
  lo = Math.min(lo, 0, spread === null ? 0 : -10);
  hi = Math.max(hi, 0, spread === null ? 0 : Math.ceil(spread / 10) * 10);
  // Few, wide ticks: four labels at most, so "TEX by 40" and its neighbour never touch on a phone.
  const span = hi - lo;
  const step = span <= 30 ? 10 : span <= 60 ? 20 : span <= 120 ? 40 : 80;
  const ticks: { value: number; label: string }[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    ticks.push({ value: v, label: v === 0 ? "Even" : `${v > 0 ? names[positive] : names[negative]} by ${Math.abs(v)}` });
  }

  const by = byLabel(centre, names[positive], names[negative], "model");
  const modelLabel = `Model ${by}`;
  const sdText = formatPoints(sd);
  const subtitle = `Where the final score could land · centred on ${by} · σ ${sdText}`;
  const width = `About two thirds of games land within ${sdText} points of the model's number.`;
  const market = out
    ? { x: spread!, label: `Market ${formatSpread(out.spread_home, names.home, names.away)}` }
    : null;

  let split: DistributionView["split"] = null;
  let cover: DistributionView["cover"] = null;
  let sides: DistributionView["sides"] = null;
  let caption: string;
  let plain: string;
  let math = `The margin (home − away) is ${
    dist.kind === "normal" ? "Normal" : "the empirical margin distribution"
  } with centre ${signed(dist.center, 1)} and σ ${sdText}.`;

  if (out && spread !== null) {
    const fav = out.favorite;
    const dog = other(fav);
    const lowestCover = Math.floor(spread) + 1;
    const highestBetween = Math.ceil(spread) - 1;
    const raw: { key: SplitPart["key"]; label: string; value: number }[] = [
      { key: "underdog", label: `${nameOf(game, dog)} wins`, value: out.underdog_wins },
      {
        key: "between",
        label: highestBetween < 1 ? `${names[fav]} wins, no cover` : highestBetween === 1 ? `${names[fav]} by 1` : `${names[fav]} by 1–${highestBetween}`,
        value: out.favorite_wins_without_covering,
      },
      { key: "covers", label: spread === 0 ? `${names[fav]} wins` : `${names[fav]} by ${lowestCover}+`, value: out.favorite_covers },
      { key: "push", label: `${names[fav]} by ${formatPoints(spread)}`, value: out.push },
    ];
    const pcts = wholePercents(raw.map((r) => r.value));
    const covering = (key: SplitPart["key"]): boolean =>
      coverSide === null ? false : coverSide === fav ? key === "covers" : key === "underdog" || key === "between";
    const parts: SplitPart[] = raw
      .map((r, i) => ({ key: r.key, label: r.label, pct: pcts[i], covering: covering(r.key) }))
      .filter((part) => part.pct > 0 || part.key === "underdog" || part.key === "covers");
    split = { parts };
    const pctOf = (key: SplitPart["key"]) => parts.find((part) => part.key === key)?.pct ?? 0;

    if (coverSide !== null) {
      const n = formatCoverPct(model.cover_prob!);
      const team = nameOf(game, coverSide);
      cover = { side: coverSide, team, text: n, pick: model.tier !== null };
      // The model's side reads The Number's cover %; the other reads the response's split.
      const otherProb =
        coverSide === fav ? out.underdog_wins + out.favorite_wins_without_covering : out.favorite_covers;
      const label = (side: Side): SideLabel => ({
        name: `${names[side]} covers`,
        pct: side === coverSide ? n : formatCoverPct(otherProb),
      });
      sides = { negative: label(negative), positive: label(positive) };
      caption = `${team} covers in ${n} of outcomes.`;
      const detail =
        coverSide === dog
          ? `It wins outright in ${pctOf("underdog")}%${
              highestBetween >= 1 ? `, and loses by ${highestBetween} or fewer in another ${pctOf("between")}%` : ""
            }. ${nameOf(game, fav)} has to win by ${lowestCover}+ to cover.`
          : `It has to win by ${lowestCover}+, which happens in ${pctOf("covers")}% of outcomes. ${nameOf(game, dog)} wins outright in ${pctOf("underdog")}%.`;
      plain = `${detail} ${width}`;
      math += ` ${team} covers when the margin is ${coverSide === "home" ? ">" : "<"} ${signed(-out.spread_home, 1)}: P = ${n}.`;
    } else {
      caption = "The model has no side at this line.";
      plain = width;
    }
  } else {
    caption = "No sportsbook line yet, so there is no cover chance to show.";
    plain = `The model's margin is ${by}. ${width}`;
  }

  return {
    positive,
    subtitle,
    points,
    domain: [lo, hi],
    ticks,
    model: { x: centre, label: modelLabel },
    market,
    cover,
    sides,
    axisTitle: `Final margin · ${nameOf(game, negative)} wins ← → ${nameOf(game, positive)} wins`,
    split,
    caption,
    plain,
    math,
  };
}

// Unit matchup: each offense against the defense it faces, as percentiles.

export type UnitBar = {
  /** `TEX offense 97th`, `FUR offense not rated`. */
  text: string;
  /** The words either side of the value: `TEX offense`, and `97th` or `Not rated`. */
  name: string;
  value: string;
  /** 0–100; null for an unrated team. */
  pct: number | null;
  /** The team the bar belongs to. */
  side: Side;
};

export type UnitRow = { input: string; label: string; offense: UnitBar; defense: UnitBar };

export type UnitGroup = {
  side: Side;
  /** `When Texas has the ball`. */
  title: string;
  rows: UnitRow[];
};

export type UnitsView = { groups: UnitGroup[]; plain: string; math: string };

function unitBar(game: Game, unit: Game["units"][number], side: Side, role: "offense" | "defense"): UnitBar {
  const found = unit[side];
  const team = abbr(game[side]);
  const name = `${team} ${role}`;
  if (found === null) return { text: `${name} not rated`, name, value: "Not rated", pct: null, side };
  const pct = role === "offense" ? found.offense_pct : found.defense_pct;
  const ordinal = formatOrdinal(Math.round(pct));
  return { text: `${name} ${ordinal}`, name, value: ordinal, pct, side };
}

export function unitsView(game: Game): UnitsView | null {
  if (game.model === null || game.units.length === 0) return null;
  const groups: UnitGroup[] = (["away", "home"] as const).map((side) => ({
    side,
    title: `When ${nameOf(game, side)} has the ball`,
    rows: game.units.map((u) => ({
      input: u.input,
      label: u.label,
      offense: unitBar(game, u, side, "offense"),
      defense: unitBar(game, u, other(side), "defense"),
    })),
  }));

  let widest: { gap: number; group: UnitGroup; row: UnitRow } | null = null;
  for (const group of groups) {
    for (const row of group.rows) {
      if (row.offense.pct === null || row.defense.pct === null) continue;
      const gap = row.offense.pct - row.defense.pct;
      if (widest === null || gap > widest.gap) widest = { gap, group, row };
    }
  }
  let plain: string;
  if (widest === null) {
    plain = "No matchup to compare: a team here isn't rated.";
  } else if (widest.gap <= 0) {
    plain = "Every defense here is at least as good as the offense it faces.";
  } else {
    const { group, row } = widest;
    const attack = nameOf(game, group.side);
    const defense = nameOf(game, other(group.side));
    plain =
      `${attack}'s ${row.label} offense (${formatOrdinal(Math.round(row.offense.pct!))} percentile) against ` +
      `${defense}'s ${formatOrdinal(Math.round(row.defense.pct!))}-percentile defense is the widest gap on the board.`;
  }
  const math =
    "Each bar is a percentile among the FBS teams rated this week: the share of them this unit is above, " +
    "with ties counting half. 50th is average, and higher is better for offense and for defense.";
  return { groups, plain, math };
}


// ---------------------------------------------------------------------------------------------
// Recent form vs the spread (TASK-094): each team's last results against the closing line, as the
// response lists them, oldest first.

type FormResult = GameTeam["form"][number]["result"];

export type FormMark = {
  result: FormResult;
  /** `Wk 4`, or `Post` for a postseason game. */
  week: string;
  /** The mark's accessible name: `Week 4: Covered`. */
  label: string;
};

export type FormRow = {
  side: Side;
  school: string;
  abbr: string;
  color: string | null;
  /** The season's record against the spread, as the header's: `3-2`. */
  record: string;
  /** Empty: no graded games yet. */
  marks: FormMark[];
};

export type FormView = {
  /** Away then home. */
  rows: FormRow[];
  /** `Oklahoma has covered 4 of 5, Texas 3 of 5.`; null with no marks. */
  summary: string | null;
};

const FORM_WORDS: Record<FormResult, string> = { covered: "Covered", missed: "Missed", push: "Push" };

function formMark({ season_type, week, result }: GameTeam["form"][number]): FormMark {
  const post = season_type === "postseason";
  return {
    result,
    week: post ? "Post" : `Wk ${week}`,
    label: `${post ? "Postseason" : `Week ${week}`}: ${FORM_WORDS[result]}`,
  };
}

export function formView(game: Game): FormView {
  const rows: FormRow[] = (["away", "home"] as const).map((side) => {
    const team = game[side];
    return {
      side,
      school: team.school,
      abbr: abbr(team),
      color: team.color,
      record: atsRecord(team),
      marks: team.form.map(formMark),
    };
  });
  const covered = (row: FormRow) => row.marks.filter((m) => m.result === "covered").length;
  const parts = rows
    .filter((row) => row.marks.length > 0)
    .sort((a, b) => covered(b) - covered(a))
    .map((row, i) => `${row.school}${i === 0 ? " has covered" : ""} ${covered(row)} of ${row.marks.length}`);
  return { rows, summary: parts.length > 0 ? `${parts.join(", ")}.` : null };
}
