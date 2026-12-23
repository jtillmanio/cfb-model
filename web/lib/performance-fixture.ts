import { SHELL } from "./game-fixture";
import type { Performance } from "./performance";

// `GET /api/py/performance` as the seeded fixture serves it at Sat 2026-10-10 2:15 PM ET
// (TASK-088, TASK-089), for unit and component tests. Season 2026 through week 6: weeks 1–5 are
// the design board's numbers (31-24-1, +4.6u), and week 6 has one graded win (Tulane @ Memphis)
// with eight picks still to play, so the season reads 32-24-1 and the chart's last full week is 5.
// Win % and ROI are 0–100, a calibration bin's `gap` is hit rate minus predicted, as the API sends.

type Row = Performance["tiers"][number];
type Week = Performance["weeks"][number];

const RISK = 1.1;

type Tally = Omit<Row, "key">;

function tally(wins: number, losses: number, pushes: number, units: number, pending: number): Tally {
  const graded = wins + losses;
  return {
    picks: graded + pushes + pending,
    wins,
    losses,
    pushes,
    voids: 0,
    pending,
    win_pct: graded === 0 ? null : (100 * wins) / graded,
    units,
    roi_pct: graded === 0 ? null : (100 * units) / (graded * RISK),
    avg_clv: graded === 0 ? null : 0.8,
  };
}

function row(key: string | null, wins: number, losses: number, pushes: number, units: number, pending: number): Row {
  return { key, ...tally(wins, losses, pushes, units, pending) };
}

function week(n: number, wins: number, losses: number, pushes: number, units: number, cumulative: number, graded: number, pending = 0): Week {
  return {
    ...tally(wins, losses, pushes, units, pending),
    season: 2026,
    season_type: "regular",
    week: n,
    cumulative_units: cumulative,
    cumulative_graded: graded,
  };
}

export const PERFORMANCE: Performance = {
  scope: "season",
  season: 2026,
  seasons: [2026],
  through: { season: 2026, season_type: "regular", week: 6 },
  first_pick_at: "2026-09-05T15:00:00Z",
  break_even_pct: 52.38095238095239,
  shell: SHELL,
  rules: { min_edge_pts: 2.5, min_prob: 0.55, tiers: { A: 5, B: 3.5, C: 2.5 } },
  record: {
    picks: 65,
    wins: 32,
    losses: 24,
    pushes: 1,
    voids: 0,
    pending: 8,
    win_pct: 57.142857142857146,
    win_pct_low: 44.1,
    win_pct_high: 69.2,
    units: 5.6,
    roi_pct: 9.090909090909092,
    avg_clv: 0.7846153846153846,
  },
  weeks: [
    week(1, 4, 2, 0, 1.8, 1.8, 6),
    week(2, 2, 3, 0, -1.3, 0.5, 11),
    week(3, 9, 6, 0, 2.4, 2.9, 26),
    week(4, 7, 7, 1, -0.7, 2.2, 40),
    week(5, 9, 6, 0, 2.4, 4.6, 55),
    week(6, 1, 0, 0, 1.0, 5.6, 56, 8),
  ],
  tiers: [row("A", 7, 3, 0, 3.7, 2), row("B", 13, 9, 1, 3.1, 2), row("C", 12, 12, 0, -1.2, 4)],
  buckets: [
    row("2.5–3.5", 12, 12, 0, -1.2, 4),
    row("3.5–5.0", 13, 9, 1, 3.1, 2),
    row("5.0–7.0", 5, 2, 0, 2.8, 1),
    row("7.0+", 2, 1, 0, 0.9, 1),
  ],
  conferences: [
    row("SEC", 9, 5, 0, 3.5, 2),
    row("Big Ten", 7, 6, 1, 0.4, 2),
    row("Big 12", 6, 5, 0, 0.5, 1),
    row("ACC", 4, 5, 0, -1.5, 1),
    row("American", 4, 1, 0, 2.9, 1),
    row("Pac-12", 1, 1, 0, -0.1, 1),
    row("Ind", 1, 1, 0, -0.1, 0),
  ],
  sides: [row("favorite", 13, 13, 1, -1.3, 4), row("underdog", 19, 11, 0, 6.9, 4)],
  backtest: {
    calibrated: false,
    validation: {
      seasons: [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023],
      picks: 1184,
      wins: 623,
      losses: 529,
      pushes: 32,
      win_pct: 54.08,
      win_pct_low: 51.3,
      win_pct_high: 56.9,
      roi_pct: 3.3,
      accuracy: { games: 8200, mae: 12.9, closing_mae: 12.6 },
    },
    holdout: {
      seasons: [2024, 2025],
      picks: 263,
      wins: 132,
      losses: 116,
      pushes: 15,
      win_pct: 53.2,
      win_pct_low: 47.2,
      win_pct_high: 59.2,
      roi_pct: 1.6,
      accuracy: { games: 1900, mae: 13.0, closing_mae: 12.7 },
    },
    accuracy: { games: 10100, mae: 12.9, closing_mae: 12.6 },
    pick_tiers: [
      { tier: "A", picks: 241, wins: 135, losses: 105, pushes: 1, win_pct: 56.25, roi_pct: 7.4 },
      { tier: "B", picks: 431, wins: 233, losses: 196, pushes: 2, win_pct: 54.312354, roi_pct: 3.7 },
      { tier: "C", picks: 512, wins: 270, losses: 240, pushes: 2, win_pct: 52.941176, roi_pct: 1.1 },
    ],
    pick_buckets: [
      { label: "2.5–3.5", picks: 512, wins: 244, losses: 225, pushes: 43, win_pct: 52.0, roi_pct: -0.7 },
      { label: "3.5–5.0", picks: 431, wins: 220, losses: 183, pushes: 28, win_pct: 54.6, roi_pct: 4.2 },
      { label: "5.0–7.0", picks: 176, wins: 91, losses: 69, pushes: 16, win_pct: 56.9, roi_pct: 8.6 },
      { label: "7.0+", picks: 65, wins: 33, losses: 27, pushes: 5, win_pct: 55.4, roi_pct: 5.7 },
    ],
    calibration: [
      { low_pct: 52.5, high_pct: 55, predicted_pct: 52.5, hit_rate_pct: 52.0, gap: -0.5, count: 640 },
      { low_pct: 55, high_pct: 57.5, predicted_pct: 55, hit_rate_pct: 54.1, gap: -0.9, count: 410 },
      { low_pct: 57.5, high_pct: 60, predicted_pct: 57.5, hit_rate_pct: 56.2, gap: -1.3, count: 330 },
      { low_pct: 60, high_pct: 62.5, predicted_pct: 60, hit_rate_pct: 57.8, gap: -2.2, count: 270 },
      { low_pct: 62.5, high_pct: 65, predicted_pct: 62.5, hit_rate_pct: 58.9, gap: -3.6, count: 190 },
      { low_pct: 65, high_pct: null, predicted_pct: 65, hit_rate_pct: 59.6, gap: -5.4, count: 120 },
    ],
    gates: [],
  },
};

/** The same season before its first pick: no live record, the backtest still published. */
export const NO_LIVE: Performance = {
  ...PERFORMANCE,
  record: null,
  through: null,
  first_pick_at: null,
  weeks: [],
  tiers: [],
  buckets: [],
  conferences: [],
  sides: [],
  shell: { ...SHELL, record: null },
};
