import { describe, expect, it } from "vitest";

import {
  bandView,
  distributionView,
  driversView,
  explainer,
  formView,
  type Game,
  gameTitle,
  gapView,
  headerView,
  lineChart,
  numberView,
  panelsShown,
  parseGameId,
  unitsView,
} from "./game";
import { FUR_CLEM, MICH_NW, NCST_MSU, PUR_OSU, TEX_OU, UNLV_BSU } from "./game-fixture";

// Game Detail's text and chart steps (TASK-091) on the fixture's responses at the slate's time
// (Sat 2026-10-10 2:15 PM ET). Every expected value is read off the response by hand.

describe("parseGameId", () => {
  it("takes a positive whole number only", () => {
    expect(parseGameId("9")).toBe(9);
    expect(parseGameId("71")).toBe(71);
    for (const bad of ["0", "-1", "07", "9.5", "abc", "", "1e3", "99999999999"]) {
      expect(parseGameId(bad)).toBeNull();
    }
  });
});

describe("headerView", () => {
  it("Texas vs Oklahoma: neutral site, ranks, W-L, kickoff in ET and the venue", () => {
    const view = headerView(TEX_OU);
    expect(view.title).toBe("Texas vs Oklahoma");
    expect(view.separator).toBe("vs");
    expect(view.away).toMatchObject({ school: "Texas", abbreviation: "TEX", rank: 2, record: "0-0", fcs: false });
    expect(view.home).toMatchObject({ school: "Oklahoma", rank: 4, record: "0-0" });
    expect(view.kickoff).toBe("Sat 10/10 · 7:30 PM ET");
    expect(view.venue).toBe("Cotton Bowl, Dallas · neutral site");
    expect(view.status).toBeNull();
  });

  it("an away game reads @, a live game its clock, a final game Final, an FCS team is marked", () => {
    expect(gameTitle(PUR_OSU)).toBe("Purdue @ Ohio State");
    expect(headerView(PUR_OSU).status).toBe("Live · Q3 9:12");
    expect(headerView(PUR_OSU).away.record).toBe("1-1");
    expect(headerView(UNLV_BSU).status).toBe("Final");
    expect(headerView(UNLV_BSU).kickoff).toBe("Fri 10/9 · 8:00 PM ET");
    expect(headerView(FUR_CLEM).away.fcs).toBe(true);
    expect(headerView(FUR_CLEM).venue).toBeNull();
  });

  it("TASK-094 AC-2: each team's ATS record beside its W-L, pushes only when there are any", () => {
    expect(headerView(FUR_CLEM).home).toMatchObject({ record: "4-0", ats: "3-1" });
    expect(headerView(TEX_OU).away.ats).toBe("0-0");
    const pushed = { ...TEX_OU, away: { ...TEX_OU.away, ats_wins: 3, ats_losses: 2, ats_pushes: 1 } };
    expect(headerView(pushed).away.ats).toBe("3-2-1");
  });

  it("a TBA kickoff keeps the game's date", () => {
    expect(headerView({ ...TEX_OU, kickoff_at: null }).kickoff).toBe("Sat 10/10 · TBA");
  });
});

describe("numberView (AC-1): Texas vs Oklahoma before kickoff", () => {
  const view = numberView(TEX_OU);

  it("market, opener and every pull from the favourite's side", () => {
    expect(view.market).toEqual({
      label: "Market · consensus",
      value: "TEX −6.5",
      hasLine: true,
      sub: "Opened TEX −7",
      spark: [-7, -6.5, -6.5, -6, -6.5],
      days: expect.any(Array),
    });
  });

  it("model line, edge with tier A, the pick and its tier's rule", () => {
    expect(view.model).toEqual({ value: "TEX −1.3", sub: "Texas by 1.3 on a neutral field" });
    expect(view.edge).toEqual({
      kind: "pick",
      text: "+5.2 OU",
      tier: "A",
      line1: "Pick: OU +6.5",
      line2: "Tier A = edge of 5.0+ pts",
    });
  });

  it("cover % from the response, the break-even tick, the win split favourite first", () => {
    expect(view.cover).toMatchObject({ bet: "OU +6.5", text: "65%", pick: true, note: "Tick = 52.4% break-even at −110" });
    expect(view.cover?.fill).toBeCloseTo(64.68, 1);
    expect(view.win).toMatchObject({
      favourite: "TEX",
      favouritePct: "54%",
      underdog: "OU",
      underdogPct: "46%",
      favouriteSide: "away",
      sub: "Close to a coin flip",
    });
  });

  it("picked at, now and CLV so far; the version and when it was updated", () => {
    expect(view.picked).toEqual({ label: "Picked at", bet: "OU +6.5", tail: "now OU +6.5 · CLV 0.0" });
    expect(view.sub).toBe("Point spread · Model v1.0 · updated Sun 6:00 AM ET");
    expect(view.frozen).toBe(false);
  });
});

describe("numberView (AC-3): the other states", () => {
  it("Purdue @ Ohio State, live: pregame, frozen at kickoff, the closing line", () => {
    const view = numberView(PUR_OSU);
    expect(view.sub).toBe("Pregame · frozen at kickoff · Model v1.0");
    expect(view.market.label).toBe("Closing line · consensus");
    expect(view.market.sub).toBe("Opened OSU −28 · closed at kickoff");
    expect(view.picked).toEqual({ label: "Picked at", bet: "OSU −27.5", tail: "closed OSU −27.5 · CLV 0.0" });
    expect(view.edge).toMatchObject({ kind: "pick", text: "+3.7 OSU", tier: "B", line2: "Tier B = edge of 3.5+ pts" });
  });

  it("Furman @ Clemson: no line, the model's line, no edge, tier or cover", () => {
    const view = numberView(FUR_CLEM);
    expect(view.market).toMatchObject({ value: "No line", hasLine: false, sub: "FCS game · checked every snapshot" });
    expect(view.model).toEqual({ value: "CLEM −34.0", sub: "Clemson by 34.0 at home" });
    expect(view.edge).toMatchObject({ kind: "noline", text: "—", line1: "Needs a market line" });
    expect(view.cover).toMatchObject({ bet: null, text: "—", fill: null });
    expect(view.win).toMatchObject({ favourite: "CLEM", favouritePct: "99%", underdogPct: "1%", sub: "Model only; no market to compare" });
    expect(view.picked).toEqual({ label: "Not a pick", bet: null, tail: "no line to bet" });
  });

  it("Michigan @ Northwestern: not a pick, the edge as plain text, a neutral cover bar", () => {
    const view = numberView(MICH_NW);
    expect(view.edge).toEqual({
      kind: "none",
      text: "+0.6 NW",
      line1: "Not a pick",
      line2: "Below v1.0's 2.5-pt threshold",
    });
    expect(view.cover).toMatchObject({ bet: "NW +9", text: "52%", pick: false });
    expect(view.picked).toEqual({ label: "Not a pick", bet: null, tail: "below v1.0's 2.5-pt threshold" });
    expect(view.market.sub).toBe("Opened MICH −9 · no move");
    expect(view.win?.sub).toBe("Michigan is a clear favorite");
  });

  it("a game with an edge but a cover % under the floor names the floor", () => {
    const game: Game = { ...MICH_NW, model: { ...MICH_NW.model!, edge: 2.6, cover_prob: 0.54 } };
    expect(numberView(game).picked.tail).toBe("below v1.0's 55% cover floor");
  });

  it("a game with no prediction shows the market only", () => {
    const view = numberView({ ...TEX_OU, model: null, pick: null });
    expect(view.model).toBeNull();
    expect(view.edge).toBeNull();
    expect(view.cover).toBeNull();
    expect(view.win).toBeNull();
    expect(view.market.value).toBe("TEX −6.5");
    expect(view.picked.label).toBe("No prediction");
  });
});

describe("gapView and explainer", () => {
  it("places the model and the market on the favourite's axis, the edge between", () => {
    const gap = gapView(TEX_OU)!;
    // The axis runs from 1 point under Even to 2.5 past the market: −1 … 9, as the board draws it.
    expect(gap.model).toEqual({ at: 23, label: "Model · TEX by 1.3" });
    expect(gap.market).toEqual({ at: 75, label: "Market · TEX by 6.5" });
    expect(gap.edge).toEqual({ from: 23, to: 75, label: "5.2-pt edge" });
    expect(gap.ticks.map((t) => t.label)).toEqual(["Even", "TEX by 2", "TEX by 4", "TEX by 6", "TEX by 8"]);
    expect(gapView(FUR_CLEM)).toBeNull();
  });

  it("says what the gap means, with the backtest's bin when the cover % is in it", () => {
    expect(explainer(TEX_OU)).toEqual({
      text: "The market has Texas by 6.5. The model has Texas by only 1.3. That 5.2-point gap is the edge, and it points to Oklahoma getting the points.",
      backtest: "Backtest check: picks the model rated 62.5% actually won 58.9%.",
    });
    expect(explainer(MICH_NW)).toEqual({
      text: "The market has Michigan by 9. The model has Michigan by only 8.4. A 0.6-point gap is under the 2.5 points v1.0 needs, so there is no pick.",
      backtest: null,
    });
    expect(explainer(FUR_CLEM)?.text).toBe(
      "No sportsbook has posted a line for this game yet, so there is nothing to disagree with. The model still projects Clemson by 34.0.",
    );
    expect(explainer(PUR_OSU)?.text).toContain("it points to Ohio State giving the points.");
  });

  it("says 'only' by the printed numbers: a model at 6.46 reads 6.5, the same as the market", () => {
    const model = { ...TEX_OU.model!, pred_margin: -6.46, edge: 0.04, tier: null, side: null };
    const text = explainer({ ...TEX_OU, model })!.text;
    expect(text).toContain("The model has Texas by 6.5.");
    expect(text).not.toContain("only");
  });
});

describe("bandView (AC-3)", () => {
  it("is null for a game still to play", () => {
    expect(bandView(TEX_OU)).toBeNull();
    expect(bandView(FUR_CLEM)).toBeNull();
  });

  it("Purdue @ Ohio State, live: score, clock, the pick not covering yet, the close, CLV and pregame cover", () => {
    expect(bandView(PUR_OSU)).toEqual({
      kind: "live",
      tag: "LIVE · Q3 9:12",
      score: "PUR 3 · OSU 24",
      result: {
        glyph: "…",
        tone: "neg",
        title: "OSU −27.5 · Not covering yet",
        sub: "Ohio State leads by 21; Ohio State needs 28+. Not final until it's final.",
      },
      facts: [
        { label: "Closing line", value: "OSU −27.5", tone: "ink" },
        { label: "CLV", value: "0.0 pts", tone: "push" },
        { label: "Pregame cover", value: "61%", tone: "ink", cover: true },
      ],
    });
  });

  it("a live pick ahead of its line reads covering by the cushion", () => {
    const band = bandView({ ...PUR_OSU, home_points: 35, away_points: 3 })!;
    expect(band.result).toMatchObject({ tone: "pos", title: "OSU −27.5 · Covering by 4.5" });
  });

  it("UNLV @ Boise State, final: the score, who covered (no pick), the close and straight up", () => {
    expect(bandView(UNLV_BSU)).toEqual({
      kind: "final",
      tag: "FINAL",
      score: "UNLV 24 · BSU 31",
      result: { glyph: null, tone: "muted", title: "No pick · UNLV +10 covered", sub: "Boise State won by 7." },
      facts: [
        { label: "Closing line", value: "BSU −10", tone: "ink" },
        { label: "Straight up", value: "BSU won · model had BSU 74%", tone: "ink" },
      ],
    });
  });

  it("a final game with a graded pick shows its result, final CLV and units", () => {
    const pick = { ...PUR_OSU.pick!, side: "away" as const, line: -10, result: "won" as const, units: 1, clv: 0.5 };
    const band = bandView({ ...UNLV_BSU, pick })!;
    expect(band.result).toEqual({
      glyph: "✓",
      tone: "pos",
      title: "UNLV +10 · Covered",
      sub: "Boise State won by 7. Pick won.",
    });
    expect(band.facts.slice(0, 2)).toEqual([
      { label: "Final CLV", value: "+0.5 pts", tone: "pos" },
      { label: "Units", value: "+1.0u", tone: "pos" },
    ]);
  });
});

describe("lineChart (AC-2)", () => {
  it("steps through every pull in order from the favourite's side, labelling each change", () => {
    const chart = lineChart(TEX_OU);
    if (chart.kind !== "steps") throw new Error(chart.kind);
    expect(chart.team).toBe("TEX");
    expect(chart.points.map((p) => [p.label, p.changed, p.labelled])).toEqual([
      ["−7", true, true],
      ["−6.5", true, true],
      ["−6.5", false, false],
      ["−6", true, true],
      ["−6.5", true, true],
    ]);
    expect(chart.points.map((p) => p.t)).toEqual(
      TEX_OU.market.snapshots.map((s) => Date.parse(s.captured_at)),
    );
    expect(chart.caption).toBe("Texas spread at each line snapshot · opened −7, now −6.5");
    expect(chart.kickoff).toBe(Date.parse("2026-10-10T23:30:00Z"));
    expect(chart.kickoffLabel).toBe("Kickoff Sat 7:30 PM");
    expect(chart.pick).toEqual({ t: Date.parse("2026-10-05T13:40:00Z"), value: -6.5, label: "Picked OU +6.5" });
    expect(chart.dayTicks).toHaveLength(5); // Sun, Mon, Tue, Wed night, Sat
    expect(chart.yTicks).toEqual([-7, -6.5, -6]);
  });

  it("the large instance draws all 20 pulls and no current pick", () => {
    const chart = lineChart(NCST_MSU);
    if (chart.kind !== "steps") throw new Error(chart.kind);
    expect(chart.points).toHaveLength(20);
    expect(chart.team).toBe("NCST");
    // Fourteen changes: only the open, the low, the high and the latest are labelled.
    expect(chart.points.filter((p) => p.labelled).map((p) => p.label)).toEqual(["−10", "−5.5", "−10"]);
    expect(chart.pick).toBeNull();
  });

  it("a past season draws only the open and the close", () => {
    const past: Game = {
      ...UNLV_BSU,
      past_season: true,
      market: { ...UNLV_BSU.market, snapshots: [] },
    };
    expect(lineChart(past)).toEqual({
      kind: "openclose",
      team: "BSU",
      caption: "Boise State spread · opening and closing line only (past season)",
      open: { value: -9.5, label: "−9.5" },
      close: { value: -10, label: "−10" },
    });
  });

  it("a game with no pulls has nothing to draw", () => {
    expect(lineChart(FUR_CLEM)).toEqual({ kind: "none", caption: "No line yet: books often skip FCS games" });
  });
});

// ---------------------------------------------------------------------------------------------
// TASK-092: the three panels under The Number

/** The seeded DB stores drivers for Texas vs Oklahoma only; the others borrow its rows (the view
 *  reads each row's `offense`/`defense` side, never its team ids). */
const withDrivers = (game: Game): Game => ({ ...game, drivers: TEX_OU.drivers });

describe("driversView (AC-1): Texas vs Oklahoma", () => {
  const view = driversView(TEX_OU)!;

  it("draws from the model's favourite (Texas) and lands on the response's margin", () => {
    expect(view.reference).toBe("away");
    expect(view.total).toMatchObject({ value: 1.3, text: "+1.3", team: "TEX", line: "= model line TEX −1.3" });
    expect(view.subtitle).toBe("Why the model has Texas by 1.3");
  });

  it("TASK-096 AC-2: rows by size, largest first, points from Texas's side and a running total", () => {
    expect(view.rows.map((r) => [r.label, r.points, r.running, r.team])).toEqual([
      ["Texas pass offense vs Oklahoma pass defense", "+3.8", "= +3.8", "TEX"],
      ["Oklahoma rush offense vs Texas rush defense", "−2.4", "= +1.4", "OU"],
      ["Oklahoma pass offense vs Texas pass defense", "−1.6", "= −0.2", "OU"],
      ["Texas rush offense vs Oklahoma rush defense", "+0.9", "= +0.7", "TEX"],
      ["Oklahoma offense vs Texas defense · success rate", "+0.4", "= +1.1", "TEX"],
      ["Texas offense vs Oklahoma defense · success rate", "+0.2", "= +1.3", "TEX"],
      ["Home field (neutral site)", "0.0", "= +1.3", null],
    ]);
  });

  it("TASK-096 AC-2: rows of the same size keep the response's order", () => {
    const row = (label: string, points: number) => ({ ...TEX_OU.drivers[0], kind: "other" as const, label, points });
    const tied = driversView({ ...TEX_OU, drivers: [row("a", 1), row("b", -2), row("c", -1), row("d", 1)] })!;
    expect(tied.rows.map((r) => r.label)).toEqual(["b", "a", "c", "d"]);
  });

  it("each bar starts where the last one ended; the last one ends on the margin", () => {
    expect(view.rows.map((r) => [r.before, r.after])).toEqual([
      [0, 3.8],
      [3.8, 1.4],
      [1.4, -0.2],
      [-0.2, 0.7],
      [0.7, 1.1],
      [1.1, 1.3],
      [1.3, 1.3],
    ]);
    expect(view.rows.at(-1)!.after).toBeCloseTo(view.total.value, 9);
  });

  it("the axis holds every bar and every running total, in even steps", () => {
    expect(view.domain).toBe(4);
    expect(view.ticks).toEqual([-4, -2, 0, 2, 4]);
  });

  it("Plain English names the biggest push each way; Show the math lists every term", () => {
    expect(view.plain).toContain("Read top to bottom");
    expect(view.plain).toContain("Texas pass offense vs Oklahoma pass defense (+3.8)");
    expect(view.plain).toContain("Oklahoma rush offense vs Texas rush defense (−2.4)");
    expect(view.plain).toContain("TEX −6.5");
  });

  it("TASK-096 AC-3: Show the math reads from the favourite's side and names it, in row order", () => {
    expect(view.math).toContain(
      "Positive helps Texas, negative helps Oklahoma: 3.8 − 2.4 − 1.6 + 0.9 + 0.4 + 0.2 + 0.0 = +1.3.",
    );
    expect(view.math).not.toContain("home − away");
    // A home favourite: the home team is the positive side.
    expect(driversView(withDrivers(PUR_OSU))!.math).toContain("Positive helps Ohio State, negative helps Purdue: ");
  });

  it("an away team's pick is drawn from the favourite's side when the model likes the home team", () => {
    const home = driversView({ ...withDrivers(PUR_OSU) })!;
    expect(home.reference).toBe("home");
    expect(home.total.team).toBe("OSU");
    expect(home.total.value).toBeCloseTo(31.2, 9);
  });

  it("no prediction or no stored drivers: nothing to draw", () => {
    expect(driversView({ ...TEX_OU, model: null })).toBeNull();
    expect(driversView(PUR_OSU)).toBeNull();
  });
});

describe("distributionView (AC-2)", () => {
  const view = distributionView(TEX_OU)!;

  it("runs from the market favourite's side: Texas is positive, the market line at 6.5", () => {
    expect(view.positive).toBe("away");
    expect(view.market).toEqual({ x: 6.5, label: "Market TEX −6.5" });
    expect(view.model).toEqual({ x: 1.3, label: "Model TEX by 1.3" });
    expect(view.subtitle).toBe("Where the final score could land · centred on TEX by 1.3 · σ 13.8");
  });

  it("the response's points, flipped to that side, whole margins", () => {
    const at = (x: number) => view.points.find((p) => p.x === x)!;
    const source = TEX_OU.distribution!.points.find((p) => p.margin === -3)!;
    expect(at(3).p).toBeCloseTo(source.prob, 12);
    expect(view.points.length).toBe(TEX_OU.distribution!.points.length);
    expect(view.points[0].x).toBeLessThan(view.points[view.points.length - 1].x);
  });

  it("shades the side the model likes: Oklahoma covers below Texas by 6.5, the push bucket left out", () => {
    expect(view.cover).toMatchObject({ team: "Oklahoma", text: "65%", pick: true });
    const shaded = view.points.filter((p) => p.cover > 0).map((p) => p.x);
    expect(Math.max(...shaded)).toBe(6);
    expect(Math.min(...shaded)).toBe(view.points[0].x);
    expect(view.points.filter((p) => p.x >= 7).every((p) => p.cover === 0)).toBe(true);
    expect(view.caption).toBe("Oklahoma covers in 65% of outcomes.");
  });

  it("the outcome bar: three parts from the response's split, adding to 100", () => {
    expect(view.split!.parts.map((p) => [p.label, p.pct])).toEqual([
      ["Oklahoma wins", 46],
      ["TEX by 1–6", 19],
      ["TEX by 7+", 35],
    ]);
    expect(view.split!.parts.reduce((sum, p) => sum + p.pct, 0)).toBe(100);
  });

  it("TASK-096 AC-1: each side's cover % and the axis title, from the response", () => {
    // The underdog is the model's side: its % is the response's cover_prob, the favourite's its covers.
    expect(view.sides).toEqual({
      negative: { name: "OU covers", pct: "65%" },
      positive: { name: "TEX covers", pct: "35%" },
    });
    expect(view.axisTitle).toBe("Final margin · Oklahoma wins ← → Texas wins");
  });

  it("TASK-096 AC-1: a favourite pick takes cover_prob; the underdog gets the rest of the split", () => {
    const osu = distributionView(PUR_OSU)!;
    const out = PUR_OSU.distribution!.outcomes!;
    const percent = (p: number) => `${Math.round(p * 100)}%`;
    expect(osu.sides).toEqual({
      negative: { name: "PUR covers", pct: percent(out.underdog_wins + out.favorite_wins_without_covering) },
      positive: { name: "OSU covers", pct: percent(PUR_OSU.model!.cover_prob!) },
    });
    expect(osu.axisTitle).toBe("Final margin · Purdue wins ← → Ohio State wins");
    // The other side is read from the split, not worked out as 100 minus the model's.
    const apart = distributionView({ ...PUR_OSU, model: { ...PUR_OSU.model!, cover_prob: 0.9 } })!;
    expect(apart.sides).toEqual({ negative: osu.sides!.negative, positive: { name: "OSU covers", pct: "90%" } });
  });

  it("an axis out to about 2.5σ either side, ticked in twenties here", () => {
    expect(view.domain).toEqual([-40, 40]);
    // At most four labels, so they stay apart on a 390 px card (Review R2).
    expect(view.ticks.map((t) => t.label)).toEqual(["OU by 40", "Even", "TEX by 40"]);
  });

  it("an away-side favourite flips nothing: Ohio State is positive, covers by 28+", () => {
    const osu = distributionView(PUR_OSU)!;
    expect(osu.positive).toBe("home");
    expect(osu.market).toEqual({ x: 27.5, label: "Market OSU −27.5" });
    expect(osu.cover).toMatchObject({ team: "Ohio State" });
    expect(osu.split!.parts.map((p) => p.label)).toEqual(["Purdue wins", "OSU by 1–27", "OSU by 28+"]);
  });

  it("no line: the curve only, no market line, no cover, no split", () => {
    const view = distributionView(FUR_CLEM)!;
    expect(view.positive).toBe("home");
    expect(view.market).toBeNull();
    expect(view.cover).toBeNull();
    expect(view.sides).toBeNull();
    expect(view.split).toBeNull();
    expect(view.points.every((p) => p.cover === 0)).toBe(true);
    expect(view.model.label).toBe("Model CLEM by 34.0");
    expect(view.caption).toContain("No sportsbook line");
  });

  it("Plain English and Show the math differ; the math names σ and the centre", () => {
    // The caption is its own line, so the explanation doesn't repeat it.
    expect(view.plain).not.toContain("covers in 65%");
    expect(view.plain).toContain("It wins outright in 46%, and loses by 6 or fewer in another 19%. Texas has to win by 7+ to cover.");
    expect(view.plain).toContain("About two thirds of games land within 13.8 points");
    expect(view.math).toContain("σ 13.8");
    expect(view.math).not.toBe(view.plain);
  });

  it("no prediction or no distribution: nothing to draw", () => {
    expect(distributionView({ ...TEX_OU, distribution: null })).toBeNull();
    expect(distributionView({ ...TEX_OU, model: null })).toBeNull();
  });
});

describe("unitsView (AC-3)", () => {
  const view = unitsView(TEX_OU)!;

  it("one group per side with the ball, each unit's offense against the other's defense", () => {
    expect(view.groups.map((g) => g.title)).toEqual(["When Texas has the ball", "When Oklahoma has the ball"]);
    const [texas, oklahoma] = view.groups;
    expect(texas.rows.map((r) => r.label)).toEqual(["Rush EPA/play", "Pass EPA/play", "Success rate"]);
    expect(texas.rows[1].offense).toMatchObject({ text: "TEX offense 97th", pct: 96.9, side: "away" });
    expect(texas.rows[1].defense).toMatchObject({ text: "OU defense 99th", pct: 98.7, side: "home" });
    expect(oklahoma.rows[1].offense).toMatchObject({ text: "OU offense 98th", pct: 97.8 });
    expect(oklahoma.rows[1].defense).toMatchObject({ text: "TEX defense 96th", pct: 96.1 });
  });

  it("an unrated team's bars say so instead of drawing", () => {
    const furman = unitsView(FUR_CLEM)!;
    expect(furman.groups[0].rows[0].offense).toMatchObject({ text: "FUR offense not rated", pct: null });
    expect(furman.groups[0].rows[0].defense).toMatchObject({ text: "CLEM defense 96th" });
    expect(furman.groups[1].rows[0].offense).toMatchObject({ text: "CLEM offense 85th" });
    expect(furman.groups[1].rows[0].defense).toMatchObject({ text: "FUR defense not rated", pct: null });
  });

  it("Plain English names the widest gap on the board; Show the math says how a percentile is read", () => {
    expect(view.plain).toContain("widest gap");
    expect(view.plain).toContain("Success rate");
    expect(view.math).toContain("ties counting half");
  });

  it("no ratings: nothing to draw", () => {
    expect(unitsView({ ...TEX_OU, units: [] })).toBeNull();
    expect(unitsView({ ...TEX_OU, model: null })).toBeNull();
  });
});

describe("panelsShown (AC-5)", () => {
  it("a prediction shows the panels, live and final games included; none without one", () => {
    for (const game of [TEX_OU, PUR_OSU, UNLV_BSU, FUR_CLEM, MICH_NW]) expect(panelsShown(game)).toBe(true);
    expect(panelsShown({ ...TEX_OU, model: null })).toBe(false);
  });
});


describe("formView (TASK-094 AC-3): Recent form vs the spread", () => {
  it("away then home, each mark labelled by week, oldest first", () => {
    const view = formView(FUR_CLEM);
    expect(view.rows.map((r) => [r.abbr, r.record, r.marks.length])).toEqual([
      ["FUR", "0-0", 0],
      ["CLEM", "3-1", 4],
    ]);
    expect(view.rows[1].marks.map((m) => [m.week, m.result, m.label])).toEqual([
      ["Wk 2", "covered", "Week 2: Covered"],
      ["Wk 3", "covered", "Week 3: Covered"],
      ["Wk 4", "covered", "Week 4: Covered"],
      ["Wk 5", "missed", "Week 5: Missed"],
    ]);
    expect(view.summary).toBe("Clemson has covered 3 of 4.");
  });

  it("a push and a postseason game read as such; the team that covered more is named first", () => {
    const view = formView({
      ...TEX_OU,
      away: { ...TEX_OU.away, form: [{ season_type: "regular", week: 4, result: "push" }] },
      home: { ...TEX_OU.home, form: [{ season_type: "postseason", week: 1, result: "covered" }] },
    });
    expect(view.rows[0].marks[0]).toMatchObject({ week: "Wk 4", label: "Week 4: Push" });
    expect(view.rows[1].marks[0]).toMatchObject({ week: "Post", label: "Postseason: Covered" });
    expect(view.summary).toBe("Oklahoma has covered 1 of 1, Texas 0 of 1.");
  });

  it("no graded games on either side: no summary", () => {
    expect(formView(TEX_OU).summary).toBeNull();
  });
});

describe("the Market sparkline's day labels", () => {
  it("one per day at its first pull, placed by the pull's position", () => {
    expect(numberView(TEX_OU).market.days).toEqual([
      { at: 0, label: "Sun", latest: false },
      { at: 0.25, label: "Mon", latest: false },
      { at: 0.5, label: "Tue", latest: false },
      { at: 0.75, label: "Thu", latest: false },
      { at: 1, label: "Sat", latest: true },
    ]);
  });

  it("a label that would run into the one before it is skipped", () => {
    const days = numberView(NCST_MSU).market.days;
    expect(days.length).toBeGreaterThan(1);
    for (const [i, day] of days.entries()) {
      if (i > 0) expect(day.at - days[i - 1].at).toBeGreaterThanOrEqual(0.16);
    }
    expect(days.at(-1)?.latest).toBe(true);
    const crowded = numberView({
      ...TEX_OU,
      market: {
        ...TEX_OU.market,
        snapshots: Array.from({ length: 12 }, (_, i) => ({
          captured_at: `2026-10-${String(i < 6 ? 4 : i - 1).padStart(2, "0")}T1${i < 6 ? i : 0}:00:00Z`,
          spread_home: 7,
        })),
      },
    }).market.days;
    // Sun at 0; Mon's first pull at 6/11 is clear of it; Tue (7/11) would touch Mon's label.
    expect(crowded.map((d) => d.label).slice(0, 2)).toEqual(["Sun", "Mon"]);
    expect(crowded.map((d) => d.label)).not.toContain("Tue");
  });

  it("the newest day's label clears every label it would run into, not just the last", () => {
    // Sun, Mon, Tue and Wed first pulled at 0, .73, .9 and .93 of the line.
    const days = numberView({
      ...TEX_OU,
      market: {
        ...TEX_OU.market,
        snapshots: Array.from({ length: 101 }, (_, i) => ({
          captured_at: new Date(
            Date.UTC(2026, 9, i < 73 ? 4 : i < 90 ? 5 : i < 93 ? 6 : 7, 16, 0, i),
          ).toISOString(),
          spread_home: 7,
        })),
      },
    }).market.days;
    expect(days.map((d) => d.label)).toEqual(["Sun", "Wed"]);
  });
});
