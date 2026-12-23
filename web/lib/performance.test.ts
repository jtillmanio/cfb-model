import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  backtestView,
  breakdownTables,
  calibrationView,
  edgeBucketsView,
  kpiView,
  parseScope,
  parseView,
  type Performance,
  performanceHref,
  statusLine,
  unitsView,
} from "./performance";
import { NO_LIVE, PERFORMANCE } from "./performance-fixture";

// Performance (TASK-089): every figure is the response's, formatted by format.ts. The fixture is
// the seeded Sat 2026-10-10 2:15 PM ET response: 32-24-1 through week 6, week 6 mostly to play.

const record = PERFORMANCE.record!;

describe("kpiView (AC-1)", () => {
  const kpi = kpiView(PERFORMANCE);

  it("prints the record, win % and the break-even tick from the response", () => {
    expect(kpi.winPct.label).toBe("ATS win % · 2026");
    expect(kpi.winPct.text).toBe("57.1%");
    expect(kpi.winPct.record).toBe("32-24-1");
    expect(kpi.winPct.breakEven).toBe("52.4%");
    expect(kpi.winPct.breakEvenProb).toBeCloseTo(0.5238, 4);
  });

  it("writes the 95% range from the response's Wilson bounds", () => {
    expect(kpi.winPct.range).toBe("95% range 44.1–69.2%");
    expect(kpi.winPct.lowProb).toBeCloseTo(0.441, 3);
    expect(kpi.winPct.highProb).toBeCloseTo(0.692, 3);
  });

  it("prints units, ROI, CLV and the pick count", () => {
    expect(kpi.units.figure).toEqual({ text: "+5.6u", tone: "pos" });
    expect(kpi.units.note).toBe("at −110 · win +1.0u, loss −1.1u");
    expect(kpi.roi.figure).toEqual({ text: "+9.1%", tone: "pos" });
    expect(kpi.roi.note).toBe("on 61.6u risked");
    expect(kpi.clv.label).toBe("Avg CLV · 2026");
    expect(kpi.clv.figure).toEqual({ text: "+0.8 pts", tone: "pos" });
    expect(kpi.clv.note).toBe("vs the closing line");
    expect(kpi.picks.text).toBe("65");
  });

  it("prints counts of a thousand or more with a separator", () => {
    const big: Performance = { ...PERFORMANCE, record: { ...record, picks: 1234, wins: 700, losses: 534, pending: 1000 } };
    const k = kpiView(big);
    expect(k.picks.text).toBe("1,234");
    expect(k.picks.note).toContain("1,234 graded · 1 push · 1,000 pending");
    expect(k.note).toContain("With 1,234 graded picks");
  });

  it("splits the picks into graded, pushes, to play and the tiers", () => {
    expect(kpi.picks.note).toBe("56 graded · 1 push · 8 pending · A 12 · B 25 · C 28");
  });

  it("says in words where the range sits against break-even", () => {
    expect(kpi.note).toBe(
      "With 56 graded picks the 95% range on 57.1% runs from 44.1% to 69.2%, and it includes break-even.",
    );
    const above: Performance = {
      ...PERFORMANCE,
      record: { ...record, win_pct_low: 53.1, win_pct_high: 60 },
    };
    expect(kpiView(above).note).toContain("sits above break-even");
    const below: Performance = { ...PERFORMANCE, record: { ...record, win_pct_low: 40, win_pct_high: 50 } };
    expect(kpiView(below).note).toContain("sits below break-even");
  });

  it("labels All-time tiles with the scope, not the season", () => {
    const all = kpiView({ ...PERFORMANCE, scope: "all" });
    expect(all.winPct.label).toBe("ATS win % · all-time");
    expect(all.units.label).toBe("Units · all-time");
  });

  it("has dashes and no note when there are no live picks", () => {
    const none = kpiView(NO_LIVE);
    expect(none.winPct.text).toBe("—");
    expect(none.winPct.record).toBe("0-0");
    expect(none.winPct.range).toBeNull();
    expect(none.winPct.prob).toBeNull();
    expect(none.units.figure.text).toBe("—");
    expect(none.picks.text).toBe("0");
    expect(none.note).toBeNull();
  });
});

describe("statusLine", () => {
  it("names the last full week and the one in progress", () => {
    expect(statusLine(PERFORMANCE)).toBe("Through Week 5 · Week 6 in progress");
  });

  it("says Through Week N when the newest week is fully graded", () => {
    const done: Performance = { ...PERFORMANCE, weeks: PERFORMANCE.weeks.slice(0, 5), through: { ...PERFORMANCE.through!, week: 5 } };
    expect(statusLine(done)).toBe("Through Week 5");
  });

  it("is the season's first week in progress with no full week before it", () => {
    const first: Performance = { ...PERFORMANCE, weeks: [PERFORMANCE.weeks[5]], through: { ...PERFORMANCE.through!, week: 6 } };
    expect(statusLine(first)).toBe("Week 6 in progress");
  });

  it("says all seasons for the all-time scope", () => {
    expect(statusLine({ ...PERFORMANCE, scope: "all" })).toBe("All seasons · through Week 5 · Week 6 in progress");
  });

  it("is a note about the first pick with no live picks", () => {
    expect(statusLine(NO_LIVE)).toBe("No live picks yet");
  });
});

// TASK-095: the tier table's thresholds and backtest records, the response's through format.ts.
describe("the tier table's rules and backtest (TASK-095)", () => {
  const tiersOf = (data: Performance) => breakdownTables(data).tiers;
  const shown = (data: Performance) => tiersOf(data).rows.map((r) => [r.threshold, r.backtest]);

  it("gives each tier its threshold and its backtest record and pick count (AC-2)", () => {
    expect(shown(PERFORMANCE)).toEqual([
      ["edge ≥ 5.0", "56.3% · 241"],
      ["edge ≥ 3.5", "54.3% · 431"],
      ["edge ≥ 2.5", "52.9% · 512"],
    ]);
    expect(tiersOf(PERFORMANCE).backtest).toBe(true);
  });

  it("prints whatever thresholds and counts the response sends (AC-4)", () => {
    const other: Performance = {
      ...PERFORMANCE,
      rules: { min_edge_pts: 8, min_prob: 0.55, tiers: { A: 11, B: 9, C: 6 } },
      backtest: {
        ...PERFORMANCE.backtest!,
        pick_tiers: [{ tier: "A", picks: 1234, wins: 700, losses: 530, pushes: 4, win_pct: 56.9, roi_pct: 8.6 }],
      },
    };
    expect(shown(other)).toEqual([
      ["edge ≥ 11.0", "56.9% · 1,234"],
      ["edge ≥ 9.0", "—"],
      ["edge ≥ 6.0", "—"],
    ]);
  });

  it("draws each addition on its own, and no column without the records (AC-3)", () => {
    const noRules: Performance = { ...PERFORMANCE, rules: null };
    expect(shown(noRules).map((r) => r[0])).toEqual([null, null, null]);
    expect(tiersOf(noRules).backtest).toBe(true);

    const noBacktest: Performance = { ...PERFORMANCE, backtest: null };
    const noRecords: Performance = { ...PERFORMANCE, backtest: { ...PERFORMANCE.backtest!, pick_tiers: null } };
    for (const data of [noBacktest, noRecords]) {
      expect(tiersOf(data).backtest).toBe(false);
      expect(shown(data)).toEqual([
        ["edge ≥ 5.0", null],
        ["edge ≥ 3.5", null],
        ["edge ≥ 2.5", null],
      ]);
    }
  });

  it("draws the tier table as before with both missing (AC-3)", () => {
    const noRecords = { ...PERFORMANCE.backtest!, pick_tiers: null };
    for (const backtest of [null, noRecords]) {
      const data: Performance = { ...PERFORMANCE, rules: null, backtest };
      expect(tiersOf(data).backtest).toBe(false);
      expect(shown(data)).toEqual([
        [null, null],
        [null, null],
        [null, null],
      ]);
    }
  });

  it("gives no other table, and no untiered pick, a threshold or a record", () => {
    const tables = breakdownTables({ ...PERFORMANCE, tiers: [{ ...PERFORMANCE.tiers[0], key: null }] });
    for (const table of [tables.weeks, tables.conferences, tables.sides]) {
      expect(table.backtest).toBe(false);
      expect(table.rows.every((r) => r.threshold === null && r.backtest === null)).toBe(true);
    }
    expect(tables.tiers.rows[0]).toMatchObject({ threshold: null, backtest: "—" });
  });

  // The seeded model's tier edges and the live one's: none may be written into the screen. The
  // other files of web/ use 2.5 and 3.5 as SVG sizes, so the scan is of the two that draw tiers.
  it("writes no tier edge into the files that draw the tier table (AC-4)", () => {
    // A decimal edge of either model; a number compared against an edge or a tier, or written into a
    // tier map (bare 9, 6 or 11 are class names and sizes); and a written-out "edge ≥ x".
    const EDGE = /(?<![\w.-])(?:5\.0|3\.5|2\.5|11\.0|9\.0|6\.0)(?![\w.])|(?:edge\w*|\.[ABC])\s*[<>]=?\s*\d|\b[ABC]\s*:\s*\d|edge\s*≥\s*\d/;
    const samples = ["tiers.A >= 5", "const c = 2.5;", "{ A: 11, B: 9, C: 6 }", "edge >= 9", "t.C > 6", "const t = 6.0;", "edge ≥ 11"];
    expect(samples.filter((s) => !EDGE.test(s))).toEqual([]);
    for (const file of ["lib/performance.ts", "app/performance/breakdowns.tsx"]) {
      const code = readFileSync(resolve(process.cwd(), file), "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join("\n")
        .replace(/className=\{?cn\([^)]*\)\}?|className="[^"]*"/g, "");
      expect(EDGE.exec(code)?.[0] ?? null, file).toBeNull();
    }
  });
});

describe("backtestView (AC-2)", () => {
  const view = backtestView(PERFORMANCE)!;

  it("writes the validation and holdout lines as the response has them", () => {
    expect(view.validation.title).toBe("Validation 2016–2023");
    expect(view.validation.winPct).toBe("54.1%");
    expect(view.validation.picks).toBe("1,184 picks");
    expect(view.validation.summary).toBe("Validation 2016–2023 · 54.1% · 1,184 picks");
    expect(view.holdout?.summary).toBe("Holdout 2024–2025 · 53.2% · 263 picks");
  });

  it("adds the break-even gap, ROI and range", () => {
    expect(view.validation.vsBreakEven).toBe("+1.7 pts");
    expect(view.validation.figures).toBe("1,184 picks · ROI +3.3% · 95% range 51.3–56.9%");
  });

  it("prints the margin error beside the closing line's", () => {
    expect(view.mae.value).toBe("12.9 pts");
    expect(view.mae.closing).toBe("closing line 12.6");
    expect(view.mae.note).toBe("The market is still the more accurate predictor.");
  });

  it("drops the holdout when the response has none", () => {
    const noHoldout: Performance = { ...PERFORMANCE, backtest: { ...PERFORMANCE.backtest!, holdout: null } };
    expect(backtestView(noHoldout)!.holdout).toBeNull();
  });

  it("is null without a backtest", () => {
    expect(backtestView({ ...PERFORMANCE, backtest: null })).toBeNull();
  });

  it("does not depend on the live numbers (and they do not depend on it)", () => {
    const other: Performance = {
      ...PERFORMANCE,
      backtest: { ...PERFORMANCE.backtest!, validation: { ...PERFORMANCE.backtest!.validation, win_pct: 49.9, picks: 10 } },
    };
    expect(kpiView(other)).toEqual(kpiView(PERFORMANCE));
    expect(breakdownTables(other)).toEqual(breakdownTables(PERFORMANCE));
    expect(backtestView(other)!.validation.winPct).toBe("49.9%");
  });
});

describe("unitsView (AC-3)", () => {
  const view = unitsView(PERFORMANCE);

  it("starts at zero and follows the response's cumulative units over the full weeks", () => {
    expect(view.points.map((p) => p.label)).toEqual(["Start", "Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5"]);
    expect(view.points.map((p) => p.live)).toEqual([0, 1.8, 0.5, 2.9, 2.2, 4.6]);
  });

  it("leaves the week still being played out until it finishes", () => {
    expect(view.inProgress).toBe("Week 6 (+1.0u so far) joins when it finishes.");
  });

  it("draws the backtest pace as graded picks × 1.1 × validation ROI", () => {
    // Week 5: 55 graded × 1.1 × 3.3% = 1.9965.
    expect(view.points.at(-1)!.pace).toBeCloseTo(55 * 1.1 * 0.033, 6);
    expect(view.points[0].pace).toBe(0);
    expect(view.paceNote).toBe(
      "Backtest pace = this season's graded picks × 1.1u risked × the validation ROI (+3.3%): what the backtest would have earned on the same volume. A reference, not a result.",
    );
  });

  it("has no pace line without a backtest", () => {
    const none = unitsView({ ...PERFORMANCE, backtest: null });
    expect(none.points.every((p) => p.pace === null)).toBe(true);
    expect(none.paceNote).toBeNull();
  });

  it("writes each week's card for a tap on a phone", () => {
    const wk5 = view.points.at(-1)!;
    expect(wk5.card).toEqual({
      title: "Through Week 5",
      detail: "Week 5: 9-6 · +2.4u",
      live: "+4.6u",
      pace: "pace +2.0u",
    });
    expect(view.points[0].card.title).toBe("Start");
  });

  it("ends the lines with a labelled value", () => {
    expect(view.end).toEqual({ live: "+4.6u", pace: "+2.0u", paceNote: "validation ROI +3.3%" });
  });

  it("has an axis that holds every value and zero", () => {
    expect(view.domain[0]).toBeLessThanOrEqual(0);
    expect(view.domain[1]).toBeGreaterThanOrEqual(4.6);
    expect(view.ticks).toContain(0);
    expect(view.ticks.length).toBeLessThanOrEqual(8);
  });

  it("labels weeks with the season once more than one season is counted", () => {
    const two: Performance = {
      ...PERFORMANCE,
      scope: "all",
      seasons: [2025, 2026],
      weeks: [{ ...PERFORMANCE.weeks[0], season: 2025 }, PERFORMANCE.weeks[1]],
    };
    expect(unitsView(two).points.map((p) => p.label)).toEqual(["Start", "’25 Wk 1", "’26 Wk 2"]);
  });

  it("has only the start with no graded weeks", () => {
    expect(unitsView(NO_LIVE).points).toHaveLength(1);
  });
});

describe("edgeBucketsView (AC-3)", () => {
  const view = edgeBucketsView(PERFORMANCE)!;

  it("bars the backtest's buckets with the response's win %", () => {
    expect(view.bars.map((b) => [b.label, b.picks, b.winPct])).toEqual([
      ["2.5–3.5", "512 picks", 52.0],
      ["3.5–5.0", "431 picks", 54.6],
      ["5.0–7.0", "176 picks", 56.9],
      ["7.0+", "65 picks", 55.4],
    ]);
    expect(view.bars.map((b) => b.text)).toEqual(["52.0%", "54.6%", "56.9%", "55.4%"]);
  });

  it("starts the y-axis at 50% and draws break-even at 52.4%", () => {
    expect(view.domain[0]).toBe(50);
    expect(view.domain[1]).toBeGreaterThanOrEqual(56.9);
    expect(view.ticks[0]).toBe(50);
    expect(view.breakEven).toBeCloseTo(52.38, 2);
    expect(view.breakEvenText).toBe("52.4%");
  });

  it("captions the bars with the validation run", () => {
    expect(view.caption).toBe("validation 2016–2023 · 1,184 picks");
  });

  it("is null without a backtest", () => {
    expect(edgeBucketsView({ ...PERFORMANCE, backtest: null })).toBeNull();
  });
});

describe("calibrationView (AC-3)", () => {
  const view = calibrationView(PERFORMANCE)!;

  it("lists each bin with its predicted, actual and gap", () => {
    expect(view.rows).toHaveLength(6);
    const top = view.rows.at(-1)!;
    expect(top.bin).toBe("65%+");
    expect(top.actual).toBe("59.6%");
    expect(top.gap).toBe("−5.4");
    expect(top.tone).toBe("neg");
    expect(view.rows[0]).toMatchObject({ bin: "52.5%", actual: "52.0%", gap: "−0.5" });
    expect(view.rows[1].bin).toBe("55%");
  });

  it("plots predicted against actual, with overconfidence gaps for the bins under the diagonal", () => {
    expect(view.points.map((p) => [p.x, p.y])).toEqual([
      [52.5, 52.0],
      [55, 54.1],
      [57.5, 56.2],
      [60, 57.8],
      [62.5, 58.9],
      [65, 59.6],
    ]);
    expect(view.gaps).toHaveLength(6);
    expect(view.gaps.at(-1)).toEqual({ x: 65, from: 59.6, to: 65, text: "−5.4" });
  });

  it("draws a gap only where the model was overconfident", () => {
    const under: Performance = {
      ...PERFORMANCE,
      backtest: {
        ...PERFORMANCE.backtest!,
        calibration: [{ low_pct: 55, high_pct: 57.5, predicted_pct: 55, hit_rate_pct: 56, gap: 1, count: 10 }],
      },
    };
    const v = calibrationView(under)!;
    expect(v.gaps).toEqual([]);
    expect(v.rows[0]).toMatchObject({ gap: "+1.0", tone: "pos" });
  });

  it("skips a bin with no games", () => {
    const empty: Performance = {
      ...PERFORMANCE,
      backtest: {
        ...PERFORMANCE.backtest!,
        calibration: [{ low_pct: 50, high_pct: 52.5, predicted_pct: null, hit_rate_pct: null, gap: null, count: 0 }],
      },
    };
    const v = calibrationView(empty)!;
    expect(v.points).toEqual([]);
    expect(v.rows[0]).toMatchObject({ actual: "—", gap: "—" });
  });

  it("names the worst bin in a note", () => {
    expect(view.note).toBe("Overconfident at the top: 65%+ predictions hit 59.6%, 5.4 pts short.");
  });

  it("has an axis from 50% that holds every point", () => {
    expect(view.domain[0]).toBe(50);
    expect(view.domain[1]).toBeGreaterThanOrEqual(65);
    expect(view.breakEven).toBeCloseTo(52.38, 2);
  });

  it("is null without a backtest", () => {
    expect(calibrationView({ ...PERFORMANCE, backtest: null })).toBeNull();
  });
});

describe("breakdownTables (AC-4)", () => {
  const tables = breakdownTables(PERFORMANCE);

  function sum(rows: { wins: number; losses: number; pushes: number; unitsValue: number }[]) {
    return {
      wins: rows.reduce((n, r) => n + r.wins, 0),
      losses: rows.reduce((n, r) => n + r.losses, 0),
      pushes: rows.reduce((n, r) => n + r.pushes, 0),
      units: Math.round(rows.reduce((n, r) => n + r.unitsValue, 0) * 10) / 10,
    };
  }

  for (const name of ["tiers", "weeks", "conferences", "sides"] as const) {
    it(`${name}: the rows add up to the season record`, () => {
      expect(sum(tables[name].rows)).toEqual({ wins: 32, losses: 24, pushes: 1, units: 5.6 });
    });
  }

  it("shows W-L-P, win % and units per row as the response has them", () => {
    const b = tables.tiers.rows.find((r) => r.label === "B")!;
    expect(b.record).toBe("13-9-1");
    expect(b.winPct).toBe("59.1%");
    expect(b.units).toEqual({ text: "+3.1u", tone: "pos" });
    const c = tables.tiers.rows.find((r) => r.label === "C")!;
    expect(c.record).toBe("12-12");
    expect(c.winPct).toBe("50.0%");
    expect(c.units).toEqual({ text: "−1.2u", tone: "neg" });
  });

  it("scales a bar for win % against break-even in points", () => {
    const a = tables.tiers.rows.find((r) => r.label === "A")!;
    // 70.0% against 52.4% break-even.
    expect(a.vsBreakEven.text).toBe("+17.6");
    expect(a.vsBreakEven.tone).toBe("pos");
    expect(a.vsBreakEven.share).toBeCloseTo(17.62 / 20, 2);
    const c = tables.tiers.rows.find((r) => r.label === "C")!;
    expect(c.vsBreakEven.text).toBe("−2.4");
    expect(c.vsBreakEven.tone).toBe("neg");
  });

  it("clamps the bar at ±20 pts", () => {
    const wild: Performance = { ...PERFORMANCE, tiers: [{ ...PERFORMANCE.tiers[0], wins: 10, losses: 0, win_pct: 100 }] };
    expect(breakdownTables(wild).tiers.rows[0].vsBreakEven.share).toBe(1);
  });

  it("has no bar for a row with nothing graded", () => {
    const none: Performance = { ...PERFORMANCE, sides: [{ ...PERFORMANCE.sides[0], wins: 0, losses: 0, pushes: 0, win_pct: null, units: 0, pending: 2, picks: 2 }] };
    const r = breakdownTables(none).sides.rows[0];
    expect(r.winPct).toBe("—");
    expect(r.vsBreakEven).toEqual({ text: "—", tone: "muted", share: 0 });
  });

  it("orders weeks as the response does, named by week", () => {
    expect(tables.weeks.rows.map((r) => r.label)).toEqual(["Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Week 6"]);
  });

  it("names a week with its season once several are counted, and the postseason by name", () => {
    const post: Performance = {
      ...PERFORMANCE,
      scope: "all",
      seasons: [2025, 2026],
      weeks: [
        { ...PERFORMANCE.weeks[0], season: 2025, season_type: "postseason", week: 1 },
        PERFORMANCE.weeks[1],
      ],
    };
    expect(breakdownTables(post).weeks.rows.map((r) => r.label)).toEqual(["2025 Postseason", "2026 Week 2"]);
  });

  it("groups conferences into SEC, Big Ten, Big 12, ACC and G5 & Ind", () => {
    expect(tables.conferences.rows.map((r) => [r.label, r.picks, r.record])).toEqual([
      ["SEC", 16, "9-5"],
      ["Big Ten", 16, "7-6-1"],
      ["Big 12", 12, "6-5"],
      ["ACC", 10, "4-5"],
      ["G5 & Ind", 11, "6-3"],
    ]);
    const g5 = tables.conferences.rows.at(-1)!;
    expect(g5.units).toEqual({ text: "+2.7u", tone: "pos" });
    expect(g5.winPct).toBe("66.7%");
  });

  it("puts a pick with no conference in G5 & Ind and lists what the group holds", () => {
    const withNull: Performance = {
      ...PERFORMANCE,
      conferences: [...PERFORMANCE.conferences, { ...PERFORMANCE.conferences[0], key: null, wins: 1, losses: 0, pushes: 0, picks: 1, pending: 0 }],
    };
    const t = breakdownTables(withNull).conferences;
    expect(t.rows.at(-1)!.picks).toBe(12);
    expect(t.note).toContain("American, Pac-12, Ind");
  });

  it("notes the group and, while every row is small, says so", () => {
    expect(tables.conferences.note).toBe("G5 & Ind groups American, Pac-12, Ind. Every row is under 20 picks.");
  });

  it("omits the group note when no conference falls in it", () => {
    const power: Performance = { ...PERFORMANCE, conferences: PERFORMANCE.conferences.slice(0, 4) };
    expect(breakdownTables(power).conferences.note).toBe("Every row is under 20 picks.");
  });

  it("prints the conference note's pick bound with a thousands separator", () => {
    const big: Performance = {
      ...PERFORMANCE,
      conferences: [{ ...PERFORMANCE.conferences[0], wins: 600, losses: 580, pushes: 20, picks: 1200, pending: 0 }],
    };
    expect(breakdownTables(big).conferences.note).toBe("Every row is under 1,205 picks.");
  });

  it("lists favorite and underdog in the response's order, with the pick'em and no-line rows when present", () => {
    expect(tables.sides.rows.map((r) => r.label)).toEqual(["Favorite", "Underdog"]);
    const more: Performance = {
      ...PERFORMANCE,
      sides: [...PERFORMANCE.sides, { ...PERFORMANCE.sides[0], key: "pickem" }, { ...PERFORMANCE.sides[0], key: null }],
    };
    expect(breakdownTables(more).sides.rows.map((r) => r.label)).toEqual(["Favorite", "Underdog", "Pick’em", "No line"]);
  });

  it("marks tier rows with a badge letter and names an untiered pick", () => {
    expect(tables.tiers.rows.map((r) => r.tier)).toEqual(["A", "B", "C"]);
    const odd: Performance = { ...PERFORMANCE, tiers: [{ ...PERFORMANCE.tiers[0], key: null }] };
    expect(breakdownTables(odd).tiers.rows[0]).toMatchObject({ label: "No tier", tier: null });
  });

  it("counts the splits too small to read in the caption", () => {
    // 3 tiers + 6 weeks + 5 conferences + 2 sides = 16 splits; favorite (31) and underdog (34) are over 30.
    expect(tables.caption).toBe(
      "Bar = win % vs break-even 52.4%, ±20 pts. 14 of 16 splits have under 30 picks: read them as noise until the season fills in.",
    );
  });
});

describe("hrefs and params", () => {
  it("reads the scope and the view from the query", () => {
    expect(parseScope({})).toBe("season");
    expect(parseScope({ scope: "all" })).toBe("all");
    expect(parseScope({ scope: ["all", "season"] })).toBe("season");
    expect(parseScope({ scope: "x" })).toBe("season");
    expect(parseView({ view: "detail" })).toBe("detail");
    expect(parseView({ view: "summary" })).toBe("summary");
    expect(parseView({})).toBe("summary");
  });

  it("builds /performance links that keep the week and change one thing", () => {
    expect(performanceHref({ week: null, scope: "season", view: "summary" })).toBe("/performance");
    expect(performanceHref({ week: null, scope: "all", view: "summary" })).toBe("/performance?scope=all");
    expect(performanceHref({ week: null, scope: "season", view: "detail" })).toBe("/performance?view=detail");
    expect(
      performanceHref({ week: { season: 2026, season_type: "regular", week: 5 }, scope: "all", view: "detail" }),
    ).toBe("/performance?season=2026&week=5&scope=all&view=detail");
    expect(
      performanceHref({ week: { season: 2026, season_type: "postseason", week: 1 }, scope: "season", view: "summary" }),
    ).toBe("/performance?season=2026&week=1&type=postseason");
  });
});
