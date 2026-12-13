// Every number the app shows goes through here (design/README.md § Number formats).
// Pure and clock-free: callers pass "now" and the kickoff zone, so tests need neither.
// Text only: choosing a colour for a number is the component's job.

/** True minus sign (U+2212). A hyphen-minus is never used for a negative number. */
export const MINUS = "−";
/** Figure space + punctuation space: pads a whole-number spread to the width of a ".5" one. */
export const ALIGN_PAD = "  ";

/** Round half away from zero. Math.round and toFixed both round unevenly on floats. */
function roundTo(value: number, decimals: number): number {
  const scale = 10 ** decimals;
  return Math.round(Math.abs(value) * scale + 1e-9) / scale;
}

/**
 * Signed number with a fixed decimal count. `+` for positive, U+2212 for negative,
 * and no sign at all for a value that rounds to zero, so there is no negative zero.
 */
export function signed(value: number, decimals: number): string {
  const magnitude = roundTo(value, decimals);
  if (magnitude === 0) return (0).toFixed(decimals);
  return `${value < 0 ? MINUS : "+"}${magnitude.toFixed(decimals)}`;
}

/** Magnitude with one decimal, or none when it is a whole number (`10`, `9.5`). */
function wholeOrOneDecimal(magnitude: number): string {
  return Number.isInteger(magnitude) ? String(magnitude) : magnitude.toFixed(1);
}

/**
 * Market spread from `spread_home` (negative when home is favored). Names the favorite.
 * `align` pads a whole number so its units digit lines up with `BSU −9.5` in a column.
 */
export function formatSpread(
  spreadHome: number | null,
  home: string,
  away: string,
  opts: { align?: boolean } = {},
): string {
  if (spreadHome === null) return "No line";
  const magnitude = roundTo(spreadHome, 1);
  if (magnitude === 0) return "PK";
  const favorite = spreadHome < 0 ? home : away;
  const text = `${favorite} ${MINUS}${wholeOrOneDecimal(magnitude)}`;
  return opts.align && Number.isInteger(magnitude) ? text + ALIGN_PAD : text;
}

/**
 * A line's number without the team, for the opener beside the current line (`−28`, `PK`).
 * With no `side`, it is the favorite's number. With a `side` (the current favorite), it is that
 * team's line, so an opener that had them as the underdog reads `+1` rather than a bare `−1`.
 */
export function formatLineNumber(spreadHome: number, side?: "home" | "away"): string {
  const magnitude = roundTo(spreadHome, 1);
  if (magnitude === 0) return "PK";
  const favored = side === undefined || (side === "home" ? spreadHome < 0 : spreadHome > 0);
  return `${favored ? MINUS : "+"}${wholeOrOneDecimal(magnitude)}`;
}

/**
 * A line written as the bet from the picked side (`OU +6.5`, `BYU −6`, `MISS PK`).
 * `spreadHome` is the line as stored (negative when home is favored).
 */
export function formatBet(spreadHome: number, side: "home" | "away", home: string, away: string): string {
  const team = side === "home" ? home : away;
  return `${team} ${formatLineNumber(spreadHome, side)}`;
}

/**
 * Model line from `pred_margin` (home − away, positive when home is favored).
 * Always one decimal, so a model line never looks like a market line.
 */
export function formatModelLine(predMargin: number, home: string, away: string): string {
  const magnitude = roundTo(predMargin, 1);
  if (magnitude === 0) return "PK";
  const favorite = predMargin > 0 ? home : away;
  return `${favorite} ${MINUS}${magnitude.toFixed(1)}`;
}

/** American price, always signed: `−110`, `+150`. */
export function formatPrice(american: number): string {
  return signed(american, 0);
}

/** Edge in points (`edge_pts`, positive likes home): always `+`, one decimal, side after. */
export function formatEdge(edgePts: number | null, home: string, away: string): string {
  if (edgePts === null) return "—";
  const magnitude = roundTo(edgePts, 1);
  if (magnitude === 0) return "0.0";
  return `+${magnitude.toFixed(1)} ${edgePts > 0 ? home : away}`;
}

/** Cover probability as an integer percent; `~` marks a market-implied value (no model). */
export function formatCoverPct(prob: number, opts: { marketImplied?: boolean } = {}): string {
  return `${opts.marketImplied ? "~" : ""}${Math.round(prob * 100)}%`;
}

/** A probability as a whole percent: `78%`. */
export function formatPercent(prob: number): string {
  return `${Math.round(prob * 100)}%`;
}

/**
 * A projected margin or an edge with no sign or team, always one decimal like the model's line
 * (`31.2`, `5.2`, `0.0`): `Ohio State by 31.2`, `a 5.2-point gap`.
 */
export function formatMargin(value: number): string {
  return roundTo(value, 1).toFixed(1);
}

/** Model's favorite and its integer win percent: `TEX 54%`. */
export function formatWinPct(homeWinProb: number, home: string, away: string): string {
  return homeWinProb >= 0.5
    ? `${home} ${Math.round(homeWinProb * 100)}%`
    : `${away} ${Math.round((1 - homeWinProb) * 100)}%`;
}

/** A record's win rate to one decimal: `56.4%`. */
export function formatWinRate(rate: number): string {
  return `${roundTo(rate * 100, 1).toFixed(1)}%`;
}

/** Team rating: signed, one decimal (`+27.4`). */
export function formatRating(value: number): string {
  return signed(value, 1);
}

/** Week-over-week rank change: `▲3`, `▼1`, `—` for no change or no previous rank. */
export function formatRankMove(change: number | null): string {
  const rounded = change === null ? 0 : Math.round(change);
  if (rounded === 0) return "—";
  return rounded > 0 ? `▲${rounded}` : `▼${Math.abs(rounded)}`;
}

/** A pick threshold from the spec (`2.5`, `5.0`): always one decimal, never a constant here. */
export function formatThreshold(value: number): string {
  return roundTo(value, 1).toFixed(1);
}

/** Win-loss record; the push count shows only when non-zero: `31-24-1`, `5-0`. */
export function formatRecord(wins: number, losses: number, pushes = 0): string {
  return pushes ? `${wins}-${losses}-${pushes}` : `${wins}-${losses}`;
}

/** A count with thousands separators: `1,184`. */
export function formatCount(value: number): string {
  return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Contest points: whole, or one decimal for a half (`12`, `2.5`). */
export function formatPoints(value: number): string {
  return wholeOrOneDecimal(roundTo(value, 1));
}

/** A place as an ordinal: `1st`, `2nd`, `3rd`, `11th`, `21st`. */
export function formatOrdinal(place: number): string {
  const teen = place % 100 >= 11 && place % 100 <= 13;
  const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[place % 10] ?? "th";
  return `${place}${suffix}`;
}

/** Units won or lost: `+4.6u`, `−1.1u`. */
export function formatUnits(value: number): string {
  return `${signed(value, 1)}u`;
}

/** Closing-line value in points. Positive means the pick beat the close (D-132, D-140). */
export function formatClv(value: number): string {
  return `${signed(value, 1)} pts`;
}

const ZONE_LABELS: Record<string, string> = {
  "America/New_York": "ET",
  "America/Chicago": "CT",
  "America/Denver": "MT",
  "America/Los_Angeles": "PT",
};

/** The zone as a short label (`ET`); a zone the table doesn't know falls back to Intl's generic name. */
export function zoneLabel(date: Date, zone: string): string {
  const known = ZONE_LABELS[zone];
  if (known) return known;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortGeneric" }).formatToParts(date);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? zone;
}

/**
 * Kickoff as `Sat 3:30 PM ET`; `inTable` drops the zone (the table header says it).
 * A NULL kickoff (TBA) gives the weekday of `gameDate` plus `TBA`.
 */
export function formatKickoff(
  kickoffAt: string | null,
  gameDate: string,
  opts: { zone: string; inTable?: boolean },
): string {
  if (kickoffAt === null) {
    const [year, month, day] = gameDate.slice(0, 10).split("-").map(Number);
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(
      new Date(Date.UTC(year, month - 1, day)),
    );
    return `${weekday} TBA`;
  }
  const date = new Date(kickoffAt);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: opts.zone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const text = `${get("weekday")} ${get("hour")}:${get("minute")} ${get("dayPeriod")}`;
  return opts.inTable ? text : `${text} ${zoneLabel(date, opts.zone)}`;
}

/** A kickoff as a clock time in the zone, without weekday or zone: `12:00 PM`. */
export function formatClockTime(kickoffAt: string, zone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(new Date(kickoffAt));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ${get("dayPeriod")}`;
}

/** The time from `now` until `at`: the two largest units, floored (`1d 21h`, `3h 20m`, `12m`, `<1m`). Empty at or past `at`. */
export function formatTimeUntil(at: string, now: Date): string {
  const remaining = Date.parse(at) - now.getTime();
  if (remaining <= 0) return "";
  const totalMinutes = Math.floor(remaining / 60_000);
  if (totalMinutes < 1) return "<1m";
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** Time until the pick lock: `Locks in 1d 14h`. `Locked` at or after kickoff. */
export function formatLockCountdown(kickoffAt: string, now: Date): string {
  const until = formatTimeUntil(kickoffAt, now);
  return until === "" ? "Locked" : `Locks in ${until}`;
}

/** Live score, away team first: `PUR 3 · OSU 24`. */
export function formatLiveScore(away: string, awayPts: number, home: string, homePts: number): string {
  return `${away} ${awayPts} · ${home} ${homePts}`;
}

/** Game clock: `Q3 9:12`; period 5 is `OT`, 6 is `2OT`. */
export function formatGameClock(period: number, secondsLeft: number): string {
  const label = period <= 4 ? `Q${period}` : period === 5 ? "OT" : `${period - 4}OT`;
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(Math.floor(secondsLeft % 60)).padStart(2, "0");
  return `${label} ${minutes}:${seconds}`;
}

/** Seconds left from CFBD's clock string (`09:12`, `0:09:12`); null for anything else (D-178). */
function clockSeconds(clock: string): number | null {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(clock.trim());
  if (match === null) return null;
  const [, hours, minutes, seconds] = match;
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/**
 * The status cell's live text from `games.period` and `games.clock` (CFBD's string as given,
 * D-178): `Q3 9:12`. Overtime (period 5 and up) is untimed, so `OT`, `2OT` with no clock. A clock
 * that isn't `MM:SS` or `H:MM:SS` is shown as given; no period gives null.
 */
export function formatLiveClock(period: number | null, clock: string | null): string | null {
  if (period === null) return null;
  if (period >= 5) return formatGameClock(period, 0).split(" ")[0];
  const seconds = clock === null ? null : clockSeconds(clock);
  if (seconds !== null) return formatGameClock(period, seconds);
  return clock === null || clock.trim() === "" ? `Q${period}` : `Q${period} ${clock.trim()}`;
}

/** A live score, the leader first and the away team first on a tie: `OSU 24, PUR 3`. */
export function formatLeaderFirst(away: string, awayPts: number, home: string, homePts: number): string {
  return homePts > awayPts ? `${home} ${homePts}, ${away} ${awayPts}` : `${away} ${awayPts}, ${home} ${homePts}`;
}

/**
 * A live game as the design writes it (design/sample-data.md § 1): `Live: OSU 24, PUR 3 · Q3 9:12`,
 * the leader first and the away team first on a tie. Plain `Live` with no period.
 */
export function formatLiveLine(
  away: string,
  awayPts: number,
  home: string,
  homePts: number,
  period: number | null,
  clock: string | null,
): string {
  const when = formatLiveClock(period, clock);
  if (when === null) return "Live";
  return `Live: ${formatLeaderFirst(away, awayPts, home, homePts)} · ${when}`;
}

/** Final score, away team first: `Final · UNLV 24, BSU 31`. */
export function formatFinal(away: string, awayPts: number, home: string, homePts: number): string {
  return `Final · ${away} ${awayPts}, ${home} ${homePts}`;
}
