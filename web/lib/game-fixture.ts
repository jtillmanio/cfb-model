import type { Game } from "./game";

// The six Game Detail instances of the seeded fixture at the slate's time (Sat 2026-10-10 2:15 PM
// ET), as `GET /api/py/games/{id}` served them (TASK-091, TASK-092), for unit and component tests.
// `drivers`, `distribution` and `units` are as the seeded DB serves them: only Texas vs Oklahoma has
// stored drivers there (the other games' predictions carry none), and a distribution's `points` are
// computed by `marginPoints` below the way the API does (whole-number margins over the centre ±4σ,
// `Φ((m + ½ − c) / σ) − Φ((m − ½ − c) / σ)`) instead of listing a hundred rows a game.

/** The error function (Abramowitz and Stegun 7.1.26, |error| < 1.5e-7). */
function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const y = 1 - poly * Math.exp(-x * x);
  return x < 0 ? -y : y;
}

function normalCdf(x: number, mean: number, sd: number): number {
  return 0.5 * (1 + erf((x - mean) / (sd * Math.SQRT2)));
}

export function marginPoints(center: number, sd: number): { margin: number; prob: number }[] {
  const low = Math.floor(center - 4 * sd);
  const high = Math.ceil(center + 4 * sd);
  const points: { margin: number; prob: number }[] = [];
  for (let margin = low; margin <= high; margin++) {
    points.push({ margin, prob: normalCdf(margin + 0.5, center, sd) - normalCdf(margin - 0.5, center, sd) });
  }
  return points;
}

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
    losses: 0,
    ats_wins: 0,
    ats_losses: 0,
    ats_pushes: 0,
    form: []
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
    losses: 0,
    ats_wins: 0,
    ats_losses: 0,
    ats_pushes: 0,
    form: []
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
  drivers: [
    {
      label: "Home field",
      points: 0,
      kind: "home_field",
      input: null,
      input_label: null,
      offense: null,
      defense: null,
      offense_team_id: null,
      defense_team_id: null
    },
    {
      label: "Pass EPA/play: home offense vs away defense",
      points: 1.6,
      kind: "unit",
      input: "pass_epa_per_play",
      input_label: "Pass EPA/play",
      offense: "home",
      defense: "away",
      offense_team_id: 4,
      defense_team_id: 2
    },
    {
      label: "Pass EPA/play: away offense vs home defense",
      points: -3.8,
      kind: "unit",
      input: "pass_epa_per_play",
      input_label: "Pass EPA/play",
      offense: "away",
      defense: "home",
      offense_team_id: 2,
      defense_team_id: 4
    },
    {
      label: "Rush EPA/play: home offense vs away defense",
      points: 2.4,
      kind: "unit",
      input: "rush_epa_per_play",
      input_label: "Rush EPA/play",
      offense: "home",
      defense: "away",
      offense_team_id: 4,
      defense_team_id: 2
    },
    {
      label: "Rush EPA/play: away offense vs home defense",
      points: -0.9,
      kind: "unit",
      input: "rush_epa_per_play",
      input_label: "Rush EPA/play",
      offense: "away",
      defense: "home",
      offense_team_id: 2,
      defense_team_id: 4
    },
    {
      label: "Success rate: home offense vs away defense",
      points: -0.4,
      kind: "unit",
      input: "success_rate",
      input_label: "Success rate",
      offense: "home",
      defense: "away",
      offense_team_id: 4,
      defense_team_id: 2
    },
    {
      label: "Success rate: away offense vs home defense",
      points: -0.2,
      kind: "unit",
      input: "success_rate",
      input_label: "Success rate",
      offense: "away",
      defense: "home",
      offense_team_id: 2,
      defense_team_id: 4
    }
  ],
  distribution: {
    kind: "normal",
    sd: 13.8,
    center: -1.3,
    outcomes: {
      spread_home: 6.5,
      favorite: "away",
      underdog_wins: 0.462473991152599,
      favorite_wins_without_covering: 0.18436919691450804,
      favorite_covers: 0.3531568119328929,
      push: 0
    },
    points: marginPoints(-1.3, 13.8),
  },
  units: [
    {
      input: "rush_epa_per_play",
      label: "Rush EPA/play",
      home: {
        offense: 4.3,
        offense_pct: 96.9,
        defense: 4,
        defense_pct: 97.8
      },
      away: {
        offense: 6.8,
        offense_pct: 99.6,
        defense: 3.4,
        defense_pct: 94.7
      }
    },
    {
      input: "pass_epa_per_play",
      label: "Pass EPA/play",
      home: {
        offense: 4.9,
        offense_pct: 97.8,
        defense: 5.6,
        defense_pct: 98.7
      },
      away: {
        offense: 4.7,
        offense_pct: 96.9,
        defense: 3.8,
        defense_pct: 96.1
      }
    },
    {
      input: "success_rate",
      label: "Success rate",
      home: {
        offense: 3.4,
        offense_pct: 95.2,
        defense: 2.2,
        defense_pct: 86
      },
      away: {
        offense: 4.5,
        offense_pct: 98.7,
        defense: 2.7,
        defense_pct: 89.5
      }
    }
  ],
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
    losses: 1,
    ats_wins: 0,
    ats_losses: 2,
    ats_pushes: 0,
    form: [
      { season_type: "regular", week: 1, result: "missed" },
      { season_type: "regular", week: 4, result: "missed" },
    ]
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
    losses: 0,
    ats_wins: 0,
    ats_losses: 0,
    ats_pushes: 0,
    form: []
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
  distribution: {
    kind: "normal",
    sd: 13.8,
    center: 31.2,
    outcomes: {
      spread_home: -27.5,
      favorite: "home",
      underdog_wins: 0.011883667630696315,
      favorite_wins_without_covering: 0.3824213698594496,
      favorite_covers: 0.6056949625098541,
      push: 0
    },
    points: marginPoints(31.2, 13.8),
  },
  units: [
    {
      input: "rush_epa_per_play",
      label: "Rush EPA/play",
      home: {
        offense: 3.6,
        offense_pct: 93.4,
        defense: 3.9,
        defense_pct: 96.9
      },
      away: {
        offense: 0.6,
        offense_pct: 63.6,
        defense: 0.3,
        defense_pct: 55.7
      }
    },
    {
      input: "pass_epa_per_play",
      label: "Pass EPA/play",
      home: {
        offense: 4.3,
        offense_pct: 94.7,
        defense: 5.7,
        defense_pct: 99.6
      },
      away: {
        offense: -0.6,
        offense_pct: 42.1,
        defense: 1.1,
        defense_pct: 67.1
      }
    },
    {
      input: "success_rate",
      label: "Success rate",
      home: {
        offense: 6.2,
        offense_pct: 99.6,
        defense: 3.7,
        defense_pct: 93.9
      },
      away: {
        offense: -0.8,
        offense_pct: 31.1,
        defense: -2.1,
        defense_pct: 14.5
      }
    }
  ],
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
    losses: 1,
    ats_wins: 0,
    ats_losses: 1,
    ats_pushes: 0,
    form: [
      { season_type: "regular", week: 3, result: "missed" },
    ]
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
    losses: 1,
    ats_wins: 0,
    ats_losses: 1,
    ats_pushes: 0,
    form: [
      { season_type: "regular", week: 4, result: "missed" },
    ]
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
  distribution: {
    kind: "normal",
    sd: 13.8,
    center: 9.1,
    outcomes: {
      spread_home: -10,
      favorite: "home",
      underdog_wins: 0.2548129582517792,
      favorite_wins_without_covering: 0.271186584574136,
      favorite_covers: 0.4740004571740848,
      push: 0
    },
    points: marginPoints(9.1, 13.8),
  },
  units: [
    {
      input: "rush_epa_per_play",
      label: "Rush EPA/play",
      home: {
        offense: 1.9,
        offense_pct: 82,
        defense: 2.4,
        defense_pct: 90.4
      },
      away: {
        offense: 0.6,
        offense_pct: 63.6,
        defense: 0.7,
        defense_pct: 62.7
      }
    },
    {
      input: "pass_epa_per_play",
      label: "Pass EPA/play",
      home: {
        offense: 2,
        offense_pct: 84.2,
        defense: 1.1,
        defense_pct: 67.1
      },
      away: {
        offense: -1,
        offense_pct: 33.8,
        defense: -1.1,
        defense_pct: 28.5
      }
    },
    {
      input: "success_rate",
      label: "Success rate",
      home: {
        offense: 2,
        offense_pct: 78.5,
        defense: 0.2,
        defense_pct: 49.6
      },
      away: {
        offense: 1.2,
        offense_pct: 66.2,
        defense: 1.4,
        defense_pct: 75.9
      }
    }
  ],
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
    losses: 0,
    ats_wins: 0,
    ats_losses: 0,
    ats_pushes: 0,
    form: []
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
    losses: 0,
    ats_wins: 3,
    ats_losses: 1,
    ats_pushes: 0,
    form: [
      { season_type: "regular", week: 2, result: "covered" },
      { season_type: "regular", week: 3, result: "covered" },
      { season_type: "regular", week: 4, result: "covered" },
      { season_type: "regular", week: 5, result: "missed" },
    ]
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
  distribution: {
    kind: "normal",
    sd: 13.8,
    center: 34,
    outcomes: null,
    points: marginPoints(34, 13.8),
  },
  units: [
    {
      input: "rush_epa_per_play",
      label: "Rush EPA/play",
      home: {
        offense: 2.2,
        offense_pct: 85.1,
        defense: 3.8,
        defense_pct: 96.1
      },
      away: null
    },
    {
      input: "pass_epa_per_play",
      label: "Pass EPA/play",
      home: {
        offense: 1.2,
        offense_pct: 76.3,
        defense: 2.7,
        defense_pct: 89.5
      },
      away: null
    },
    {
      input: "success_rate",
      label: "Success rate",
      home: {
        offense: 1.1,
        offense_pct: 61.8,
        defense: 0.9,
        defense_pct: 68
      },
      away: null
    }
  ],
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
    losses: 1,
    ats_wins: 0,
    ats_losses: 2,
    ats_pushes: 0,
    form: [
      { season_type: "regular", week: 3, result: "missed" },
      { season_type: "regular", week: 5, result: "missed" },
    ]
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
    losses: 0,
    ats_wins: 0,
    ats_losses: 0,
    ats_pushes: 0,
    form: []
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
  distribution: {
    kind: "normal",
    sd: 13.8,
    center: -8.4,
    outcomes: {
      spread_home: 9,
      favorite: "away",
      underdog_wins: 0.271363094722586,
      favorite_wins_without_covering: 0.24597675855280265,
      favorite_covers: 0.4826601467246113,
      push: 0
    },
    points: marginPoints(-8.4, 13.8),
  },
  units: [
    {
      input: "rush_epa_per_play",
      label: "Rush EPA/play",
      home: {
        offense: -0.7,
        offense_pct: 37.7,
        defense: -0.3,
        defense_pct: 39
      },
      away: {
        offense: 1.3,
        offense_pct: 71.9,
        defense: 1.9,
        defense_pct: 82.9
      }
    },
    {
      input: "pass_epa_per_play",
      label: "Pass EPA/play",
      home: {
        offense: -0.3,
        offense_pct: 50,
        defense: 0,
        defense_pct: 46.1
      },
      away: {
        offense: 0.5,
        offense_pct: 66.7,
        defense: 2.3,
        defense_pct: 82.5
      }
    },
    {
      input: "success_rate",
      label: "Success rate",
      home: {
        offense: 2,
        offense_pct: 78.5,
        defense: 2.3,
        defense_pct: 87.3
      },
      away: {
        offense: 1.9,
        offense_pct: 76.8,
        defense: 4.4,
        defense_pct: 96.1
      }
    }
  ],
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
    losses: 1,
    ats_wins: 2,
    ats_losses: 2,
    ats_pushes: 0,
    form: [
      { season_type: "regular", week: 1, result: "missed" },
      { season_type: "regular", week: 3, result: "missed" },
      { season_type: "regular", week: 4, result: "covered" },
      { season_type: "regular", week: 5, result: "covered" },
    ]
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
    losses: 0,
    ats_wins: 0,
    ats_losses: 0,
    ats_pushes: 0,
    form: []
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
  distribution: {
    kind: "normal",
    sd: 13.8,
    center: -10.6,
    outcomes: {
      spread_home: 10,
      favorite: "away",
      underdog_wins: 0.2212091532537892,
      favorite_wins_without_covering: 0.2614509934708221,
      favorite_covers: 0.5173398532753887,
      push: 0
    },
    points: marginPoints(-10.6, 13.8),
  },
  units: [
    {
      input: "rush_epa_per_play",
      label: "Rush EPA/play",
      home: {
        offense: -0.7,
        offense_pct: 37.7,
        defense: -4,
        defense_pct: 1.3
      },
      away: {
        offense: -1.1,
        offense_pct: 30.3,
        defense: -0.6,
        defense_pct: 34.2
      }
    },
    {
      input: "pass_epa_per_play",
      label: "Pass EPA/play",
      home: {
        offense: -2.3,
        offense_pct: 9.2,
        defense: -4.5,
        defense_pct: 0.9
      },
      away: {
        offense: -1.7,
        offense_pct: 18,
        defense: -0.7,
        defense_pct: 34.6
      }
    },
    {
      input: "success_rate",
      label: "Success rate",
      home: {
        offense: -1.8,
        offense_pct: 13.2,
        defense: -1,
        defense_pct: 30.7
      },
      away: {
        offense: 2.1,
        offense_pct: 82,
        defense: 0.3,
        defense_pct: 54.8
      }
    }
  ],
  shell: SHELL,
};
