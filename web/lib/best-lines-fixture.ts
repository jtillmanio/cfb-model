import type { BestLine, BestLines, BestQuote } from "./best-lines";
import type { Team } from "./picks-fixture";
import { team } from "./picks-fixture";

// Builders for a `best_lines` block (TASK-087, TASK-085's `BestLinesOut`): the week-6 fixture's
// Thursday 10 PM rows, as the API ranks them. Shared by lib/best-lines.test.ts and the Best lines
// board's tests.

export const TEX = team(10, "TEX", "Texas", "SEC");
export const OU = team(11, "OU", "Oklahoma", "SEC");
export const MISS = team(1, "MISS", "Ole Miss");
export const LSU = team(2, "LSU", "LSU");
export const IOWA = team(12, "IOWA", "Iowa", "Big Ten");
export const WIS = team(13, "WIS", "Wisconsin", "Big Ten");
export const UK = team(14, "UK", "Kentucky");
export const UGA = team(15, "UGA", "Georgia");
export const ND = team(16, "ND", "Notre Dame", null);
export const STAN = team(17, "STAN", "Stanford", "ACC");

export function quote(over: Partial<BestQuote> & { spread_home: number }): BestQuote {
  return { cover_prob: 0.55, edge: 2, qualifies: false, side: "home", tier: null, ...over };
}

export function line(
  rank: number,
  over: Partial<Omit<BestLine, "rank" | "away" | "home">> & { away: Team; home: Team },
): BestLine {
  return {
    best: "market",
    contest: null,
    game_date: "2026-10-10",
    game_id: 100 + rank,
    kickoff_at: "2026-10-10T19:30:00Z", // Sat 3:30 PM ET
    market: null,
    neutral_site: false,
    rank,
    ...over,
  };
}

/** The fixture's best lines at Thu 10 PM: OU first on the contest's +7, Ole Miss better on the market. */
export function bestLines(over: Partial<BestLines> = {}): BestLines {
  return {
    contest: { id: 7, name: "Splash work league" },
    min_edge_pts: 2.5,
    rows: [
      line(1, {
        away: TEX,
        home: OU,
        neutral_site: true,
        best: "contest",
        kickoff_at: "2026-10-10T23:30:00Z", // Sat 7:30 PM ET
        contest: quote({ spread_home: 7, cover_prob: 0.64, edge: 5.7, qualifies: true, tier: "A" }),
        market: quote({ spread_home: 6, cover_prob: 0.63, edge: 5.2, qualifies: true, tier: "A" }),
      }),
      line(2, {
        away: MISS,
        home: LSU,
        best: "market",
        contest: quote({ spread_home: -3, side: "away", cover_prob: 0.61, edge: 4.4, qualifies: true, tier: "B" }),
        market: quote({ spread_home: -3.5, side: "away", cover_prob: 0.62, edge: 4.9, qualifies: true, tier: "B" }),
      }),
      line(3, {
        away: ND,
        home: STAN,
        best: "market",
        contest: quote({ spread_home: 17.5, side: "away", cover_prob: 0.55, edge: 2.4 }),
        market: quote({ spread_home: 17, side: "away", cover_prob: 0.56, edge: 2.9, qualifies: true, tier: "C" }),
      }),
      line(4, {
        away: IOWA,
        home: WIS,
        best: "market",
        market: quote({ spread_home: -1.5, side: "away", cover_prob: 0.55, edge: 2.7, qualifies: true, tier: "C" }),
      }),
      line(5, {
        away: UK,
        home: UGA,
        best: "market",
        market: quote({ spread_home: -21, side: "away", cover_prob: 0.53, edge: 1.2 }),
      }),
    ],
    ...over,
  };
}
