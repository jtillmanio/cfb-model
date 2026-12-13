import { describe, expect, it } from "vitest";

import {
  formatBet,
  formatClockTime,
  formatClv,
  formatCount,
  formatCoverPct,
  formatEdge,
  formatFinal,
  formatGameClock,
  formatLiveClock,
  formatLiveLine,
  formatKickoff,
  formatLineNumber,
  formatLiveScore,
  formatLockCountdown,
  formatMargin,
  formatModelLine,
  formatOrdinal,
  formatPercent,
  formatPoints,
  formatPrice,
  formatRankMove,
  formatRating,
  formatTimeUntil,
  formatRecord,
  formatSpread,
  formatThreshold,
  formatUnits,
  formatWinPct,
  formatWinRate,
} from "./format";

const PAD = "  ";

describe("number-format card", () => {
  it.each([
    ["spread, home favorite", () => formatSpread(-27.5, "OSU", "MICH"), "OSU −27.5"],
    ["spread, away favorite", () => formatSpread(6.5, "OSU", "MICH"), "MICH −6.5"],
    ["spread, whole number is bare", () => formatSpread(-10, "BSU", "UNLV"), "BSU −10"],
    ["spread, pick'em", () => formatSpread(0, "OSU", "MICH"), "PK"],
    ["spread, no line", () => formatSpread(null, "OSU", "MICH"), "No line"],
    ["price", () => formatPrice(-110), "−110"],
    ["price, plus money", () => formatPrice(150), "+150"],
    ["model line, always one decimal", () => formatModelLine(34, "CLEM", "WAKE"), "CLEM −34.0"],
    ["model line, away favored", () => formatModelLine(-3.25, "OSU", "MICH"), "MICH −3.3"],
    ["edge toward home", () => formatEdge(3.7, "OSU", "MICH"), "+3.7 OSU"],
    ["edge toward away", () => formatEdge(-2.5, "OSU", "MICH"), "+2.5 MICH"],
    ["edge, no line", () => formatEdge(null, "OSU", "MICH"), "—"],
    ["cover %", () => formatCoverPct(0.59), "59%"],
    ["cover %, market implied", () => formatCoverPct(0.54, { marketImplied: true }), "~54%"],
    ["win %, home favorite", () => formatWinPct(0.54, "TEX", "OU"), "TEX 54%"],
    ["cover %, rounds rather than truncates", () => formatCoverPct(0.596), "60%"],
    ["win %, exactly even goes to home", () => formatWinPct(0.5, "TEX", "OU"), "TEX 50%"],
    ["win %, away favorite", () => formatWinPct(0.4, "TEX", "OU"), "OU 60%"],
    ["win rate", () => formatWinRate(0.564), "56.4%"],
    ["rating", () => formatRating(27.4), "+27.4"],
    ["rank move up", () => formatRankMove(3), "▲3"],
    ["rank move down", () => formatRankMove(-1), "▼1"],
    ["rank move, unchanged", () => formatRankMove(0), "—"],
    ["rank move, unranked", () => formatRankMove(null), "—"],
    ["record with a push", () => formatRecord(31, 24, 1), "31-24-1"],
    ["record without a push", () => formatRecord(5, 0), "5-0"],
    ["count under a thousand", () => formatCount(512), "512"],
    ["count with a separator", () => formatCount(1184), "1,184"],
    ["count in the millions", () => formatCount(1234567), "1,234,567"],
    ["units, win", () => formatUnits(4.6), "+4.6u"],
    ["units, loss", () => formatUnits(-1.1), "−1.1u"],
    ["CLV", () => formatClv(0.9), "+0.9 pts"],
  ])("%s", (_name, run, expected) => {
    expect(run()).toBe(expected);
  });
});

describe("minus sign and zero", () => {
  const negatives = [-0.04, -0.05, -1, -1.1, -9.5, -27.5, -110];

  it("never prints a hyphen-minus for a negative number", () => {
    for (const n of negatives) {
      const outputs = [
        formatSpread(n, "OSU", "MICH"),
        formatSpread(-n, "OSU", "MICH"),
        formatSpread(n, "OSU", "MICH", { align: true }),
        formatModelLine(n, "OSU", "MICH"),
        formatModelLine(-n, "OSU", "MICH"),
        formatPrice(n),
        formatEdge(n, "OSU", "MICH"),
        formatEdge(-n, "OSU", "MICH"),
        formatRating(n),
        formatRankMove(n),
        formatUnits(n),
        formatClv(n),
      ];
      for (const out of outputs) expect(out, `${n}`).not.toContain("-");
    }
    // The minus is the true minus sign.
    expect(formatSpread(-27.5, "OSU", "MICH")).toContain("−");
    expect(formatUnits(-1.1)).toContain("−");
    expect(formatClv(-0.4)).toBe("−0.4 pts");
    expect(formatRating(-3.2)).toBe("−3.2");
  });

  it("never prints negative zero", () => {
    expect(formatRating(-0.04)).toBe("0.0");
    expect(formatUnits(-0.04)).toBe("0.0u");
    expect(formatClv(-0.04)).toBe("0.0 pts");
    expect(formatEdge(-0.04, "OSU", "MICH")).toBe("0.0");
    expect(formatSpread(-0, "OSU", "MICH")).toBe("PK");
    expect(formatModelLine(-0.04, "OSU", "MICH")).toBe("PK");
    expect(formatModelLine(0.04, "OSU", "MICH")).toBe("PK");
  });
});

describe("spread alignment", () => {
  it("pads a whole-number spread with U+2008 U+2007 when asked", () => {
    expect(formatSpread(-10, "BSU", "UNLV", { align: true })).toBe(`BSU −10${PAD}`);
    expect(formatSpread(-10, "BSU", "UNLV", { align: true })).toHaveLength("BSU −10".length + 2);
  });

  it("returns a whole-number spread bare without the flag", () => {
    expect(formatSpread(-10, "BSU", "UNLV")).toBe("BSU −10");
    expect(formatSpread(-10, "BSU", "UNLV", { align: false })).toBe("BSU −10");
  });

  it("leaves a half-point spread unchanged with the flag", () => {
    expect(formatSpread(-9.5, "BSU", "UNLV", { align: true })).toBe("BSU −9.5");
  });

  it("never pads a model line", () => {
    expect(formatModelLine(34, "CLEM", "WAKE")).toBe("CLEM −34.0");
  });
});

describe("kickoff", () => {
  const kickoff = "2026-10-10T19:30:00Z";

  it("formats Eastern time with the zone label", () => {
    expect(formatKickoff(kickoff, "2026-10-10", { zone: "America/New_York" })).toBe("Sat 3:30 PM ET");
  });

  it("drops the zone label inside a table", () => {
    expect(formatKickoff(kickoff, "2026-10-10", { zone: "America/New_York", inTable: true })).toBe("Sat 3:30 PM");
  });

  it("converts to Central time", () => {
    expect(formatKickoff(kickoff, "2026-10-10", { zone: "America/Chicago" })).toBe("Sat 2:30 PM CT");
  });

  it("moves to the local weekday when the zone crosses midnight", () => {
    expect(formatKickoff("2026-10-11T02:00:00Z", "2026-10-10", { zone: "America/New_York" })).toBe("Sat 10:00 PM ET");
  });

  it("says TBA when the kickoff is unknown", () => {
    expect(formatKickoff(null, "2026-10-10", { zone: "America/New_York" })).toBe("Sat TBA");
    expect(formatKickoff(null, "2026-10-11", { zone: "America/Chicago" })).toBe("Sun TBA");
  });
});

describe("lock countdown", () => {
  const kickoff = "2026-10-10T19:30:00Z";
  const before = (ms: number) => new Date(Date.parse(kickoff) - ms);
  const D = 86_400_000;
  const H = 3_600_000;
  const M = 60_000;

  it("shows the two largest units", () => {
    expect(formatLockCountdown(kickoff, before(1 * D + 14 * H + 5 * M))).toBe("Locks in 1d 14h");
    expect(formatLockCountdown(kickoff, before(3 * H + 20 * M + 40_000))).toBe("Locks in 3h 20m");
    expect(formatLockCountdown(kickoff, before(12 * M + 30_000))).toBe("Locks in 12m");
  });

  it("says under a minute when less than one minute is left", () => {
    expect(formatLockCountdown(kickoff, before(30_000))).toBe("Locks in <1m");
  });

  it("says Locked at or after kickoff", () => {
    expect(formatLockCountdown(kickoff, before(0))).toBe("Locked");
    expect(formatLockCountdown(kickoff, before(-5 * M))).toBe("Locked");
  });
});

describe("time until (TASK-081)", () => {
  const at = "2026-10-10T19:30:00Z";
  const before = (ms: number) => new Date(Date.parse(at) - ms);
  const D = 86_400_000;
  const H = 3_600_000;
  const M = 60_000;

  it("prints the two largest units, floored, with no prefix", () => {
    expect(formatTimeUntil(at, before(1 * D + 21 * H + 30 * M))).toBe("1d 21h");
    expect(formatTimeUntil(at, before(3 * H + 20 * M + 40_000))).toBe("3h 20m");
    expect(formatTimeUntil(at, before(12 * M + 30_000))).toBe("12m");
    expect(formatTimeUntil(at, before(30_000))).toBe("<1m");
  });

  it("is empty at or after the time", () => {
    expect(formatTimeUntil(at, before(0))).toBe("");
    expect(formatTimeUntil(at, before(-5 * M))).toBe("");
  });
});

describe("live and final", () => {
  it("prints the live score with the away team first", () => {
    expect(formatLiveScore("PUR", 3, "OSU", 24)).toBe("PUR 3 · OSU 24");
  });

  it("prints the game clock", () => {
    expect(formatGameClock(3, 9 * 60 + 12)).toBe("Q3 9:12");
    expect(formatGameClock(1, 5)).toBe("Q1 0:05");
    expect(formatGameClock(5, 60)).toBe("OT 1:00");
    expect(formatGameClock(6, 0)).toBe("2OT 0:00");
  });

  it("prints the final", () => {
    expect(formatFinal("UNLV", 24, "BSU", 31)).toBe("Final · UNLV 24, BSU 31");
  });
});

describe("formatLiveClock: CFBD's clock string and period as the status cell reads them (TASK-082, D-178)", () => {
  it("reads MM:SS and drops the leading zero", () => {
    expect(formatLiveClock(3, "09:12")).toBe("Q3 9:12");
    expect(formatLiveClock(1, "15:00")).toBe("Q1 15:00");
    expect(formatLiveClock(4, "00:05")).toBe("Q4 0:05");
  });

  it("reads H:MM:SS as minutes", () => {
    expect(formatLiveClock(2, "0:09:12")).toBe("Q2 9:12");
  });

  it("shows overtime with no clock, since college overtime is untimed", () => {
    expect(formatLiveClock(5, "00:00")).toBe("OT");
    expect(formatLiveClock(5, null)).toBe("OT");
    expect(formatLiveClock(6, "")).toBe("2OT");
    expect(formatLiveClock(8, null)).toBe("4OT");
  });

  it("shows a clock it can't read as given", () => {
    expect(formatLiveClock(3, "halftime")).toBe("Q3 halftime");
    expect(formatLiveClock(3, "9:7")).toBe("Q3 9:7");
  });

  it("shows the period alone when the clock is missing, and nothing without a period", () => {
    expect(formatLiveClock(3, null)).toBe("Q3");
    expect(formatLiveClock(null, "09:12")).toBeNull();
    expect(formatLiveClock(null, null)).toBeNull();
  });
});

describe("formatLiveLine: the design's live row (design/sample-data.md § 1)", () => {
  it("puts the leader first", () => {
    expect(formatLiveLine("PUR", 3, "OSU", 24, 3, "09:12")).toBe("Live: OSU 24, PUR 3 · Q3 9:12");
    expect(formatLiveLine("IOWA", 10, "WIS", 7, 2, "02:41")).toBe("Live: IOWA 10, WIS 7 · Q2 2:41");
  });

  it("puts the away team first on a tie", () => {
    expect(formatLiveLine("PUR", 7, "OSU", 7, 2, "00:30")).toBe("Live: PUR 7, OSU 7 · Q2 0:30");
  });

  it("reads overtime without a clock", () => {
    expect(formatLiveLine("PUR", 31, "OSU", 34, 5, null)).toBe("Live: OSU 34, PUR 31 · OT");
    expect(formatLiveLine("PUR", 34, "OSU", 34, 6, null)).toBe("Live: PUR 34, OSU 34 · 2OT");
  });

  it("is plain Live with no period", () => {
    expect(formatLiveLine("PUR", 3, "OSU", 24, null, null)).toBe("Live");
  });
});

describe("formatLineNumber: the opener beside the current line (Market Extras.dc.html)", () => {
  it.each([
    ["home favorite, number only", () => formatLineNumber(-28), "−28"],
    ["away favorite, number only", () => formatLineNumber(3.5), "−3.5"],
    ["whole number is bare", () => formatLineNumber(-9), "−9"],
    ["pick'em", () => formatLineNumber(0), "PK"],
    ["from the current favorite's side, still favored", () => formatLineNumber(-28, "home"), "−28"],
    ["from the current favorite's side, it opened as the underdog", () => formatLineNumber(-1, "away"), "+1"],
    ["away side, favored", () => formatLineNumber(6.5, "away"), "−6.5"],
    ["pick'em from a side", () => formatLineNumber(0, "home"), "PK"],
  ])("%s", (_name, run, expected) => {
    expect(run()).toBe(expected);
  });
});

describe("formatBet: a line written as the bet from the picked side (TASK-056)", () => {
  it.each([
    ["home underdog", () => formatBet(6.5, "home", "OU", "TEX"), "OU +6.5"],
    ["away underdog", () => formatBet(-2.5, "away", "LSU", "MISS"), "MISS +2.5"],
    ["home favorite, whole number", () => formatBet(-6, "home", "BYU", "COLO"), "BYU −6"],
    ["away favorite", () => formatBet(17, "away", "STAN", "ND"), "ND −17"],
    ["pick'em", () => formatBet(0, "away", "LSU", "MISS"), "MISS PK"],
  ])("%s", (_name, run, expected) => {
    expect(run()).toBe(expected);
  });
});

describe("formatPoints and formatOrdinal (TASK-073)", () => {
  it("prints contest points whole, or with one decimal for a half", () => {
    expect(formatPoints(0)).toBe("0");
    expect(formatPoints(12)).toBe("12");
    expect(formatPoints(2.5)).toBe("2.5");
  });

  it("prints a place as an ordinal", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101].map(formatOrdinal)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st",
    ]);
  });
});

describe("formatClockTime and formatThreshold (TASK-056)", () => {
  it("prints a kickoff as a clock time in the zone, with no weekday or zone", () => {
    expect(formatClockTime("2026-10-10T16:00:00Z", "America/New_York")).toBe("12:00 PM");
    expect(formatClockTime("2026-10-11T02:30:00Z", "America/New_York")).toBe("10:30 PM");
    expect(formatClockTime("2026-10-10T14:00:00Z", "America/Chicago")).toBe("9:00 AM");
  });

  it("prints a pick threshold with one decimal", () => {
    expect(formatThreshold(2.5)).toBe("2.5");
    expect(formatThreshold(5)).toBe("5.0");
  });
});

describe("formatMargin and formatPercent (TASK-091)", () => {
  it("prints a margin or an edge unsigned, always one decimal", () => {
    expect(formatMargin(31.24)).toBe("31.2");
    expect(formatMargin(-1.25)).toBe("1.3");
    expect(formatMargin(5)).toBe("5.0");
    expect(formatMargin(-0.04)).toBe("0.0");
  });

  it("prints a probability as a whole percent", () => {
    expect(formatPercent(0.6468)).toBe("65%");
    expect(formatPercent(0.22)).toBe("22%");
    expect(formatPercent(1)).toBe("100%");
  });
});
