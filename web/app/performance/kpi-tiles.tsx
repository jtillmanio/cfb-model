import type { KpiView } from "@/lib/performance";
import type { Tone } from "@/lib/slate";
import { cn } from "@/lib/utils";

// The KPI tiles (F-09, F-10, F-37; Performance boards): win % against break-even with its 95%
// range, units, ROI, average CLV and the pick count, for the season or all-time. Every figure is
// the response's, printed by `lib/performance.ts`. A server component: nothing here needs state.

const TONE: Record<Tone, string> = {
  ink: "text-foreground",
  muted: "text-muted-foreground",
  pos: "text-pos",
  neg: "text-neg",
};

/** The win % track covers 35–75%, wide enough for a small sample's range (the board's track). */
const TRACK_FROM = 0.35;
const TRACK_SPAN = 0.4;

function onTrack(prob: number): number {
  return Math.min(1, Math.max(0, (prob - TRACK_FROM) / TRACK_SPAN)) * 100;
}

const TILE = "flex min-w-0 flex-col gap-1 rounded-lg border bg-card p-3.5";

function Tile({ label, value, tone, note, slot }: { label: string; value: string; tone: Tone; note: string; slot: string }) {
  return (
    <div data-slot={slot} className={TILE}>
      <span className="text-label text-muted-foreground">{label}</span>
      <span data-stat={slot} className={cn("text-title font-semibold", TONE[tone === "muted" ? "ink" : tone])}>
        {value}
      </span>
      <span className="text-caption text-muted-foreground">{note}</span>
    </div>
  );
}

function WinTile({ win }: { win: KpiView["winPct"] }) {
  const low = win.lowProb === null ? null : onTrack(win.lowProb);
  const high = win.highProb === null ? null : onTrack(win.highProb);
  return (
    <div data-slot="kpi-win" className={cn(TILE, "col-span-2 gap-2 md:col-span-4 wide:col-span-1")}>
      <span className="text-label text-muted-foreground">{win.label}</span>
      <span className="flex items-baseline gap-2.5">
        <span data-stat="win-pct" className="text-title font-semibold">
          {win.text}
        </span>
        <span data-stat="record" className="text-label text-muted-foreground">
          {win.record}
        </span>
      </span>
      <span
        role="img"
        aria-label={`Win ${win.text}, break-even ${win.breakEven}${win.range ? `, ${win.range}` : ""}`}
        className="relative block h-3 w-full"
      >
        <span className="absolute inset-x-0 top-1 h-1 rounded-full bg-secondary" />
        {low !== null && high !== null ? (
          <span
            data-slot="range-band"
            className="absolute top-1 h-1 rounded-full bg-chart-1/40"
            style={{ left: `${low}%`, width: `${Math.max(0, high - low)}%` }}
          />
        ) : null}
        <span
          data-slot="break-even-tick"
          className="absolute inset-y-0 w-0.5 bg-breakeven"
          style={{ left: `${onTrack(win.breakEvenProb)}%` }}
        />
        {win.prob === null ? null : (
          <span
            data-slot="win-dot"
            className="absolute top-0.5 size-2 -translate-x-1/2 rounded-full bg-chart-1"
            style={{ left: `${onTrack(win.prob)}%` }}
          />
        )}
      </span>
      <span className="flex flex-wrap justify-between gap-x-3 text-caption text-muted-foreground">
        <span>
          Break-even <b className="font-semibold text-foreground">{win.breakEven}</b>
        </span>
        {win.range ? <span data-stat="range">{win.range}</span> : null}
      </span>
    </div>
  );
}

export function KpiTiles({ kpi }: { kpi: KpiView }) {
  return (
    <section aria-label="Live record" data-slot="kpi-tiles" className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 wide:grid-cols-[1.35fr_repeat(4,minmax(0,1fr))]">
        <WinTile win={kpi.winPct} />
        <Tile slot="units" label={kpi.units.label} value={kpi.units.figure.text} tone={kpi.units.figure.tone} note={kpi.units.note} />
        <Tile slot="roi" label={kpi.roi.label} value={kpi.roi.figure.text} tone={kpi.roi.figure.tone} note={kpi.roi.note} />
        <Tile slot="clv" label={kpi.clv.label} value={kpi.clv.figure.text} tone={kpi.clv.figure.tone} note={kpi.clv.note} />
        <Tile slot="picks" label={kpi.picks.label} value={kpi.picks.text} tone="ink" note={kpi.picks.note} />
      </div>
      {kpi.note ? (
        <p data-slot="kpi-note" className="text-label text-pretty text-muted-foreground">
          {kpi.note}
        </p>
      ) : null}
    </section>
  );
}
