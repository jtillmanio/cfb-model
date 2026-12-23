import type { Tier } from "@/components/tier-badge";

import type { components } from "./api-types";
import {
  formatClv,
  formatCount,
  formatMargin,
  formatPoints,
  formatPrice,
  formatRecord,
  formatThreshold,
  formatUnits,
  formatWinRate,
  signed,
} from "./format";
import { toneOf } from "./picks";
import type { SlateWeek, Tone } from "./slate";

// Performance (S-08, TASK-089): what the page derives from `GET /api/py/performance` (TASK-088,
// D-193) before drawing the tiles, the charts and the tables. Pure and clock-free. Every number is
// the response's, through format.ts; the only arithmetic is what the board draws and the API
// doesn't send: the backtest pace line (D-071), grouping conferences, the per-row gap to
// break-even. The backtest is never added into a live figure (D-071): nothing here reads one
// to work out the other.

export type Performance = components["schemas"]["PerformanceOut"];
type Row = components["schemas"]["PerfRowOut"];
type Backtest = components["schemas"]["BacktestOut"];
type Run = components["schemas"]["BacktestRunOut"];
type PerfWeek = components["schemas"]["PerfWeekOut"];

export type Scope = Performance["scope"];
/** A phone's two screens (D-087): the summary, and the edge buckets, calibration and breakdowns. */
export type PerformanceView = "summary" | "detail";
export type Figure = { text: string; tone: Tone };

type Params = Record<string, string | string[] | undefined>;

/** `?scope=all` is All-time; anything else, a repeated parameter included, is the season. */
export function parseScope(params: Params): Scope {
  return params.scope === "all" ? "all" : "season";
}

/** `?view=detail` is the phone's detail screen; anything else is the summary. */
export function parseView(params: Params): PerformanceView {
  return params.view === "detail" ? "detail" : "summary";
}

/** `/performance`, `/performance?scope=all`, `/performance?season=2026&week=5[&type=postseason][&scope=all][&view=detail]`. */
export function performanceHref(opts: { week: SlateWeek | null; scope: Scope; view: PerformanceView }): string {
  const query = new URLSearchParams();
  if (opts.week !== null) {
    query.set("season", String(opts.week.season));
    query.set("week", String(opts.week.week));
    if (opts.week.season_type === "postseason") query.set("type", "postseason");
  }
  if (opts.scope === "all") query.set("scope", "all");
  if (opts.view === "detail") query.set("view", "detail");
  const text = query.toString();
  return text === "" ? "/performance" : `/performance?${text}`;
}

// ---------------------------------------------------------------------------------------------
// Shared pieces

/** `2016–2023` for a run's seasons; one season is just the year. */
function seasonSpan(seasons: number[]): string {
  if (seasons.length === 0) return "";
  const first = Math.min(...seasons);
  const last = Math.max(...seasons);
  return first === last ? String(first) : `${first}–${last}`;
}

/** Units risked on a pick at the response's break-even: 52.4% is −110, so 1.1u (D-132). */
function riskPerPick(breakEvenPct: number): number {
  return breakEvenPct / (100 - breakEvenPct);
}

function plusMinus(value: number | null, text: (v: number) => string): Figure {
  return value === null ? { text: "—", tone: "muted" } : { text: text(value), tone: toneOf(value) };
}

function weekName(seasonType: "regular" | "postseason", week: number): string {
  return seasonType === "postseason" ? "Postseason" : `Week ${week}`;
}

/** The weeks that are fully graded: the chart and "through Week N" stop at the last of them. */
function fullWeeks(data: Performance): PerfWeek[] {
  return data.weeks.filter((w) => w.pending === 0);
}

// ---------------------------------------------------------------------------------------------
// KPI tiles

export type KpiView = {
  winPct: {
    label: string;
    /** `57.1%`, or `—` with no graded pick. */
    text: string;
    /** `32-24-1`. */
    record: string;
    /** 0–1 positions for the track: the win rate, the 95% range and break-even. */
    prob: number | null;
    lowProb: number | null;
    highProb: number | null;
    breakEven: string;
    breakEvenProb: number;
    /** `95% range 44.1–69.2%`; null with no range. */
    range: string | null;
  };
  units: { label: string; figure: Figure; note: string };
  roi: { label: string; figure: Figure; note: string };
  clv: { label: string; figure: Figure; note: string };
  picks: { label: string; text: string; note: string };
  /** The sentence under the tiles on where the range sits against break-even; null without a range. */
  note: string | null;
};

function scopeLabel(data: Performance): string {
  return data.scope === "all" ? "all-time" : String(data.season ?? "season");
}

/** `with 56 graded picks … includes break-even`: computed from the response's range, not written by hand. */
function rangeNote(wins: number, losses: number, winPct: number, low: number, high: number, breakEven: number): string {
  const where =
    low > breakEven ? "sits above break-even" : high < breakEven ? "sits below break-even" : "includes break-even";
  return `With ${formatCount(wins + losses)} graded picks the 95% range on ${formatWinRate(winPct / 100)} runs from ${formatWinRate(low / 100)} to ${formatWinRate(high / 100)}, and it ${where}.`;
}

export function kpiView(data: Performance): KpiView {
  const record = data.record;
  const scope = scopeLabel(data);
  const even = data.break_even_pct;
  const risk = riskPerPick(even);
  const price = -Math.round(risk * 100);
  const graded = record === null ? 0 : record.wins + record.losses;
  const hasRange = record !== null && record.win_pct_low !== null && record.win_pct_high !== null;
  const tierCounts = data.tiers
    .filter((t): t is Row & { key: Tier } => t.key === "A" || t.key === "B" || t.key === "C")
    .map((t) => `${t.key} ${formatCount(t.picks)}`);
  const split =
    record === null
      ? "No live picks yet"
      : [
          `${formatCount(graded)} graded`,
          ...(record.pushes > 0 ? [`${formatCount(record.pushes)} ${record.pushes === 1 ? "push" : "pushes"}`] : []),
          ...(record.pending > 0 ? [`${formatCount(record.pending)} pending`] : []),
          ...tierCounts,
        ].join(" · ");

  return {
    winPct: {
      label: `ATS win % · ${scope}`,
      text: record === null || record.win_pct === null ? "—" : formatWinRate(record.win_pct / 100),
      record: record === null ? formatRecord(0, 0) : formatRecord(record.wins, record.losses, record.pushes),
      prob: record === null || record.win_pct === null ? null : record.win_pct / 100,
      lowProb: hasRange ? record.win_pct_low! / 100 : null,
      highProb: hasRange ? record.win_pct_high! / 100 : null,
      breakEven: formatWinRate(even / 100),
      breakEvenProb: even / 100,
      range: hasRange
        ? `95% range ${formatWinRate(record.win_pct_low! / 100).replace("%", "")}–${formatWinRate(record.win_pct_high! / 100)}`
        : null,
    },
    units: {
      label: `Units · ${scope}`,
      figure: record === null ? { text: "—", tone: "muted" } : plusMinus(record.units, formatUnits),
      note: `at ${formatPrice(price)} · win ${formatUnits(1)}, loss ${formatUnits(-risk)}`,
    },
    roi: {
      label: `ROI · ${scope}`,
      figure: plusMinus(record?.roi_pct ?? null, (v) => `${signed(v, 1)}%`),
      note: `on ${formatPoints(graded * risk)}u risked`,
    },
    clv: {
      label: `Avg CLV · ${scope}`,
      figure: plusMinus(record?.avg_clv ?? null, formatClv),
      note: "vs the closing line",
    },
    picks: {
      label: `Picks · ${scope}`,
      text: formatCount(record?.picks ?? 0),
      note: split,
    },
    note:
      record !== null && record.win_pct !== null && hasRange
        ? rangeNote(record.wins, record.losses, record.win_pct, record.win_pct_low!, record.win_pct_high!, even)
        : null,
  };
}

/** The line beside the Season / All-time switch: `Through Week 5 · Week 6 in progress`. */
export function statusLine(data: Performance): string {
  if (data.record === null || data.through === null) return "No live picks yet";
  const full = fullWeeks(data);
  const last = full.at(-1);
  const newest = data.weeks.at(-1);
  const inProgress = newest !== undefined && newest.pending > 0 ? weekName(newest.season_type, newest.week) : null;
  const through = last === undefined ? null : `Through ${weekName(last.season_type, last.week)}`;
  const text = [through, inProgress === null ? null : `${inProgress} in progress`].filter((s) => s !== null).join(" · ");
  const base = text === "" ? `Through ${weekName(data.through.season_type, data.through.week)}` : text;
  if (data.scope !== "all") return base;
  return `All seasons · ${base.charAt(0).toLowerCase()}${base.slice(1)}`;
}

// ---------------------------------------------------------------------------------------------
// The backtest frame

export type BacktestRunView = {
  title: string;
  winPct: string;
  picks: string;
  /** `+1.7 pts`: the win rate over break-even. */
  vsBreakEven: string;
  /** `1,184 picks · ROI +3.3% · 95% range 51.3–56.9%`. Not `detail`: web/lib/api-types.test.ts reads a lone `detail` as a copy of an error body. */
  figures: string;
  /** `Validation 2016–2023 · 54.1% · 1,184 picks` (AC-2). */
  summary: string;
};

export type BacktestView = {
  version: string | null;
  breakEven: string;
  validation: BacktestRunView;
  holdout: BacktestRunView | null;
  mae: { title: string; value: string; closing: string; note: string };
};

function runView(name: string, run: Run, breakEven: number): BacktestRunView {
  const title = `${name} ${seasonSpan(run.seasons)}`.trim();
  const winPct = run.win_pct === null ? "—" : formatWinRate(run.win_pct / 100);
  const picks = `${formatCount(run.picks)} picks`;
  const parts = [picks];
  if (run.roi_pct !== null) parts.push(`ROI ${signed(run.roi_pct, 1)}%`);
  if (run.win_pct_low !== null && run.win_pct_high !== null) {
    parts.push(`95% range ${formatWinRate(run.win_pct_low / 100).replace("%", "")}–${formatWinRate(run.win_pct_high / 100)}`);
  }
  return {
    title,
    winPct,
    picks,
    vsBreakEven: run.win_pct === null ? "—" : `${signed(run.win_pct - breakEven, 1)} pts`,
    figures: parts.join(" · "),
    summary: `${title} · ${winPct} · ${picks}`,
  };
}

/** The dashed BACKTEST frame (D-071); null when the version has no published backtest. */
export function backtestView(data: Performance): BacktestView | null {
  const backtest = data.backtest;
  if (backtest === null) return null;
  const { validation, holdout } = backtest;
  const accuracy = validation.accuracy;
  return {
    version: data.shell.model?.version ?? null,
    breakEven: formatWinRate(data.break_even_pct / 100),
    validation: runView("Validation", validation, data.break_even_pct),
    holdout: holdout === null ? null : runView("Holdout", holdout, data.break_even_pct),
    mae: {
      title: `Margin error (MAE) · ${seasonSpan(validation.seasons)}`,
      value: `${formatMargin(accuracy.mae)} pts`,
      closing: `closing line ${formatMargin(accuracy.closing_mae)}`,
      note:
        accuracy.closing_mae < accuracy.mae
          ? "The market is still the more accurate predictor."
          : "The model's line is at least as accurate as the market's.",
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Cumulative units

export type UnitsPoint = {
  label: string;
  live: number;
  /** The backtest pace at this week; null with no backtest. */
  pace: number | null;
  /** The phone's "Through Week N" card, drawn when a week is tapped. */
  card: { title: string; detail: string; live: string; pace: string | null };
};

export type UnitsView = {
  points: UnitsPoint[];
  /** `Week 6 (+1.0u so far) joins when it finishes.`; null when every week is graded. */
  inProgress: string | null;
  paceNote: string | null;
  /** The labels at the lines' ends: `+4.6u`, `+2.0u`, `validation ROI +3.3%`. */
  end: { live: string; pace: string | null; paceNote: string | null } | null;
  domain: [number, number];
  ticks: number[];
};

/** Whole-unit ticks (every 1, 2, 5 …) from below the lowest value to above the highest, zero among them. */
function unitTicks(values: number[]): { domain: [number, number]; ticks: number[] } {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = Math.max(hi - lo, 1);
  const step = [1, 2, 5, 10, 20, 50].find((s) => span / s <= 6) ?? 100;
  const from = Math.floor(lo / step) * step - (lo === 0 ? step : 0);
  const to = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = from; t <= to + 1e-9; t += step) ticks.push(t);
  return { domain: [from, to], ticks };
}

function weekLabel(w: PerfWeek, several: boolean): string {
  const name = w.season_type === "postseason" ? "Post" : `Wk ${w.week}`;
  return several ? `’${String(w.season).slice(-2)} ${name}` : name;
}

export function unitsView(data: Performance): UnitsView {
  const full = fullWeeks(data);
  const several = data.seasons.length > 1;
  const roi = data.backtest?.validation.roi_pct ?? null;
  const risk = riskPerPick(data.break_even_pct);
  const pace = (graded: number): number | null => (roi === null ? null : (graded * risk * roi) / 100);

  const start: UnitsPoint = {
    label: "Start",
    live: 0,
    pace: roi === null ? null : 0,
    card: { title: "Start", detail: "Before the first graded week", live: formatUnits(0), pace: roi === null ? null : `pace ${formatUnits(0)}` },
  };
  const points = full.map<UnitsPoint>((w) => {
    const p = pace(w.cumulative_graded);
    return {
      label: weekLabel(w, several),
      live: w.cumulative_units,
      pace: p,
      card: {
        title: `Through ${weekName(w.season_type, w.week)}`,
        detail: `${weekName(w.season_type, w.week)}: ${formatRecord(w.wins, w.losses, w.pushes)} · ${formatUnits(w.units)}`,
        live: formatUnits(w.cumulative_units),
        pace: p === null ? null : `pace ${formatUnits(p)}`,
      },
    };
  });
  const all = [start, ...points];
  const open = data.weeks.find((w) => w.pending > 0);
  const last = all.at(-1)!;
  const values = all.flatMap((p) => (p.pace === null ? [p.live] : [p.live, p.pace]));
  const { domain, ticks } = unitTicks(values);

  return {
    points: all,
    inProgress:
      open === undefined ? null : `${weekName(open.season_type, open.week)} (${formatUnits(open.units)} so far) joins when it finishes.`,
    paceNote:
      roi === null
        ? null
        : `Backtest pace = this season's graded picks × ${formatPoints(risk)}u risked × the validation ROI (${signed(roi, 1)}%): what the backtest would have earned on the same volume. A reference, not a result.`,
    end:
      all.length === 1
        ? null
        : {
            live: formatUnits(last.live),
            pace: last.pace === null ? null : formatUnits(last.pace),
            paceNote: roi === null ? null : `validation ROI ${signed(roi, 1)}%`,
          },
    domain,
    ticks,
  };
}

// ---------------------------------------------------------------------------------------------
// Win % by edge bucket (the backtest's pick buckets, D-077)

export type BucketBar = { label: string; picks: string; winPct: number; text: string };

export type EdgeBucketsView = {
  bars: BucketBar[];
  caption: string;
  domain: [number, number];
  ticks: number[];
  breakEven: number;
  breakEvenText: string;
};

export function edgeBucketsView(data: Performance): EdgeBucketsView | null {
  const backtest = data.backtest;
  if (backtest === null || backtest.pick_buckets.length === 0) return null;
  const bars = backtest.pick_buckets.map<BucketBar>((b) => ({
    label: b.label,
    picks: `${formatCount(b.picks)} picks`,
    winPct: b.win_pct ?? 0,
    text: b.win_pct === null ? "—" : formatWinRate(b.win_pct / 100),
  }));
  // D-071: the axis starts at 50%, a coin flip, and says so; it climbs in 2-pt steps to hold the tallest bar.
  const top = Math.max(data.break_even_pct, ...bars.map((b) => b.winPct));
  const hi = Math.ceil((top + 0.5) / 2) * 2;
  const ticks: number[] = [];
  for (let t = 50; t <= hi; t += 2) ticks.push(t);
  return {
    bars,
    caption: `validation ${seasonSpan(backtest.validation.seasons)} · ${formatCount(backtest.validation.picks)} picks`,
    domain: [50, hi],
    ticks,
    breakEven: data.break_even_pct,
    breakEvenText: formatWinRate(data.break_even_pct / 100),
  };
}

// ---------------------------------------------------------------------------------------------
// Calibration (the backtest's bins)

export type CalibrationRow = { bin: string; actual: string; gap: string; tone: Tone; count: string };
export type CalibrationPoint = { x: number; y: number; bin: string };
/** A vertical gap line from the hit rate up to the predicted value, for an overconfident bin. */
export type CalibrationGap = { x: number; from: number; to: number; text: string };

export type CalibrationView = {
  rows: CalibrationRow[];
  points: CalibrationPoint[];
  gaps: CalibrationGap[];
  domain: [number, number];
  ticks: number[];
  breakEven: number;
  note: string | null;
};

type Bin = Backtest["calibration"][number];

function binLabel(bin: Bin): string {
  return `${formatPoints(bin.low_pct)}%${bin.high_pct === null ? "+" : ""}`;
}

export function calibrationView(data: Performance): CalibrationView | null {
  const backtest = data.backtest;
  if (backtest === null || backtest.calibration.length === 0) return null;
  const bins = backtest.calibration;
  const rows = bins.map<CalibrationRow>((b) => ({
    bin: binLabel(b),
    actual: b.hit_rate_pct === null ? "—" : formatWinRate(b.hit_rate_pct / 100),
    gap: b.gap === null ? "—" : signed(b.gap, 1),
    tone: b.gap === null ? "muted" : toneOf(b.gap),
    count: formatCount(b.count),
  }));
  const plotted = bins.filter((b) => b.predicted_pct !== null && b.hit_rate_pct !== null);
  const points = plotted.map<CalibrationPoint>((b) => ({ x: b.predicted_pct!, y: b.hit_rate_pct!, bin: binLabel(b) }));
  const gaps = plotted
    .filter((b) => b.gap !== null && toneOf(b.gap) === "neg")
    .map<CalibrationGap>((b) => ({ x: b.predicted_pct!, from: b.hit_rate_pct!, to: b.predicted_pct!, text: signed(b.gap!, 1) }));
  const top = Math.max(65, ...points.flatMap((p) => [p.x, p.y]));
  const hi = Math.ceil((top + 1) / 5) * 5 + 2;
  const ticks: number[] = [];
  for (let t = 50; t <= hi; t += 5) ticks.push(t);

  const worst = plotted.reduce<Bin | null>((w, b) => (b.gap !== null && (w === null || b.gap < w.gap!) ? b : w), null);
  const note =
    worst === null || worst.gap === null || worst.gap >= 0
      ? null
      : `Overconfident ${worst === bins.at(-1) ? "at the top" : `in the ${binLabel(worst)} bin`}: ${binLabel(worst)} predictions hit ${formatWinRate(worst.hit_rate_pct! / 100)}, ${formatMargin(-worst.gap)} pts short.`;

  return { rows, points, gaps, domain: [50, hi], ticks, breakEven: data.break_even_pct, note };
}

// ---------------------------------------------------------------------------------------------
// Breakdown tables

export type BreakdownRow = {
  key: string;
  label: string;
  /** The tier badge's letter for a tier row; null for the rest (and for an untiered pick). */
  tier: Tier | null;
  picks: number;
  wins: number;
  losses: number;
  pushes: number;
  record: string;
  winPct: string;
  /** Win % minus break-even in points, and the bar's length as a 0–1 share of ±20 pts. */
  vsBreakEven: { text: string; tone: Tone; share: number };
  /** The units as a number for sums, and as the cell prints them. */
  unitsValue: number;
  units: Figure;
  /** `edge ≥ 5.0`, under a tier's letter; null without pick rules and off the tier table. */
  threshold: string | null;
  /** The tier's backtest record and pick count (`56.3% · 241`); null when the column isn't drawn. */
  backtest: string | null;
};

export type BreakdownTable = {
  title: string;
  /** What the first column is called. */
  head: string;
  rows: BreakdownRow[];
  note: string | null;
  /** Whether the BACKTEST column is drawn: the tier table's, when the summary has tier records. */
  backtest: boolean;
};

export type Breakdowns = {
  caption: string;
  tiers: BreakdownTable;
  weeks: BreakdownTable;
  conferences: BreakdownTable;
  sides: BreakdownTable;
};

/** The bar spans ±20 pts of win % around break-even (the board: "±20 pts"). */
const BAR_SPAN = 20;
/** A split under this many picks is noise on its own (the board's "most splits are under 30 picks"). */
const SMALL_SPLIT = 30;

type Tally = Pick<Row, "picks" | "wins" | "losses" | "pushes" | "units">;

function breakdownRow(key: string, label: string, tier: Tier | null, t: Tally, winPct: number | null, breakEven: number): BreakdownRow {
  const diff = winPct === null ? null : winPct - breakEven;
  return {
    key,
    label,
    tier,
    picks: t.picks,
    wins: t.wins,
    losses: t.losses,
    pushes: t.pushes,
    record: formatRecord(t.wins, t.losses, t.pushes),
    winPct: winPct === null ? "—" : formatWinRate(winPct / 100),
    vsBreakEven:
      diff === null
        ? { text: "—", tone: "muted", share: 0 }
        : { text: signed(diff, 1), tone: toneOf(diff), share: Math.min(1, Math.abs(diff) / BAR_SPAN) },
    unitsValue: t.units,
    units: { text: formatUnits(t.units), tone: toneOf(t.units) },
    threshold: null,
    backtest: null,
  };
}

function fromRow(key: string, label: string, tier: Tier | null, r: Row, breakEven: number): BreakdownRow {
  return breakdownRow(key, label, tier, r, r.win_pct, breakEven);
}

const SIDE_LABEL: Record<string, string> = { favorite: "Favorite", underdog: "Underdog", pickem: "Pick’em" };

/** The board's conference rows, in its order; every other conference, and none, is `G5 & Ind`. */
const POWER = ["SEC", "Big Ten", "Big 12", "ACC"] as const;
const OTHER = "G5 & Ind";

function conferenceRows(rows: Row[], breakEven: number): { rows: BreakdownRow[]; others: string[] } {
  const groups = new Map<string, Row[]>();
  const others: string[] = [];
  for (const r of rows) {
    const group = (POWER as readonly (string | null)[]).includes(r.key) ? r.key! : OTHER;
    if (group === OTHER && r.key !== null) others.push(r.key);
    groups.set(group, [...(groups.get(group) ?? []), r]);
  }
  const out: BreakdownRow[] = [];
  for (const name of [...POWER, OTHER]) {
    const members = groups.get(name);
    if (members === undefined) continue;
    const sum = (f: (r: Row) => number) => members.reduce((n, r) => n + f(r), 0);
    const wins = sum((r) => r.wins);
    const losses = sum((r) => r.losses);
    const tally: Tally = {
      picks: sum((r) => r.picks),
      wins,
      losses,
      pushes: sum((r) => r.pushes),
      // Tenths: the response's units are sums of ±1.0 and −1.1, so rounding keeps float noise off the cell.
      units: Math.round(sum((r) => r.units) * 1000) / 1000,
    };
    out.push(breakdownRow(name, name, null, tally, wins + losses === 0 ? null : (100 * wins) / (wins + losses), breakEven));
  }
  return { rows: out, others };
}

type BacktestTier = NonNullable<Backtest["pick_tiers"]>[number];

/** A tier's backtest figure; `—` for a tier the summary doesn't list, or one with no graded pick. */
function tierRecord(record: BacktestTier | undefined): string {
  if (record === undefined || record.win_pct === null) return "—";
  return `${formatWinRate(record.win_pct / 100)} · ${formatCount(record.picks)}`;
}

export function breakdownTables(data: Performance): Breakdowns {
  const even = data.break_even_pct;
  const several = data.seasons.length > 1;

  // D-055: the thresholds are the response's rules; the records are the backtest's, never added
  // to the live row beside them (D-071).
  const records = data.backtest?.pick_tiers ?? null;
  const tiers = data.tiers.map((r): BreakdownRow => {
    const tier = r.key === "A" || r.key === "B" || r.key === "C" ? r.key : null;
    return {
      ...fromRow(r.key ?? "none", tier ?? "No tier", tier, r, even),
      threshold: tier === null || data.rules === null ? null : `edge ≥ ${formatThreshold(data.rules.tiers[tier])}`,
      backtest: records === null ? null : tierRecord(records.find((t) => t.tier === tier)),
    };
  });
  const weeks = data.weeks.map((w) => {
    const name = weekName(w.season_type, w.week);
    const label = several ? `${w.season} ${name}` : name;
    return breakdownRow(`${w.season}-${w.season_type}-${w.week}`, label, null, w, w.win_pct, even);
  });
  const conf = conferenceRows(data.conferences, even);
  const sides = data.sides.map((r) =>
    fromRow(r.key ?? "none", r.key === null ? "No line" : (SIDE_LABEL[r.key] ?? r.key), null, r, even),
  );

  const all = [...tiers, ...weeks, ...conf.rows, ...sides];
  const small = all.filter((r) => r.picks < SMALL_SPLIT).length;
  const maxConf = Math.max(0, ...conf.rows.map((r) => r.picks));
  const under = Math.floor(maxConf / 5) * 5 + 5;
  const confNote = [
    conf.others.length > 0 ? `${OTHER} groups ${conf.others.join(", ")}.` : null,
    conf.rows.length > 0 ? `Every row is under ${formatCount(under)} picks.` : null,
  ]
    .filter((s) => s !== null)
    .join(" ");

  return {
    caption: `Bar = win % vs break-even ${formatWinRate(even / 100)}, ±${formatCount(BAR_SPAN)} pts. ${formatCount(small)} of ${formatCount(all.length)} splits have under ${formatCount(SMALL_SPLIT)} picks: read them as noise until the season fills in.`,
    tiers: { title: "By tier", head: "Tier", rows: tiers, note: null, backtest: records !== null },
    weeks: { title: "By week of season", head: "Week", rows: weeks, note: null, backtest: false },
    conferences: {
      title: "By conference",
      head: "Conference",
      rows: conf.rows,
      note: confNote === "" ? null : confNote,
      backtest: false,
    },
    sides: { title: "Favorite vs underdog", head: "Side", rows: sides, note: null, backtest: false },
  };
}

