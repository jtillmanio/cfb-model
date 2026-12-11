import { describe, expect, it } from "vitest";

import {
  bandView,
  explainer,
  type Game,
  gameTitle,
  gapView,
  headerView,
  lineChart,
  numberView,
  parseGameId,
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
