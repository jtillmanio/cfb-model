import { describe, expect, it } from "vitest";

import {
  breakEven,
  conferenceOptions,
  filterGroups,
  filterRows,
  NO_FILTERS,
  EMPTY_RECORD,
  parsePicksTab,
  picksHref,
  picksLegend,
  weekFooter,
  pastGroups,
  picksCaption,
  picksTabs,
  seasonStrip,
  weekRows,
  weekStrip,
} from "./picks";
import { OSU, type Pick, type PickWeek, pick, PUR, team } from "./picks-fixture";

// Picks (S-07, TASK-086): what the page derives from the `/picks` response. Pure and clock-free.
// The numbers are the response's: a test feeds a response and reads the text back.

describe("a week's row (AC-1)", () => {
  it("reads the Ole Miss pick as MISS +2.5, picked Sun 6:10 AM, now +3.5 (moved), CLV −1.0 so far", () => {
    const [row] = weekRows([pick()], 2.5);
    expect(row.bet).toBe("MISS +2.5");
    expect(row.tier).toBe("B");
    expect(row.matchup).toBe("Ole Miss @ LSU · Sat 3:30 PM");
    expect(row.pickedLine).toBe("+2.5");
    expect(row.pickedWhen).toBe("Sun 6:10 AM");
    expect(row.now).toEqual({ line: "+3.5", label: "moved", moved: true });
    expect(row.clv).toEqual({ text: "−1.0", label: "so far", tone: "neg" });
  });

  it("puts the edge now beside the edge at the pick, and the cover now beside the cover at the pick", () => {
    const [row] = weekRows([pick()], 2.5);
    // Edge for MISS (away), so home-positive −4.9: the pill prints "+4.9 MISS".
    expect(row.edge.homePts).toBeCloseTo(-4.9);
    expect(row.edge.home).toBe("LSU");
    expect(row.edge.away).toBe("MISS");
    expect(row.edge.atPick).toBe("+3.9 MISS");
    expect(row.edge.threshold).toBe(2.5);
    expect(row.cover).toEqual({ text: "62%", prob: 0.62, was: "60%" });
  });

  it("prints nothing extra when the line, edge and cover haven't moved", () => {
    const [row] = weekRows(
      [pick({ current_spread_home: -2.5, edge_now: 3.9, cover_now: 0.6, clv_so_far: 0 })],
      2.5,
    );
    expect(row.now).toEqual({ line: "+2.5", label: "unchanged", moved: false });
    expect(row.edge.atPick).toBeNull();
    expect(row.cover.was).toBeNull();
    expect(row.clv).toEqual({ text: "0.0", label: "so far", tone: "muted" });
  });

  it("reads the close and the real CLV once the game has one", () => {
    const [row] = weekRows([pick({ closing_spread_home: -4, clv: -1.5, clv_so_far: -1.5 })], 2.5);
    expect(row.now.label).toBe("closed");
    expect(row.now.line).toBe("+4");
    expect(row.clv).toEqual({ text: "−1.5", label: "final", tone: "neg" });
  });

  it("keeps the response's order (tier, then edge)", () => {
    const rows = weekRows(
      [
        pick({ tier: "A", game: { id: 1 } }),
        pick({ tier: "B", game: { id: 2 } }),
        pick({ tier: "C", game: { id: 3 } }),
      ],
      2.5,
    );
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3]);
  });
});

describe("status (AC-2)", () => {
  const live = { status: "in_progress", period: 3, clock: "09:12" } as const;

  it("shows a live pick's score and clock, covering or not yet, and never lost", () => {
    // OSU −27.5 at home, up 24–3: 21 points, not covering, needs 28+.
    const row = weekRows(
      [
        pick({
          side: "home",
          line: -27.5,
          result: "lost", // even a stray grade never shows while the game is live
          game: { ...live, away: PUR, home: OSU, away_points: 3, home_points: 24 },
        }),
      ],
      2.5,
    )[0];
    expect(row.status).toEqual({
      kind: "live",
      clock: "Q3 9:12",
      score: "OSU 24, PUR 3",
      note: "Not covering · needs 28+",
      tone: "neg",
    });
  });

  it("reads a live cover as Covering, and the number as on the number", () => {
    const covering = weekRows(
      [pick({ line: -3, side: "away", game: { ...live, away_points: 10, home_points: 7 } })],
      2.5,
    )[0].status;
    expect(covering).toMatchObject({ kind: "live", note: "Covering", tone: "pos" });
    // Away +3 up 3 covers; home +3 down 3 is on the number.
    const onNumber = weekRows(
      [pick({ line: 3, side: "home", game: { ...live, away_points: 10, home_points: 7 } })],
      2.5,
    )[0].status;
    expect(onNumber).toMatchObject({ kind: "live", note: "On the number", tone: "muted" });
  });

  it("shows a final pick's score, result marker and units", () => {
    const row = weekRows(
      [pick({ result: "won", units: 1, game: { status: "final", away_points: 27, home_points: 24 } })],
      2.5,
    )[0];
    expect(row.status).toEqual({
      kind: "final",
      result: "covered",
      score: "MISS 27, LSU 24",
      units: "+1.0u",
      unitsTone: "pos",
    });
  });

  it("shows a scheduled pick's kickoff and To play", () => {
    expect(weekRows([pick()], 2.5)[0].status).toEqual({ kind: "scheduled", kickoff: "Sat 3:30 PM" });
  });
});

describe("the record strips (AC-2)", () => {
  const season = {
    wins: 31,
    losses: 24,
    pushes: 1,
    voids: 0,
    win_pct: 56.4,
    units: 4.6,
    roi_pct: 7.6,
    avg_clv: 0.9,
  };

  it("prints the season's record, win % against break-even, units, ROI, avg CLV and picks", () => {
    expect(seasonStrip(season, 2026, -110)).toEqual({
      label: "2026 · season to date",
      record: "31-24-1",
      winPct: "56.4%",
      winProb: 0.564,
      breakEven: "52.4%",
      breakEvenProb: 110 / 210,
      units: { text: "+4.6u", tone: "pos" },
      roi: { text: "+7.6%", tone: "pos" },
      avgClv: { text: "+0.9 pts", tone: "pos" },
      picks: 56,
    });
  });

  it("reads a season with no graded picks as 0-0 with no win %", () => {
    const empty = { ...season, wins: 0, losses: 0, pushes: 0, win_pct: null, units: 0, roi_pct: null, avg_clv: null };
    const strip = seasonStrip(empty, 2026, -110);
    expect(strip).toMatchObject({ record: "0-0", winPct: "—", winProb: null, picks: 0 });
    expect(strip.roi.text).toBe("—");
    expect(strip.avgClv.text).toBe("—");
    expect(strip.units).toEqual({ text: "0.0u", tone: "muted" });
  });

  it("prints this week's record with its live and to-play counts and one segment per pick", () => {
    const picks = [
      pick({ result: "won", units: 1, game: { id: 1, status: "final", away_points: 27, home_points: 24 } }),
      pick({ game: { id: 2, status: "in_progress", period: 2, clock: "02:41", away_points: 10, home_points: 7 }, line: -3 }),
      pick({ game: { id: 3 } }),
    ];
    const record = { wins: 1, losses: 0, pushes: 0, voids: 0, win_pct: 100, units: 1, roi_pct: 90.9, avg_clv: 0.3, live: 1, to_play: 1 };
    const strip = weekStrip(record, picks);
    expect(strip).toMatchObject({ record: "1-0", units: "+1.0u", live: 1, toPlay: 1, avgClv: "+0.3" });
    expect(strip.segments.map((s) => s.state)).toEqual(["won", "covering", "to_play"]);
    expect(strip.liveNote).toBe("MISS covering");
  });

  it("derives break-even from the price: −110 is 52.4%", () => {
    expect(breakEven(-110)).toBeCloseTo(110 / 210);
    expect(breakEven(null)).toBeCloseTo(110 / 210);
  });
});

describe("filters (AC-3)", () => {
  const rows = weekRows(
    [
      pick({ tier: "A", side: "away", line: -6.5, game: { id: 1 } }), // MISS +6.5: away dog, SEC
      pick({ tier: "B", side: "home", line: -27.5, game: { id: 2, away: PUR, home: OSU } }), // OSU −27.5: home fav, Big Ten
      pick({ tier: "C", side: "away", line: 3, game: { id: 3, away: PUR, home: OSU } }), // PUR −3: away fav
      pick({ tier: null, side: "home", line: 0, game: { id: 4, neutral_site: true } }), // LSU PK, neutral
    ],
    2.5,
  );
  const ids = (f: Partial<typeof NO_FILTERS>) => filterRows(rows, { ...NO_FILTERS, ...f }).map((r) => r.id);

  it("leaves everything with no filter", () => {
    expect(ids({})).toEqual([1, 2, 3, 4]);
  });

  it("tier C leaves exactly the tier-C picks", () => {
    expect(ids({ tier: "C" })).toEqual([3]);
    expect(ids({ tier: "A" })).toEqual([1]);
  });

  it("conference is the picked team's", () => {
    expect(ids({ conference: "Big Ten" })).toEqual([2, 3]); // OSU at home; PUR away (Big Ten)
    expect(ids({ conference: "SEC" })).toEqual([1, 4]);
  });

  it("favorite and underdog read the line from the pick's side; a pick'em is neither", () => {
    expect(ids({ side: "fav" })).toEqual([2, 3]);
    expect(ids({ side: "dog" })).toEqual([1]);
  });

  it("home and away are the side picked; a neutral site is neither", () => {
    expect(ids({ venue: "home" })).toEqual([2]);
    expect(ids({ venue: "away" })).toEqual([1, 3]);
  });

  it("combines filters", () => {
    expect(ids({ tier: "B", conference: "Big Ten", venue: "home" })).toEqual([2]);
    expect(ids({ tier: "A", venue: "home" })).toEqual([]);
  });

  it("lists the most common conferences, the rest as Other", () => {
    const many = weekRows(
      [
        pick({ game: { id: 1 } }),
        pick({ game: { id: 2 } }),
        pick({ game: { id: 3, away: PUR, home: OSU }, side: "home" }),
        pick({ game: { id: 7, away: PUR, home: OSU }, side: "home" }),
        pick({ game: { id: 4, away: team(7, "A", "A", "ACC") }, side: "away" }),
        pick({ game: { id: 5, away: team(8, "B", "B", "Pac-12") }, side: "away" }),
        pick({ game: { id: 6, away: team(9, "C", "C", null) }, side: "away" }),
      ],
      2.5,
    );
    const named = conferenceOptions(many, 2);
    // SEC and Big Ten have two picks each: the most picks first, a tie by name.
    expect(named).toEqual({ named: ["Big Ten", "SEC"], other: true });
    // Other is every pick outside the named conferences, one with no conference included.
    const other = filterRows(many, { ...NO_FILTERS, conference: "Other" }, named.named);
    expect(other.map((r) => r.id)).toEqual([4, 5, 6]);
  });

  it("has no Other chip when the named conferences cover every pick", () => {
    expect(conferenceOptions(rows, 3)).toEqual({ named: ["Big Ten", "SEC"], other: false });
  });
});

describe("tabs and caption", () => {
  it("reads the tab from the URL, anything else being the week", () => {
    expect(parsePicksTab({ tab: "past" })).toBe("past");
    expect(parsePicksTab({ tab: "best" })).toBe("best");
    expect(parsePicksTab({})).toBe("week");
    expect(parsePicksTab({ tab: ["past", "past"] })).toBe("week");
  });

  it("labels the tabs 'Week 6 · 9', 'Best lines · 10' and 'Past weeks · 5'", () => {
    expect(picksTabs({ season_type: "regular", week: 6 }, 9, 5, 10)).toEqual({
      week: "Week 6 · 9",
      best: "Best lines · 10",
      past: "Past weeks · 5",
    });
    expect(picksTabs({ season_type: "postseason", week: 1 }, 2, 0, 0)).toEqual({
      week: "Postseason · 2",
      best: "Best lines · 0",
      past: "Past weeks · 0",
    });
    expect(picksTabs(null, 0, 0, 0).week).toBe("This week · 0");
  });

  it("captions the page", () => {
    expect(picksCaption()).toBe("Model recommendations against the spread · every pick graded automatically");
  });
});

describe("links, legend and footer", () => {
  it("links a tab and a week: /picks, /picks?tab=past, /picks?season=2026&week=1", () => {
    expect(picksHref(null, "week")).toBe("/picks");
    expect(picksHref(null, "past")).toBe("/picks?tab=past");
    expect(picksHref(null, "best")).toBe("/picks?tab=best");
    expect(picksHref({ season: 2026, season_type: "regular", week: 1 }, "week")).toBe("/picks?season=2026&week=1");
    expect(picksHref({ season: 2026, season_type: "postseason", week: 1 }, "past")).toBe(
      "/picks?season=2026&week=1&type=postseason&tab=past",
    );
    expect(picksHref({ season: 2026, season_type: "regular", week: 6 }, "best")).toBe("/picks?season=2026&week=6&tab=best");
  });

  it("prints the legend with the units a win and a loss are worth at the price", () => {
    expect(picksLegend(-110)).toBe(
      "CLV = points gained vs the current line (closing line after kickoff) · Units at −110: win +1.0u, loss −1.1u · Cover tick = break-even 52.4%",
    );
  });

  it("counts the footer from the week's rows and record", () => {
    const rows = weekRows(
      [
        pick({ result: "won", units: 1, game: { id: 1, status: "final", away_points: 27, home_points: 24 } }),
        pick({ game: { id: 2 } }),
      ],
      2.5,
    );
    const strip = weekStrip(
      { wins: 1, losses: 0, pushes: 0, voids: 0, win_pct: 100, units: 1, roi_pct: null, avg_clv: 0.3, live: 0, to_play: 1 },
      [],
    );
    expect(weekFooter(strip, rows)).toBe("2 picks · 1 final · 0 live · 1 to play · avg CLV +0.3");
  });

  it("has an empty record for a season before its first pick", () => {
    expect(seasonStrip(EMPTY_RECORD, 2026, null)).toMatchObject({ record: "0-0", winPct: "—", picks: 0 });
  });
});

describe("past weeks (AC-4)", () => {
  function week(n: number, picks: Pick[], over: Partial<PickWeek["record"]> = {}): PickWeek {
    return {
      season: 2026,
      season_type: "regular",
      week: n,
      record: { wins: 9, losses: 6, pushes: 0, voids: 0, win_pct: 60, units: 2.4, roi_pct: 10, avg_clv: 1.1, live: 0, to_play: 0, ...over },
      picks,
    };
  }
  const past = (over: Partial<Omit<Pick, "game">> = {}) =>
    pick({
      line: -3.5,
      current_spread_home: -5,
      closing_spread_home: -5,
      clv: 1.5,
      clv_so_far: null,
      edge_now: null,
      cover_now: null,
      result: "won",
      units: 1,
      game: { id: 20, status: "final", away_points: 31, home_points: 17, game_date: "2026-10-03", kickoff_at: "2026-10-03T19:30:00Z" },
      ...over,
    });

  it("lists one group per week, header with W-L-P, units and avg CLV, in the order given", () => {
    const groups = pastGroups([week(5, [past()]), week(4, [], { wins: 7, losses: 7, pushes: 1, units: -0.7, avg_clv: 0.6 })]);
    expect(groups.map((g) => g.label)).toEqual(["Week 5", "Week 4"]);
    expect(groups[0]).toMatchObject({ record: "9-6", units: { text: "+2.4u", tone: "pos" }, avgClv: "+1.1", date: "Sat Oct 3", count: 1 });
    expect(groups[1]).toMatchObject({ record: "7-7-1", units: { text: "−0.7u", tone: "neg" }, avgClv: "+0.6" });
  });

  it("gives a pick its line picked at, close, CLV, score and result", () => {
    const [group] = pastGroups([week(5, [past()])]);
    expect(group.rows[0]).toMatchObject({
      bet: "MISS +3.5",
      pickedLine: "+3.5",
      close: "+5",
      clv: { text: "+1.5", tone: "pos" },
      score: "MISS 31, LSU 17",
      result: "covered",
      units: "+1.0u",
    });
  });

  it("marks week 0 and the postseason by name", () => {
    const post = { ...week(1, []), season_type: "postseason" as const };
    expect(pastGroups([post, week(0, [])]).map((g) => g.label)).toEqual(["Postseason", "Week 0"]);
  });

  it("is empty for week 1, which has no earlier week", () => {
    expect(pastGroups([])).toEqual([]);
  });
});

describe("filtered past weeks (TASK-093 AC-3)", () => {
  const graded = (id: number, tier: Pick["tier"], conference = "SEC") =>
    pick({
      tier,
      result: "won",
      units: 1,
      game: { id, status: "final", away: team(9, "A", "A", conference), away_points: 31, home_points: 17 },
    });
  const groups = pastGroups(
    [
      { week: 5, picks: [graded(1, "C"), graded(2, "A"), graded(3, "C", "ACC")] },
      { week: 4, picks: [graded(4, "B")] },
    ].map(({ week, picks }) => ({
      season: 2026,
      season_type: "regular" as const,
      week,
      record: { wins: picks.length, losses: 0, pushes: 0, voids: 0, win_pct: 100, units: 1, roi_pct: 1, avg_clv: 0, live: 0, to_play: 0 },
      picks,
    })),
  );

  it("keeps each week's matching rows and its own total", () => {
    const got = filterGroups(groups, { ...NO_FILTERS, tier: "C" });
    expect(got.map((g) => [g.rows.map((r) => r.id), g.count])).toEqual([
      [[1, 3], 3],
      [[], 1],
    ]);
  });

  it("reads Other against the named conferences it is given", () => {
    const got = filterGroups(groups, { ...NO_FILTERS, conference: "Other" }, ["SEC"]);
    expect(got[0].rows.map((r) => r.id)).toEqual([3]);
  });

  it("gives a past row the fields the filters read", () => {
    expect(groups[0].rows[0]).toMatchObject({ fav: "dog", venue: "away", conference: "SEC" });
  });
});
