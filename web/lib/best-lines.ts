import type { Tier } from "@/components/tier-badge";

import type { components } from "./api-types";
import { formatBet, formatCoverPct, formatEdge, formatSpread, formatKickoff, formatWinRate } from "./format";
import { SLATE_ZONE } from "./slate";

// Best lines (S-07 Picks › Best lines and S-01 This Week › Best lines, TASK-087): what the board
// derives from the `best_lines` block both `/picks` and `/slate` carry (TASK-085, `BestLinesOut`).
// Pure and clock-free. Nothing here computes a number the API owns (edge, cover, tier, whether a
// line clears the rules): it chooses a quote per source, re-ranks, and formats.

export type BestLines = components["schemas"]["BestLinesOut"];
export type BestLine = components["schemas"]["BestLineOut"];
export type BestQuote = components["schemas"]["BestQuoteOut"];
export type BestBin = components["schemas"]["ShellBinOut"];
type Team = BestLine["home"];

/** `both`: the better of the contest's line and the market's. `contest`: the contest's line only. */
export type BestSource = "both" | "contest";

/**
 * The contest's short name for tags and chips: its first word ("Splash work league" → "Splash").
 * The response carries only the contest's id and name, so this is a guess a `platform` would end.
 */
export function shortContestName(name: string): string {
  return name.trim().split(/\s+/)[0] || "Contest";
}

/** The two source chips, or none when the user has no contest (every row is then the market's). */
export function sourceChips(contest: BestLines["contest"]): { value: BestSource; label: string }[] {
  if (contest === null) return [];
  const short = shortContestName(contest.name);
  return [
    { value: "both", label: `${short} + Market` },
    { value: "contest", label: `${short} only` },
  ];
}

// ---------------------------------------------------------------------------------------------
// One row

export type BestRowView = {
  id: number;
  href: string;
  /** Position in the shown ranking, from 1. */
  rank: number;
  /** The team the bet is on (the home team when the model has no side). */
  team: { abbr: string; school: string; logoUrl: string | null; color: string | null; fcs: boolean };
  /** `vs Texas · N`, `@ LSU`: the opponent from the picked team's side. */
  game: string;
  /** `Sat 7:30 PM`. */
  kickoff: string;
  /** The line written as the bet: `OU +7`. */
  bet: string;
  source: "contest" | "market";
  /** The contest's short name, or `Market`. */
  sourceLabel: string;
  /** `Not in Splash` on a market line: the contest can't take it. Null on a contest line, or with no contest. */
  notInContest: string | null;
  /** The other source's line and cover, `Market OU +6` · `63%`; null when the game has no other line. */
  other: { text: string; cover: string | null; note: string | null } | null;
  /** `+5.7 OU`; `qualifies` is the response's, not a comparison made here. */
  edge: { text: string; qualifies: boolean };
  /** `64%`, `—` with no model. */
  cover: { text: string; prob: number | null };
  tier: Tier | null;
};

type Chosen = { row: BestLine; kind: "contest" | "market"; quote: BestQuote };

function abbr(team: Team): string {
  return team.abbreviation ?? team.school;
}

/** The team a quote backs: its side, or the home team when the model has no side on the line. */
function backed(row: BestLine, quote: BestQuote): Team {
  return quote.side === "away" ? row.away : row.home;
}

function betText(row: BestLine, quote: BestQuote): string {
  return quote.side === null
    ? formatSpread(quote.spread_home, abbr(row.home), abbr(row.away))
    : formatBet(quote.spread_home, quote.side, abbr(row.home), abbr(row.away));
}

/** The quote each row is shown at under a source; null when a row has none there (it is dropped). */
function choose(row: BestLine, source: BestSource): Chosen | null {
  if (source === "contest") return row.contest === null ? null : { row, kind: "contest", quote: row.contest };
  // `best` names the better line, a tie going to the contest: the response decided it.
  const quote = row[row.best];
  if (quote !== null) return { row, kind: row.best, quote };
  const other = row.best === "contest" ? row.market : row.contest;
  return other === null ? null : { row, kind: row.best === "contest" ? "market" : "contest", quote: other };
}

/** Cover % high to low, quotes with no model last: `best_lines.ranked`'s order. */
function byCoverThenEdge(a: Chosen, b: Chosen): number {
  const cover = (c: Chosen) => c.quote.cover_prob ?? Number.NEGATIVE_INFINITY;
  const edge = (c: Chosen) => c.quote.edge ?? Number.NEGATIVE_INFINITY;
  return cover(b) - cover(a) || edge(b) - edge(a);
}

function otherOf(chosen: Chosen, best: BestLines, source: BestSource): BestRowView["other"] {
  const { row, kind, quote } = chosen;
  const rival = kind === "contest" ? row.market : row.contest;
  if (rival === null) return null;
  const label = kind === "contest" ? "Market" : shortContestName(best.contest?.name ?? "Contest");
  const better =
    source === "contest" && rival.cover_prob !== null && (quote.cover_prob === null || rival.cover_prob > quote.cover_prob);
  return {
    text: `${label} ${betText(row, rival)}`,
    cover: rival.cover_prob === null ? null : formatCoverPct(rival.cover_prob),
    note: better ? "better, not in contest" : null,
  };
}

function viewOf(chosen: Chosen, rank: number, best: BestLines, source: BestSource): BestRowView {
  const { row, kind, quote } = chosen;
  const picked = backed(row, quote);
  const short = shortContestName(best.contest?.name ?? "Contest");
  const opponent = picked === row.home ? row.away : row.home;
  const game = row.neutral_site
    ? `vs ${opponent.school} · N`
    : `${picked === row.home ? "vs" : "@"} ${opponent.school}`;
  const edgePts = quote.edge === null || quote.side === null ? null : quote.side === "home" ? quote.edge : -quote.edge;
  return {
    id: row.game_id,
    href: `/games/${row.game_id}`,
    rank,
    team: {
      abbr: abbr(picked),
      school: picked.school,
      logoUrl: picked.logo_url,
      color: picked.color,
      fcs: picked.division !== null && picked.division !== "fbs",
    },
    game,
    kickoff: formatKickoff(row.kickoff_at, row.game_date, { zone: SLATE_ZONE, inTable: true }),
    bet: betText(row, quote),
    source: kind,
    sourceLabel: kind === "contest" ? short : "Market",
    notInContest: kind === "market" && best.contest !== null ? `Not in ${short}` : null,
    other: otherOf(chosen, best, source),
    edge: { text: formatEdge(edgePts, abbr(row.home), abbr(row.away)), qualifies: quote.qualifies },
    cover: {
      text: quote.cover_prob === null ? "—" : formatCoverPct(quote.cover_prob),
      prob: quote.cover_prob,
    },
    tier: quote.tier,
  };
}

/**
 * The rows to show under a source, ranked from 1. With both sources the response's order stands (it
 * is `best_lines.ranked`); with the contest alone each game moves to its contest quote and is
 * re-ranked the same way (cover %, then edge, then the response's order) without a second call.
 */
export function bestRows(best: BestLines, source: BestSource): BestRowView[] {
  const chosen = best.rows.flatMap((row) => choose(row, source) ?? []);
  // Array#sort is stable, so equal cover and edge keep the response's order.
  const ordered = source === "contest" ? [...chosen].sort(byCoverThenEdge) : chosen;
  return ordered.map((c, i) => viewOf(c, i + 1, best, source));
}

/** The schools of the games the contest-only view drops (they have no contest line), in rank order. */
export function hiddenSchools(best: BestLines, source: BestSource): string[] {
  if (source !== "contest") return [];
  return best.rows.flatMap((row) => {
    if (row.contest !== null) return [];
    const quote = row.market;
    return quote === null ? [] : [backed(row, quote).school];
  });
}

// ---------------------------------------------------------------------------------------------
// The threshold line, the empty states and the banner

/**
 * Rows whose line clears the rules go above the pick threshold, the rest below it, each keeping
 * its rank. With no threshold in the response there is no line to draw and every row is above.
 */
export function splitAtThreshold(
  rows: BestRowView[],
  minEdgePts: number | null,
): { line: boolean; above: BestRowView[]; below: BestRowView[] } {
  if (minEdgePts === null) return { line: false, above: rows, below: [] };
  return { line: true, above: rows.filter((r) => r.edge.qualifies), below: rows.filter((r) => !r.edge.qualifies) };
}

/** `noLines`: nothing to rank (lines aren't posted). `bestEmpty`: rows, but none clears the threshold. */
export type EmptyKind = "noLines" | "bestEmpty";

export function emptyKind(rows: BestRowView[], minEdgePts: number | null): EmptyKind | null {
  if (rows.length === 0) return "noLines";
  if (minEdgePts !== null && rows.every((r) => !r.edge.qualifies)) return "bestEmpty";
  return null;
}

/** The banner's numbers: the backtest's calibration bin the response quotes (fractions → one decimal). */
export function bannerText(bin: BestBin | null): string {
  if (bin === null || bin.predicted === null || bin.hit_rate === null) {
    return "The backtest has no calibration bin for this version yet.";
  }
  return `In the backtest: ${formatWinRate(bin.predicted)} predicted, ${formatWinRate(bin.hit_rate)} hit.`;
}
