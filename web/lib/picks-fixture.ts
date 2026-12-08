import type { components } from "./api-types";

// Builders for a `/picks` response (TASK-086): a pick of the Ole Miss at LSU game, overridden by
// the test, and the teams around it. Shared by lib/picks.test.ts and the Picks components' tests.

export type Pick = components["schemas"]["PickOut"];
export type PickWeek = components["schemas"]["PicksWeekOut"];
export type Team = components["schemas"]["SlateTeamOut"];

export function team(id: number, abbreviation: string, school: string, conference: string | null = "SEC"): Team {
  return { id, school, abbreviation, color: null, logo_url: null, division: "fbs", conference, rank: null };
}

export const MISS = team(1, "MISS", "Ole Miss");
export const LSU = team(2, "LSU", "LSU");
export const OSU = team(3, "OSU", "Ohio State", "Big Ten");
export const PUR = team(4, "PUR", "Purdue", "Big Ten");

export function pick(over: Partial<Omit<Pick, "game">> & { game?: Partial<Pick["game"]> } = {}): Pick {
  const { game, ...rest } = over;
  return {
    game: {
      id: 10,
      kickoff_at: "2026-10-10T19:30:00Z", // Sat 3:30 PM ET
      game_date: "2026-10-10",
      status: "scheduled",
      neutral_site: false,
      away: MISS,
      home: LSU,
      away_points: null,
      home_points: null,
      period: null,
      clock: null,
      ...game,
    },
    side: "away",
    tier: "B",
    line: -2.5, // spread_home: LSU −2.5, so MISS +2.5
    price: -110,
    picked_at: "2026-10-04T10:10:00Z", // Sun 6:10 AM ET
    current_spread_home: -3.5,
    closing_spread_home: null,
    clv: null,
    clv_so_far: -1.0,
    edge_at_pick: 3.9,
    cover_at_pick: 0.6,
    edge_now: 4.9,
    cover_now: 0.62,
    result: "pending",
    units: null,
    ...rest,
  };
}
