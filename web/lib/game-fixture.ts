import type { Game } from "./game";

// The six Game Detail instances of the seeded fixture at the slate's time (Sat 2026-10-10 2:15 PM
// ET), as `GET /api/py/games/{id}` served them (TASK-091), for unit and component tests. TASK-092's
// panels (drivers, distribution, units) are left empty here; its own tests bring them.

export const SHELL: Game["shell"] = {
  season: 2026,
  season_type: "regular",
  week: 6,
  model: {
    name: "power",
    version: "v1.0"
  },
  record: {
    wins: 32,
    losses: 24,
    pushes: 1,
    win_pct: 57.142857142857146,
    units: 5.6,
    avg_clv: 0.7846153846153846
  },
  record_label: "live",
  lines_updated_at: "2026-10-10T13:00:00Z",
  stale: false,
  picks: 9,
  next_season: null,
  next_week: null,
  calibrated: false,
  calibration_bin: {
    low: 0.625,
    high: 0.65,
    count: 520,
    predicted: 0.625,
    hit_rate: 0.589
  }
};

export const TEX_OU: Game = {
  id: 9,
  season: 2026,
  season_type: "regular",
  week: 6,
  kickoff_at: "2026-10-10T23:30:00Z",
  game_date: "2026-10-10",
  status: "scheduled",
  neutral_site: true,
  venue: {
    name: "Cotton Bowl",
    city: "Dallas",
    state: "TX"
  },
  away: {
    id: 2,
    school: "Texas",
    abbreviation: "TEX",
    color: "#BF5700",
    logo_url: null,
    division: "fbs",
    conference: "SEC",
    rank: 2,
    wins: 0,
    losses: 0
  },
  home: {
    id: 4,
    school: "Oklahoma",
    abbreviation: "OU",
    color: "#841617",
    logo_url: null,
    division: "fbs",
    conference: "SEC",
    rank: 4,
    wins: 0,
    losses: 0
  },
  away_points: null,
  home_points: null,
  period: null,
  clock: null,
  cover: null,
  past_season: false,
  frozen_at: null,
  market: {
    opening_spread_home: 7,
    current_spread_home: 6.5,
    closing_spread_home: null,
    snapshots: [
      {
        captured_at: "2026-10-04T10:00:00Z",
        spread_home: 7
      },
      {
        captured_at: "2026-10-05T13:40:00Z",
        spread_home: 6.5
      },
      {
        captured_at: "2026-10-06T16:00:00Z",
        spread_home: 6.5
      },
      {
        captured_at: "2026-10-09T01:02:00Z",
        spread_home: 6
      },
      {
        captured_at: "2026-10-10T13:00:00Z",
        spread_home: 6.5
      }
    ]
  },
  model: {
    pred_margin: -1.3,
    home_win_prob: 0.46,
    margin_sd: 13.8,
    edge: 5.2,
    side: "home",
    cover_prob: 0.6468431880671071,
    tier: "A",
    run_id: 9
  },
  pick: {
    side: "home",
    line: 6.5,
    price: -110,
    edge: 5.2,
    cover_prob: 0.6468,
    tier: "A",
    picked_at: "2026-10-05T13:40:00Z",
    result: "pending",
    units: null,
    clv: null,
    clv_so_far: 0
  },
  rules: {
    min_edge_pts: 2.5,
    min_prob: 0.55,
    tiers: {
      A: 5,
      B: 3.5,
      C: 2.5
    }
  },
  predictions: [
    {
      run_id: 9,
      run_type: "scheduled",
      week: 6,
      made_at: "2026-10-04T10:00:00Z",
      pred_margin: -1.3,
      home_win_prob: 0.46,
      margin_sd: 13.8,
      shown: true
    }
  ],
  picks: [
    {
      made_at: "2026-10-05T13:40:00Z",
      kind: "pick",
      side: "home",
      tier: "A",
      line: 6.5,
      price: -110,
      edge: 5.2,
      cover_prob: 0.6468,
      current: true
    }
  ],
  drivers: [],
  distribution: null,
  units: [],
  shell: SHELL,
};

export const PUR_OSU: Game = {
  id: 2,
  season: 2026,
  season_type: "regular",
  week: 6,
  kickoff_at: "2026-10-10T16:00:00Z",
  game_date: "2026-10-10",
  status: "in_progress",
  neutral_site: false,
  venue: null,
  away: {
    id: 11,
    school: "Purdue",
    abbreviation: "PUR",
    color: "#CEB888",
    logo_url: null,
    division: "fbs",
    conference: "Big Ten",
    rank: 64,
    wins: 1,
    losses: 1
  },
  home: {
    id: 1,
    school: "Ohio State",
    abbreviation: "OSU",
    color: "#BB0000",
    logo_url: null,
    division: "fbs",
    conference: "Big Ten",
    rank: 1,
    wins: 0,
    losses: 0
  },
  away_points: 3,
  home_points: 24,
  period: 3,
  clock: "09:12",
  cover: null,
  past_season: false,
  frozen_at: "2026-10-10T16:00:00Z",
  market: {
    opening_spread_home: -28,
    current_spread_home: -27.5,
    closing_spread_home: -27.5,
    snapshots: [
      {
        captured_at: "2026-10-04T10:00:00Z",
        spread_home: -28
      },
      {
        captured_at: "2026-10-09T01:02:00Z",
        spread_home: -27.5
      }
    ]
  },
  model: {
    pred_margin: 31.2,
    home_win_prob: 0.99,
    margin_sd: 13.8,
    edge: 3.6999999999999993,
    side: "home",
    cover_prob: 0.6056949625098541,
    tier: "B",
    run_id: 9
  },
  pick: {
    side: "home",
    line: -27.5,
    price: -110,
    edge: 3.7,
    cover_prob: 0.6057,
    tier: "B",
    picked_at: "2026-10-09T01:02:00Z",
    result: "pending",
    units: null,
    clv: 0,
    clv_so_far: 0
  },
  rules: {
    min_edge_pts: 2.5,
    min_prob: 0.55,
    tiers: {
      A: 5,
      B: 3.5,
      C: 2.5
    }
  },
  predictions: [
    {
      run_id: 9,
      run_type: "scheduled",
      week: 6,
      made_at: "2026-10-04T10:00:00Z",
      pred_margin: 31.2,
      home_win_prob: 0.99,
      margin_sd: 13.8,
      shown: true
    }
  ],
  picks: [
    {
      made_at: "2026-10-09T01:02:00Z",
      kind: "pick",
      side: "home",
      tier: "B",
      line: -27.5,
      price: -110,
      edge: 3.7,
      cover_prob: 0.6057,
      current: true
    }
  ],
  drivers: [],
  distribution: null,
  units: [],
  shell: SHELL,
};

export const UNLV_BSU: Game = {
  id: 1,
  season: 2026,
  season_type: "regular",
  week: 6,
  kickoff_at: "2026-10-10T00:00:00Z",
  game_date: "2026-10-09",
  status: "final",
  neutral_site: false,
  venue: null,
  away: {
    id: 20,
    school: "UNLV",
    abbreviation: "UNLV",
    color: "#CF0A2C",
    logo_url: null,
    division: "fbs",
    conference: "Mountain West",
    rank: 49,
    wins: 0,
    losses: 1
  },
  home: {
    id: 21,
    school: "Boise State",
    abbreviation: "BSU",
    color: "#0033A0",
    logo_url: null,
    division: "fbs",
    conference: "Pac-12",
    rank: 18,
    wins: 0,
    losses: 1
  },
  away_points: 24,
  home_points: 31,
  period: null,
  clock: null,
  cover: "away",
  past_season: false,
  frozen_at: "2026-10-10T00:00:00Z",
  market: {
    opening_spread_home: -9.5,
    current_spread_home: -10,
    closing_spread_home: -10,
    snapshots: [
      {
        captured_at: "2026-10-04T10:00:00Z",
        spread_home: -9.5
      },
      {
        captured_at: "2026-10-09T01:02:00Z",
        spread_home: -10
      }
    ]
  },
  model: {
    pred_margin: 9.1,
    home_win_prob: 0.74,
    margin_sd: 13.8,
    edge: -0.9000000000000004,
    side: "away",
    cover_prob: 0.5259995428259152,
    tier: null,
    run_id: 9
  },
  pick: null,
  rules: {
    min_edge_pts: 2.5,
    min_prob: 0.55,
    tiers: {
      A: 5,
      B: 3.5,
      C: 2.5
    }
  },
  predictions: [
    {
      run_id: 9,
      run_type: "scheduled",
      week: 6,
      made_at: "2026-10-04T10:00:00Z",
      pred_margin: 9.1,
      home_win_prob: 0.74,
      margin_sd: 13.8,
      shown: true
    }
  ],
  picks: [],
  drivers: [],
  distribution: null,
  units: [],
  shell: SHELL,
};

export const FUR_CLEM: Game = {
  id: 4,
  season: 2026,
  season_type: "regular",
  week: 6,
  kickoff_at: "2026-10-10T16:00:00Z",
  game_date: "2026-10-10",
  status: "scheduled",
  neutral_site: false,
  venue: null,
  away: {
    id: 24,
    school: "Furman",
    abbreviation: "FUR",
    color: "#582C83",
    logo_url: null,
    division: "fcs",
    conference: "SoCon",
    rank: null,
    wins: 0,
    losses: 0
  },
  home: {
    id: 25,
    school: "Clemson",
    abbreviation: "CLEM",
    color: "#F56600",
    logo_url: null,
    division: "fbs",
    conference: "ACC",
    rank: 12,
    wins: 4,
    losses: 0
  },
  away_points: null,
  home_points: null,
  period: null,
  clock: null,
  cover: null,
  past_season: false,
  frozen_at: "2026-10-10T16:00:00Z",
  market: {
    opening_spread_home: null,
    current_spread_home: null,
    closing_spread_home: null,
    snapshots: []
  },
  model: {
    pred_margin: 34,
    home_win_prob: 0.99,
    margin_sd: 13.8,
    edge: null,
    side: null,
    cover_prob: null,
    tier: null,
    run_id: 9
  },
  pick: null,
  rules: {
    min_edge_pts: 2.5,
    min_prob: 0.55,
    tiers: {
      A: 5,
      B: 3.5,
      C: 2.5
    }
  },
  predictions: [
    {
      run_id: 9,
      run_type: "scheduled",
      week: 6,
      made_at: "2026-10-04T10:00:00Z",
      pred_margin: 34,
      home_win_prob: 0.99,
      margin_sd: 13.8,
      shown: true
    }
  ],
  picks: [],
  drivers: [],
  distribution: null,
  units: [],
  shell: SHELL,
};

export const MICH_NW: Game = {
  id: 7,
  season: 2026,
  season_type: "regular",
  week: 6,
  kickoff_at: "2026-10-10T19:30:00Z",
  game_date: "2026-10-10",
  status: "scheduled",
  neutral_site: false,
  venue: null,
  away: {
    id: 26,
    school: "Michigan",
    abbreviation: "MICH",
    color: "#00274C",
    logo_url: null,
    division: "fbs",
    conference: "Big Ten",
    rank: 11,
    wins: 1,
    losses: 1
  },
  home: {
    id: 27,
    school: "Northwestern",
    abbreviation: "NW",
    color: "#4E2A84",
    logo_url: null,
    division: "fbs",
    conference: "Big Ten",
    rank: 45,
    wins: 0,
    losses: 0
  },
  away_points: null,
  home_points: null,
  period: null,
  clock: null,
  cover: null,
  past_season: false,
  frozen_at: null,
  market: {
    opening_spread_home: 9,
    current_spread_home: 9,
    closing_spread_home: null,
    snapshots: [
      {
        captured_at: "2026-10-04T10:00:00Z",
        spread_home: 9
      },
      {
        captured_at: "2026-10-09T01:02:00Z",
        spread_home: 9
      }
    ]
  },
  model: {
    pred_margin: -8.4,
    home_win_prob: 0.28,
    margin_sd: 13.8,
    edge: 0.5999999999999996,
    side: "home",
    cover_prob: 0.5173398532753887,
    tier: null,
    run_id: 9
  },
  pick: null,
  rules: {
    min_edge_pts: 2.5,
    min_prob: 0.55,
    tiers: {
      A: 5,
      B: 3.5,
      C: 2.5
    }
  },
  predictions: [
    {
      run_id: 9,
      run_type: "scheduled",
      week: 6,
      made_at: "2026-10-04T10:00:00Z",
      pred_margin: -8.4,
      home_win_prob: 0.28,
      margin_sd: 13.8,
      shown: true
    }
  ],
  picks: [],
  drivers: [],
  distribution: null,
  units: [],
  shell: SHELL,
};

export const NCST_MSU: Game = {
  id: 71,
  season: 2026,
  season_type: "regular",
  week: 6,
  kickoff_at: "2026-10-10T19:30:00Z",
  game_date: "2026-10-10",
  status: "scheduled",
  neutral_site: false,
  venue: null,
  away: {
    id: 41,
    school: "NC State",
    abbreviation: "NCST",
    color: "#CC0000",
    logo_url: null,
    division: "fbs",
    conference: "ACC",
    rank: 66,
    wins: 3,
    losses: 1
  },
  home: {
    id: 65,
    school: "Michigan State",
    abbreviation: "MSU",
    color: "#18453B",
    logo_url: null,
    division: "fbs",
    conference: "Big Ten",
    rank: 113,
    wins: 0,
    losses: 0
  },
  away_points: null,
  home_points: null,
  period: null,
  clock: null,
  cover: null,
  past_season: false,
  frozen_at: null,
  market: {
    opening_spread_home: 10,
    current_spread_home: 10,
    closing_spread_home: null,
    snapshots: [
      {
        captured_at: "2026-10-04T10:00:00Z",
        spread_home: 10
      },
      {
        captured_at: "2026-10-04T16:02:00Z",
        spread_home: 10
      },
      {
        captured_at: "2026-10-04T22:02:00Z",
        spread_home: 9.5
      },
      {
        captured_at: "2026-10-05T04:02:00Z",
        spread_home: 8.5
      },
      {
        captured_at: "2026-10-05T10:02:00Z",
        spread_home: 8
      },
      {
        captured_at: "2026-10-05T16:02:00Z",
        spread_home: 7
      },
      {
        captured_at: "2026-10-05T22:02:00Z",
        spread_home: 7
      },
      {
        captured_at: "2026-10-06T04:02:00Z",
        spread_home: 6.5
      },
      {
        captured_at: "2026-10-06T10:02:00Z",
        spread_home: 5.5
      },
      {
        captured_at: "2026-10-06T16:02:00Z",
        spread_home: 5.5
      },
      {
        captured_at: "2026-10-06T22:02:00Z",
        spread_home: 6.5
      },
      {
        captured_at: "2026-10-07T04:02:00Z",
        spread_home: 7.5
      },
      {
        captured_at: "2026-10-07T10:02:00Z",
        spread_home: 8
      },
      {
        captured_at: "2026-10-07T16:02:00Z",
        spread_home: 8.5
      },
      {
        captured_at: "2026-10-07T22:02:00Z",
        spread_home: 8.5
      },
      {
        captured_at: "2026-10-08T04:02:00Z",
        spread_home: 9
      },
      {
        captured_at: "2026-10-08T10:02:00Z",
        spread_home: 9.5
      },
      {
        captured_at: "2026-10-08T16:02:00Z",
        spread_home: 9.5
      },
      {
        captured_at: "2026-10-08T22:02:00Z",
        spread_home: 10
      },
      {
        captured_at: "2026-10-09T01:02:00Z",
        spread_home: 10
      }
    ]
  },
  model: {
    pred_margin: -10.6,
    home_win_prob: 0.22,
    margin_sd: 13.8,
    edge: -0.5999999999999996,
    side: "away",
    cover_prob: 0.5173398532753887,
    tier: null,
    run_id: 9
  },
  pick: null,
  rules: {
    min_edge_pts: 2.5,
    min_prob: 0.55,
    tiers: {
      A: 5,
      B: 3.5,
      C: 2.5
    }
  },
  predictions: [
    {
      run_id: 9,
      run_type: "scheduled",
      week: 6,
      made_at: "2026-10-04T10:00:00Z",
      pred_margin: -10.6,
      home_win_prob: 0.22,
      margin_sd: 13.8,
      shown: true
    }
  ],
  picks: [
    {
      made_at: "2026-10-05T10:10:00Z",
      kind: "pick",
      side: "away",
      tier: "C",
      line: 8,
      price: -110,
      edge: -2.6,
      cover_prob: 0.5747,
      current: false
    },
    {
      made_at: "2026-10-05T16:10:00Z",
      kind: "pick",
      side: "away",
      tier: "B",
      line: 7,
      price: -110,
      edge: -3.6,
      cover_prob: 0.6029,
      current: false
    },
    {
      made_at: "2026-10-06T10:10:00Z",
      kind: "pick",
      side: "away",
      tier: "A",
      line: 5.5,
      price: -110,
      edge: -5.1,
      cover_prob: 0.6441,
      current: false
    },
    {
      made_at: "2026-10-06T22:10:00Z",
      kind: "pick",
      side: "away",
      tier: "B",
      line: 6.5,
      price: -110,
      edge: -4.1,
      cover_prob: 0.6168,
      current: false
    },
    {
      made_at: "2026-10-07T04:10:00Z",
      kind: "pick",
      side: "away",
      tier: "C",
      line: 7.5,
      price: -110,
      edge: -3.1,
      cover_prob: 0.5889,
      current: false
    },
    {
      made_at: "2026-10-07T16:10:00Z",
      kind: "pass",
      side: null,
      tier: null,
      line: 8.5,
      price: -110,
      edge: -2.1,
      cover_prob: 0.5605,
      current: false
    }
  ],
  drivers: [],
  distribution: null,
  units: [],
  shell: SHELL,
};
