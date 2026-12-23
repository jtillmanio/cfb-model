import type { Figure, SeasonStrip, WeekStrip } from "@/lib/picks";
import type { Tone } from "@/lib/slate";
import { cn } from "@/lib/utils";

import { Segments } from "../(this-week)/record-strip";

// Picks' record strip (F-09, F-10, S-07): the season to date (record, win % against the
// break-even tick, units, ROI, avg CLV, picks) and, beside it, this week so far. Every figure is
// the response's, printed by `lib/picks.ts`. One tree for every width: stacked below 1440 (the season row
// across from 768), side by side from 1440.

const TONE: Record<Tone, string> = {
  ink: "text-foreground",
  muted: "text-muted-foreground",
  pos: "text-pos",
  neg: "text-neg",
};

/** The win % bar's track covers 45–65%; the tick is break-even (the board's `Win % on a 45–65% track`). */
const TRACK_FROM = 0.45;
const TRACK_SPAN = 0.2;

function onTrack(prob: number): number {
  return Math.min(1, Math.max(0, (prob - TRACK_FROM) / TRACK_SPAN)) * 100;
}

function Stat({ label, figure, className }: { label: string; figure: Figure; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <span className="text-caption text-muted-foreground">{label}</span>
      <span data-stat={label} className={cn("text-panel font-semibold", TONE[figure.tone === "muted" ? "ink" : figure.tone])}>
        {figure.text}
      </span>
    </div>
  );
}

function WinBar({ strip }: { strip: SeasonStrip }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="flex items-baseline gap-2 whitespace-nowrap">
        <span data-stat="Win %" className="text-section font-semibold">
          {strip.winPct}
        </span>
        <span className="text-caption text-muted-foreground">
          break-even <b className="font-semibold text-foreground">{strip.breakEven}</b>
        </span>
      </span>
      <span
        role="img"
        aria-label={`Win ${strip.winPct}, break-even ${strip.breakEven}`}
        title="Win % on a 45–65% track. Tick = break-even"
        className="relative block h-1.5 w-full overflow-hidden rounded-full bg-secondary"
      >
        {strip.winProb === null ? null : (
          <span
            className={cn(
              "absolute inset-y-0 left-0",
              strip.winProb >= strip.breakEvenProb ? "bg-pos" : "bg-neg",
            )}
            style={{ width: `${onTrack(strip.winProb)}%` }}
          />
        )}
        <span
          className="absolute inset-y-0 w-0.5 bg-foreground"
          style={{ left: `${onTrack(strip.breakEvenProb)}%` }}
        />
      </span>
    </div>
  );
}

export function PicksRecordStrip({
  season,
  week,
  weekName = "This week",
}: {
  season: SeasonStrip;
  week: WeekStrip | null;
  /** The box's heading: `Week 5` on a week stepped to (TASK-093). */
  weekName?: string;
}) {
  return (
    <section
      data-slot="picks-record"
      aria-label="Record"
      className="mb-4 flex flex-col overflow-hidden rounded-lg border bg-card wide:flex-row"
    >
      <div className="flex flex-1 flex-col gap-3 p-3.5 md:flex-row md:items-center md:gap-6">
        <div className="flex flex-col gap-0.5">
          <span className="text-caption text-muted-foreground">{season.label}</span>
          <span data-stat="Season record" className="text-section font-semibold">
            {season.record}
          </span>
        </div>
        <WinBar strip={season} />
        <div className="grid grid-cols-4 gap-3 md:flex md:gap-6">
          <Stat label="Units" figure={season.units} />
          <Stat label="ROI" figure={season.roi} />
          <Stat label="Avg CLV" figure={season.avgClv} />
          <Stat label="Picks" figure={{ text: String(season.picks), tone: "ink" }} />
        </div>
      </div>
      {week === null ? null : (
        <div
          data-slot="week-record"
          className="flex flex-col justify-center gap-1.5 border-t bg-muted p-3.5 wide:w-80 wide:shrink-0 wide:border-t-0 wide:border-l"
        >
          <span className="flex items-center gap-2 text-caption text-muted-foreground">
            {weekName}
            <Segments strip={week} />
          </span>
          <span className="flex flex-wrap items-center gap-x-2 text-body">
            <span data-stat="Week record" className="font-semibold">
              {week.record}
            </span>
            <span className="text-muted-foreground">·</span>
            <span className={cn("font-semibold", week.units.startsWith("+") ? "text-pos" : week.units.startsWith("−") ? "text-neg" : "")}>
              {week.units}
            </span>
            <span className="text-muted-foreground">·</span>
            <span>
              <b className="font-semibold">{week.toPlay}</b> <span className="text-muted-foreground">to play</span>
            </span>
          </span>
          {week.live > 0 ? (
            <span className="text-label">
              <b className="font-semibold text-live">{week.live} live</b>
              {week.liveNote ? <span className="text-muted-foreground"> ({week.liveNote})</span> : null}
            </span>
          ) : null}
        </div>
      )}
    </section>
  );
}
