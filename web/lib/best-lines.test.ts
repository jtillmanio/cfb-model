import { describe, expect, it } from "vitest";

import {
  bannerText,
  bestRows,
  emptyKind,
  hiddenSchools,
  shortContestName,
  sourceChips,
  splitAtThreshold,
} from "./best-lines";
import { bestLines, line, quote, MISS, LSU, TEX, OU } from "./best-lines-fixture";

// Best lines (TASK-087 AC-1 to AC-3): rows from the response, the source chips' re-ranking and the
// threshold line. The numbers are the response's; the tests only check what the page does with them.

describe("shortContestName", () => {
  it("is the contest name's first word", () => {
    expect(shortContestName("Splash work league")).toBe("Splash");
    expect(shortContestName("Office")).toBe("Office");
    expect(shortContestName("  ")).toBe("Contest");
  });
});

describe("sourceChips", () => {
  it("is the contest plus Market, then the contest alone", () => {
    const chips = sourceChips(bestLines().contest);
    expect(chips).toEqual([
      { value: "both", label: "Splash + Market" },
      { value: "contest", label: "Splash only" },
    ]);
  });
  it("has no chips with no contest", () => {
    expect(sourceChips(null)).toEqual([]);
  });
});

describe("bestRows, contest + Market (AC-1)", () => {
  const rows = bestRows(bestLines(), "both");

  it("keeps the response's order, one row per game, ranked from 1", () => {
    expect(rows.map((r) => r.bet)).toEqual(["OU +7", "MISS +3.5", "ND −17", "IOWA +1.5", "UK +21"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it("tags row 1 with the contest and shows the market's line and cover beside it", () => {
    const [first] = rows;
    expect(first.source).toBe("contest");
    expect(first.sourceLabel).toBe("Splash");
    expect(first.cover.text).toBe("64%");
    expect(first.edge).toEqual({ text: "+5.7 OU", qualifies: true });
    expect(first.tier).toBe("A");
    // The fixture's market line at Thu 10 PM is OU +6 (the Thursday pull), not the design's +6.5.
    expect(first.other).toEqual({ text: "Market OU +6", cover: "63%", note: null });
  });

  it("writes the game as the picked team's opponent, neutral site included, with the kickoff", () => {
    expect(rows[0].game).toBe("vs Texas · N");
    expect(rows[0].kickoff).toBe("Sat 7:30 PM");
    expect(rows[1].game).toBe("@ LSU");
    expect(rows[0].href).toBe("/games/101");
  });

  it("tags a market row and says the contest can't take it; its other source is the contest's line", () => {
    const miss = rows[1];
    expect(miss.source).toBe("market");
    expect(miss.sourceLabel).toBe("Market");
    expect(miss.notInContest).toBe("Not in Splash");
    expect(miss.other).toEqual({ text: "Splash MISS +3", cover: "61%", note: null });
  });

  it("shows a game with one line and no other source as such", () => {
    expect(rows[3].other).toBeNull();
    expect(rows[3].source).toBe("market");
  });
});

describe("bestRows, contest only (AC-3)", () => {
  const best = bestLines();
  const rows = bestRows(best, "contest");

  it("leaves exactly the games with a contest line, each at its contest line, re-ranked", () => {
    expect(rows.map((r) => r.bet)).toEqual(["OU +7", "MISS +3", "ND −17.5"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(rows.every((r) => r.source === "contest")).toBe(true);
  });

  it("puts Ole Miss at MISS +3 (61%) with the market's better line beside it", () => {
    const miss = rows[1];
    expect(miss.cover.text).toBe("61%");
    expect(miss.other).toEqual({ text: "Market MISS +3.5", cover: "62%", note: "better, not in contest" });
  });

  it("notes a better market line only when its cover is higher", () => {
    expect(rows[0].other?.note).toBeNull(); // OU: market 63% < contest 64%
    expect(rows[2].other?.note).toBe("better, not in contest"); // ND: market 56% > contest 55%
  });

  it("re-ranks by cover % when a contest quote outranks the response's order", () => {
    const flipped = bestLines({
      rows: [
        line(1, {
          away: MISS,
          home: LSU,
          best: "market",
          market: quote({ spread_home: -3.5, side: "away", cover_prob: 0.7, edge: 6 }),
          contest: quote({ spread_home: -3, side: "away", cover_prob: 0.55, edge: 3 }),
        }),
        line(2, {
          away: TEX,
          home: OU,
          best: "contest",
          contest: quote({ spread_home: 7, cover_prob: 0.6, edge: 4 }),
          market: quote({ spread_home: 6, cover_prob: 0.58, edge: 3.5 }),
        }),
      ],
    });
    expect(bestRows(flipped, "both").map((r) => r.bet)).toEqual(["MISS +3.5", "OU +7"]);
    expect(bestRows(flipped, "contest").map((r) => r.bet)).toEqual(["OU +7", "MISS +3"]);
  });

  it("breaks a cover tie by edge, then by the response's order", () => {
    const tied = bestLines({
      rows: [
        line(1, { away: MISS, home: LSU, contest: quote({ spread_home: -3, side: "away", cover_prob: 0.6, edge: 3 }) }),
        line(2, { away: TEX, home: OU, contest: quote({ spread_home: 7, cover_prob: 0.6, edge: 4 }) }),
        line(3, { away: TEX, home: OU, contest: quote({ spread_home: 8, cover_prob: 0.6, edge: 4 }) }),
      ],
    });
    expect(bestRows(tied, "contest").map((r) => r.bet)).toEqual(["OU +7", "OU +8", "MISS +3"]);
  });

  it("lists the market-only games' picked schools as hidden", () => {
    expect(hiddenSchools(best, "contest")).toEqual(["Iowa", "Kentucky"]);
    expect(hiddenSchools(best, "both")).toEqual([]);
  });
});

describe("bestRows with no model or no contest", () => {
  it("writes a quote with no side as the line and puts it last with no cover", () => {
    const best = bestLines({
      rows: [
        line(1, { away: MISS, home: LSU, market: quote({ spread_home: -3.5, side: null, cover_prob: null, edge: null }) }),
        line(2, { away: TEX, home: OU, market: quote({ spread_home: 6, cover_prob: 0.6, edge: 3, qualifies: true, tier: "B" }) }),
      ],
    });
    const rows = bestRows(best, "both");
    expect(rows.map((r) => r.rank)).toEqual([1, 2]);
    expect(rows[0].bet).toBe("LSU −3.5");
    expect(rows[0].cover.text).toBe("—");
    expect(rows[0].edge).toEqual({ text: "—", qualifies: false });
    expect(rows[0].tier).toBeNull();
  });

  it("with no contest, every row is Market and carries no 'not in' note", () => {
    const best = bestLines({
      contest: null,
      rows: bestLines().rows.map((r) => ({ ...r, best: "market" as const, contest: null })),
    });
    const rows = bestRows(best, "both");
    expect(rows.every((r) => r.source === "market" && r.notInContest === null)).toBe(true);
    expect(rows[0].sourceLabel).toBe("Market");
  });
});

describe("splitAtThreshold (AC-2)", () => {
  it("puts the rows that clear the rules above the line and the rest below, ranks kept", () => {
    const rows = bestRows(bestLines(), "both");
    const split = splitAtThreshold(rows, 2.5);
    expect(split.line).toBe(true);
    expect(split.above.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(split.below.map((r) => r.rank)).toEqual([5]);
  });

  it("draws no line when the response has no threshold", () => {
    const rows = bestRows(bestLines(), "both");
    const split = splitAtThreshold(rows, null);
    expect(split.line).toBe(false);
    expect(split.above).toHaveLength(5);
    expect(split.below).toEqual([]);
  });
});

describe("emptyKind (AC-4)", () => {
  it("is noLines with nothing to rank, bestEmpty when nothing clears, else none", () => {
    const rows = bestRows(bestLines(), "both");
    expect(emptyKind([], 2.5)).toBe("noLines");
    expect(emptyKind(rows.filter((r) => !r.edge.qualifies), 2.5)).toBe("bestEmpty");
    expect(emptyKind(rows, 2.5)).toBeNull();
    expect(emptyKind(rows.filter((r) => !r.edge.qualifies), null)).toBeNull();
  });
});

describe("bannerText (AC-5)", () => {
  it("quotes the response's bin as predicted and hit", () => {
    expect(bannerText({ low: 0.6, high: 0.65, count: 120, predicted: 0.625, hit_rate: 0.589 })).toBe(
      "In the backtest: 62.5% predicted, 58.9% hit.",
    );
  });
  it("says so without numbers when the response has no bin", () => {
    expect(bannerText(null)).toBe("The backtest has no calibration bin for this version yet.");
    expect(bannerText({ low: 0.6, high: null, count: 0, predicted: null, hit_rate: null })).toBe(
      "The backtest has no calibration bin for this version yet.",
    );
  });
});
