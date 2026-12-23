import type { ResultState } from "@/components/result-marker";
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
  formatRecord,
  formatUnits,
  formatWinRate,
  signed,
} from "./format";
import { coverStanding, SLATE_ZONE, type SlateWeek, type StripSegment, type Tone } from "./slate";

// Picks (S-07, TASK-086): what the page derives from the `/picks` response (TASK-085, D-190).
// Pure and clock-free: every time is a fixed instant and the zone is passed in. Nothing here
// computes a number the API owns (edge, cover, CLV, result, units, records): it only formats them.
// The API sends a week's picks already sorted (tier, then edge now), so the order is kept.

export type Picks = components["schemas"]["PicksOut"];
export type PicksPick = components["schemas"]["PickOut"];
export type PicksWeek = components["schemas"]["PicksWeekOut"];
export type PicksRecord = components["schemas"]["PicksRecordOut"];
export type PicksWeekRecord = components["schemas"]["PicksWeekRecordOut"];

type Side = PicksPick["side"];

// ---------------------------------------------------------------------------------------------
// Tabs and caption

export type PicksTab = "week" | "best" | "past";

/** `?tab=past` opens Past weeks, `?tab=best` Best lines; anything else, a repeated parameter included, is the week. */
export function parsePicksTab(params: Record<string, string | string[] | undefined>): PicksTab {
  return params.tab === "past" || params.tab === "best" ? params.tab : "week";
}

/** `/picks`, `/picks?tab=best`, `/picks?season=2026&week=1[&type=postseason][&tab=past]`. */
export function picksHref(week: SlateWeek | null, tab: PicksTab): string {
  const query = new URLSearchParams();
  if (week !== null) {
    query.set("season", String(week.season));
    query.set("week", String(week.week));
    if (week.season_type === "postseason") query.set("type", "postseason");
  }
  if (tab !== "week") query.set("tab", tab);
  const text = query.toString();
  return text === "" ? "/picks" : `/picks?${text}`;
}

export function picksCaption(): string {
  return "Model recommendations against the spread · every pick graded automatically";
}

/** The three tab labels: `Week 6 · 9` (the week's picks), `Best lines · 10` (the ranked games) and `Past weeks · 5`. */
export function picksTabs(
  week: Pick<SlateWeek, "season_type" | "week"> | null,
  picks: number,
  pastWeeks: number,
  bestLines: number,
): { week: string; best: string; past: string } {
  const name =
    week === null ? "This week" : week.season_type === "postseason" ? "Postseason" : `Week ${week.week}`;
  return { week: `${name} · ${picks}`, best: `Best lines · ${bestLines}`, past: `Past weeks · ${pastWeeks}` };
}

// ---------------------------------------------------------------------------------------------
// One pick of the week

export type RowStatus =
  | { kind: "scheduled"; kickoff: string }
  /** Live: never graded, never "lost" (F-32). `note` is `Covering`, `On the number`, `Not covering · needs 28+`. */
  | { kind: "live"; clock: string | null; score: string; note: string; tone: Tone }
  | { kind: "final"; result: ResultState | "void"; score: string; units: string | null; unitsTone: Tone }
  | { kind: "other"; label: string };

export type PickRow = {
  id: number;
  href: string;
  tier: Tier | null;
  /** The side picked: filters and the favourite/underdog read it. */
  side: Side;
  /** From the line as the side picked sees it: `fav` lays points, `dog` takes them, a pick'em is `pk`. */
  fav: "fav" | "dog" | "pk";
  venue: "home" | "away" | "neutral";
  /** The picked team's conference that season; null when the team has none. */
  conference: string | null;
  team: { abbr: string; school: string; logoUrl: string | null; color: string | null; rank: number | null; fcs: boolean };
  /** `MISS +2.5`. */
  bet: string;
  /** `Ole Miss @ LSU · Sat 3:30 PM`. */
  matchup: string;
  /** `+2.5` and `Sun 6:10 AM`. */
  pickedLine: string;
  pickedWhen: string;
  /** The line now, from the side picked; `closed` once the game has a close. */
  now: { line: string | null; label: "unchanged" | "moved" | "closed" | "—"; moved: boolean };
  /** D-140's sign. `so far` is against the current line, `final` against the close. */
  clv: { text: string; label: "so far" | "final"; tone: Tone } | null;
  edge: {
    /** Home-positive, as `EdgePill` takes it. */
    homePts: number | null;
    home: string;
    away: string;
    /** The version's pick threshold; `Infinity` when the response has none. */
    threshold: number;
    /** `+3.9 MISS` when the edge at the pick prints differently from the edge now. */
    atPick: string | null;
  };
  cover: { text: string; prob: number | null; was: string | null };
  status: RowStatus;
};

const ZONE = SLATE_ZONE;

export function toneOf(value: number): Tone {
  const tenths = Math.round(value * 10);
  return tenths > 0 ? "pos" : tenths < 0 ? "neg" : "muted";
}

/** A side's edge is positive when it likes that side; `EdgePill` wants home-positive. */
function homePositive(edgeForSide: number, side: Side): number {
  return side === "home" ? edgeForSide : -edgeForSide;
}

const RESULT: Record<string, ResultState> = { won: "covered", lost: "not_covered", push: "push" };

function teams(pick: PicksPick) {
  const { away, home } = pick.game;
  return { away, home, awayAbbr: away.abbreviation ?? away.school, homeAbbr: home.abbreviation ?? home.school };
}

/** The leader first, an even game away first: `OSU 24, PUR 3`. */
function scoreText(pick: PicksPick): string {
  const { game } = pick;
  const { awayAbbr, homeAbbr } = teams(pick);
  const away = game.away_points ?? 0;
  const home = game.home_points ?? 0;
  return home > away ? `${homeAbbr} ${home}, ${awayAbbr} ${away}` : `${awayAbbr} ${away}, ${homeAbbr} ${home}`;
}

/** The graded result as the marker draws it; a void or a not-yet-graded pick keeps its word. */
function gradeOf(pick: PicksPick): ResultState | "void" {
  return RESULT[pick.result] ?? (pick.result === "void" ? "void" : "pending");
}

function resultTone(units: number | null): Tone {
  return units === null ? "muted" : toneOf(units);
}

function statusOf(pick: PicksPick): RowStatus {
  const { game } = pick;
  switch (game.status) {
    case "scheduled":
      return { kind: "scheduled", kickoff: formatKickoff(game.kickoff_at, game.game_date, { zone: ZONE, inTable: true }) };
    case "in_progress": {
      // Where the pick stands against its line right now; never a grade (F-32, AC-2).
      const standing = coverStanding(game.away_points ?? 0, game.home_points ?? 0, pick.side, pick.line);
      const note =
        standing.state === "covering"
          ? "Covering"
          : standing.state === "push"
            ? "On the number"
            : `Not covering${standing.needs !== null ? ` · needs ${standing.needs}+` : ""}`;
      const tone: Tone = standing.state === "covering" ? "pos" : standing.state === "push" ? "muted" : "neg";
      return { kind: "live", clock: formatLiveClock(game.period, game.clock), score: scoreText(pick), note, tone };
    }
    case "final":
      return {
        kind: "final",
        result: gradeOf(pick),
        score: scoreText(pick),
        units: pick.units === null ? null : formatUnits(pick.units),
        unitsTone: resultTone(pick.units),
      };
    case "postponed":
      return { kind: "other", label: "Postponed" };
    case "canceled":
      return { kind: "other", label: "Canceled" };
  }
}

function favOf(side: Side, line: number): PickRow["fav"] {
  const own = side === "home" ? line : -line; // the line from the side picked: negative lays points
  return own < 0 ? "fav" : own > 0 ? "dog" : "pk";
}

function rowOf(pick: PicksPick, threshold: number): PickRow {
  const { game } = pick;
  const { away, home, awayAbbr, homeAbbr } = teams(pick);
  const picked = pick.side === "home" ? home : away;
  const pickedAbbr = pick.side === "home" ? homeAbbr : awayAbbr;

  const current = pick.current_spread_home;
  const closed = pick.closing_spread_home !== null;
  const shownLine = closed ? pick.closing_spread_home : current;
  const moved = shownLine !== null && shownLine !== pick.line;

  const clv = pick.clv ?? pick.clv_so_far;
  const edgeNow = pick.edge_now;
  const edgeShown = edgeNow ?? pick.edge_at_pick;
  const atPick = formatEdge(homePositive(pick.edge_at_pick, pick.side), homeAbbr, awayAbbr);
  const nowText = formatEdge(homePositive(edgeShown, pick.side), homeAbbr, awayAbbr);
  const coverShown = pick.cover_now ?? pick.cover_at_pick;
  const coverText = formatCoverPct(coverShown);
  const wasText = formatCoverPct(pick.cover_at_pick);

  return {
    id: game.id,
    href: `/games/${game.id}`,
    tier: pick.tier,
    side: pick.side,
    fav: favOf(pick.side, pick.line),
    venue: game.neutral_site ? "neutral" : pick.side,
    conference: picked.conference,
    team: {
      abbr: pickedAbbr,
      school: picked.school,
      logoUrl: picked.logo_url,
      color: picked.color,
      rank: picked.rank,
      fcs: picked.division !== null && picked.division !== "fbs",
    },
    bet: formatBet(pick.line, pick.side, homeAbbr, awayAbbr),
    matchup: `${away.school} @ ${home.school} · ${formatKickoff(game.kickoff_at, game.game_date, { zone: ZONE, inTable: true })}`,
    pickedLine: formatLineNumber(pick.line, pick.side),
    pickedWhen: formatKickoff(pick.picked_at, game.game_date, { zone: ZONE, inTable: true }),
    now:
      shownLine === null
        ? { line: null, label: "—", moved: false }
        : { line: formatLineNumber(shownLine, pick.side), label: closed ? "closed" : moved ? "moved" : "unchanged", moved },
    clv: clv === null ? null : { text: signed(clv, 1), label: pick.clv !== null ? "final" : "so far", tone: toneOf(clv) },
    edge: {
      homePts: edgeNow === null ? null : homePositive(edgeNow, pick.side),
      home: homeAbbr,
      away: awayAbbr,
      threshold,
      atPick: edgeNow !== null && nowText !== atPick ? atPick : null,
    },
    cover: {
      text: pick.cover_now === null ? "—" : coverText,
      prob: pick.cover_now,
      was: pick.cover_now !== null && coverText !== wasText ? wasText : null,
    },
    status: statusOf(pick),
  };
}

/** This week's rows, in the response's order. `threshold` is the version's pick threshold. */
export function weekRows(picks: PicksPick[], threshold: number | null): PickRow[] {
  return picks.map((pick) => rowOf(pick, threshold ?? Number.POSITIVE_INFINITY));
}

// ---------------------------------------------------------------------------------------------
// Filters

export type Filters = {
  tier: Tier | "all";
  conference: string | "all";
  side: "fav" | "dog" | "all";
  venue: "home" | "away" | "all";
};

export const NO_FILTERS: Filters = { tier: "all", conference: "all", side: "all", venue: "all" };

export const OTHER_CONFERENCE = "Other";

/** How many filters are on: the count on the phone's Filters button. */
export function activeFilters(filters: Filters): number {
  return (Object.values(filters) as string[]).filter((value) => value !== "all").length;
}

export type Conferences = { named: string[]; other: boolean };

/** What a filter reads of a row, this week's or a past week's. */
type Filterable = Pick<PickRow, "tier" | "fav" | "venue" | "conference">;

/**
 * The conference chips: the `max` conferences with the most picks (ties by name), then Other for
 * everything else, a pick with no conference included. `other` is false when nothing is left over.
 */
export function conferenceOptions(rows: Pick<PickRow, "conference">[], max = 3): Conferences {
  const counts = new Map<string, number>();
  for (const row of rows) if (row.conference !== null) counts.set(row.conference, (counts.get(row.conference) ?? 0) + 1);
  const named = [...counts.entries()]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, max)
    .map(([name]) => name);
  return { named, other: rows.some((row) => row.conference === null || !named.includes(row.conference)) };
}

/** The rows every filter lets through: exactly the picks that match all of them. */
export function filterRows<T extends Filterable>(rows: T[], filters: Filters, named: string[] = []): T[] {
  return rows.filter((row) => {
    if (filters.tier !== "all" && row.tier !== filters.tier) return false;
    if (filters.side !== "all" && row.fav !== filters.side) return false;
    if (filters.venue !== "all" && row.venue !== filters.venue) return false;
    if (filters.conference === "all") return true;
    if (filters.conference === OTHER_CONFERENCE) return row.conference === null || !named.includes(row.conference);
    return row.conference === filters.conference;
  });
}

// ---------------------------------------------------------------------------------------------
// The record strips

/** American price → the win rate that breaks even: −110 is 110 / 210, 52.4%. */
export function breakEven(price: number | null): number {
  const risk = Math.abs(price ?? -110);
  return risk / (risk + 100);
}

/** The price most picks were made at (ties: the first), for the break-even tick. */
export function commonPrice(picks: PicksPick[]): number | null {
  const counts = new Map<number, number>();
  for (const pick of picks) counts.set(pick.price, (counts.get(pick.price) ?? 0) + 1);
  let best: number | null = null;
  for (const [price, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = price;
  return best;
}

/** The season before its first pick (the API sends none): 0-0 with no win %. */
export const EMPTY_RECORD: PicksRecord = {
  wins: 0,
  losses: 0,
  pushes: 0,
  voids: 0,
  win_pct: null,
  units: 0,
  roi_pct: null,
  avg_clv: null,
};

/** The list footer's legend; what a win and a loss are worth comes from the price. */
export function picksLegend(price: number | null): string {
  const risk = Math.abs(price ?? -110);
  const odds = signed(-risk, 0);
  return [
    "CLV = points gained vs the current line (closing line after kickoff)",
    `Units at ${odds}: win ${formatUnits(1)}, loss ${formatUnits(-risk / 100)}`,
    `Cover tick = break-even ${formatWinRate(breakEven(price))}`,
  ].join(" · ");
}

export type Figure = { text: string; tone: Tone };

function figure(value: number | null, text: (v: number) => string): Figure {
  return value === null ? { text: "—", tone: "muted" } : { text: text(value), tone: toneOf(value) };
}

export type SeasonStrip = {
  label: string;
  record: string;
  winPct: string;
  winProb: number | null;
  breakEven: string;
  breakEvenProb: number;
  units: Figure;
  roi: Figure;
  avgClv: Figure;
  picks: number;
};

/** The season to date, as the response has it (`win_pct` and `roi_pct` are 0–100). */
export function seasonStrip(record: PicksRecord, season: number | null, price: number | null): SeasonStrip {
  const even = breakEven(price);
  return {
    label: season === null ? "Season to date" : `${season} · season to date`,
    record: formatRecord(record.wins, record.losses, record.pushes),
    winPct: record.win_pct === null ? "—" : formatWinRate(record.win_pct / 100),
    winProb: record.win_pct === null ? null : record.win_pct / 100,
    breakEven: formatWinRate(even),
    breakEvenProb: even,
    units: figure(record.units, formatUnits),
    roi: figure(record.roi_pct, (v) => `${signed(v, 1)}%`),
    avgClv: figure(record.avg_clv, formatClv),
    picks: record.wins + record.losses + record.pushes,
  };
}

export type WeekStrip = {
  record: string;
  live: number;
  /** `IOWA covering, OSU not yet`; empty with nothing live. */
  liveNote: string;
  toPlay: number;
  units: string;
  avgClv: string;
  /** One per pick, graded first, then live (covering first), then to play; voids left out. */
  segments: StripSegment[];
};

/** `9 picks · 1 final · 2 live · 6 to play · avg CLV +0.3`. */
export function weekFooter(strip: WeekStrip, rows: PickRow[]): string {
  const final = rows.filter((r) => r.status.kind === "final").length;
  return [
    `${rows.length} ${rows.length === 1 ? "pick" : "picks"}`,
    `${final} final`,
    `${strip.live} live`,
    `${strip.toPlay} to play`,
    `avg CLV ${strip.avgClv}`,
  ].join(" · ");
}

const GRADED = { won: "Won", lost: "Lost", push: "Push" } as const;

/** This week's record from the response, and the strip's segments from the week's picks. */
export function weekStrip(record: PicksWeekRecord, picks: PicksPick[]): WeekStrip {
  const graded: StripSegment[] = [];
  const covering: StripSegment[] = [];
  const behind: StripSegment[] = [];
  const toPlay: StripSegment[] = [];
  const notes = { covering: [] as string[], onTheNumber: [] as string[], behind: [] as string[] };

  for (const pick of picks) {
    if (pick.result === "void") continue;
    const { homeAbbr, awayAbbr } = teams(pick);
    const bet = formatBet(pick.line, pick.side, homeAbbr, awayAbbr);
    const team = pick.side === "home" ? homeAbbr : awayAbbr;
    const { status } = pick.game;
    if (status === "in_progress") {
      const standing = coverStanding(pick.game.away_points ?? 0, pick.game.home_points ?? 0, pick.side, pick.line);
      if (standing.state === "covering") {
        covering.push({ state: "covering", label: `Live · covering · ${bet}` });
        notes.covering.push(team);
      } else if (standing.state === "push") {
        behind.push({ state: "push_live", label: `Live · on the number · ${bet}` });
        notes.onTheNumber.push(team);
      } else {
        behind.push({ state: "not_yet", label: `Live · not covering yet · ${bet}` });
        notes.behind.push(team);
      }
    } else if (pick.result === "won" || pick.result === "lost" || pick.result === "push") {
      graded.push({ state: pick.result, label: `${GRADED[pick.result]} · ${bet}` });
    } else {
      toPlay.push({ state: "to_play", label: `To play · ${bet}` });
    }
  }

  return {
    record: formatRecord(record.wins, record.losses, record.pushes),
    live: record.live,
    liveNote: [
      ...notes.covering.map((t) => `${t} covering`),
      ...notes.onTheNumber.map((t) => `${t} on the number`),
      ...notes.behind.map((t) => `${t} not yet`),
    ].join(", "),
    toPlay: record.to_play,
    units: formatUnits(record.units),
    avgClv: record.avg_clv === null ? "—" : signed(record.avg_clv, 1),
    segments: [...graded, ...covering, ...behind, ...toPlay],
  };
}

// ---------------------------------------------------------------------------------------------
// Past weeks

export type PastRow = {
  id: number;
  href: string;
  tier: Tier | null;
  team: PickRow["team"];
  bet: string;
  matchup: string;
  pickedLine: string;
  pickedWhen: string;
  /** The close, from the side picked; `—` when the game has none. */
  close: string;
  clv: Figure | null;
  /** What the filters read, as on a week's row. */
  fav: PickRow["fav"];
  venue: PickRow["venue"];
  conference: PickRow["conference"];
  score: string;
  result: ResultState | "void";
  units: string | null;
  unitsTone: Tone;
};

export type PastGroup = {
  key: string;
  /** `Week 5`, `Week 0`, `Postseason`. */
  label: string;
  /** `Sat Oct 3`: the week's first game day; empty with no picks. */
  date: string;
  record: string;
  units: Figure;
  avgClv: string;
  count: number;
  rows: PastRow[];
};

function dayText(date: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(",", "");
}

function pastRow(pick: PicksPick): PastRow {
  const row = rowOf(pick, Number.POSITIVE_INFINITY);
  const close = pick.closing_spread_home;
  return {
    id: row.id,
    href: row.href,
    tier: row.tier,
    team: row.team,
    fav: row.fav,
    venue: row.venue,
    conference: row.conference,
    bet: row.bet,
    matchup: row.matchup,
    pickedLine: row.pickedLine,
    pickedWhen: row.pickedWhen,
    close: close === null ? "—" : formatLineNumber(close, pick.side),
    clv: pick.clv === null ? null : { text: signed(pick.clv, 1), tone: toneOf(pick.clv) },
    score: pick.game.home_points === null || pick.game.away_points === null ? "" : scoreText(pick),
    result: gradeOf(pick),
    units: pick.units === null ? null : formatUnits(pick.units),
    unitsTone: resultTone(pick.units),
  };
}

/** The earlier weeks as the response sends them (newest first), each with its header and rows. */
export function pastGroups(weeks: PicksWeek[]): PastGroup[] {
  return weeks.map((week) => {
    const dates = week.picks.map((p) => p.game.game_date).sort();
    return {
      key: `${week.season_type}-${week.week}`,
      label: week.season_type === "postseason" ? "Postseason" : `Week ${week.week}`,
      date: dates.length === 0 ? "" : dayText(dates[0]),
      record: formatRecord(week.record.wins, week.record.losses, week.record.pushes),
      units: { text: formatUnits(week.record.units), tone: toneOf(week.record.units) },
      avgClv: week.record.avg_clv === null ? "—" : signed(week.record.avg_clv, 1),
      count: week.picks.length,
      rows: week.picks.map(pastRow),
    };
  });
}

/** Each week with the rows the filters leave; `count` stays the whole week's. */
export function filterGroups(groups: PastGroup[], filters: Filters, named: string[] = []): PastGroup[] {
  return groups.map((group) => ({ ...group, rows: filterRows(group.rows, filters, named) }));
}
