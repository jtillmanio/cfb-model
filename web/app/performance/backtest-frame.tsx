import type { BacktestRunView, BacktestView } from "@/lib/performance";

// The BACKTEST frame (D-071; Performance boards): the version's published backtest in a dashed,
// hatched frame of its own, so it never reads as a live number and is never added into one. It
// takes only `backtest`, so the live tiles cannot change with it, and it isn't drawn when the
// version has none (AC-2). The break-even and the gap to it are the response's.

const HATCH =
  "bg-[repeating-linear-gradient(135deg,color-mix(in_oklch,var(--border)_50%,transparent)_0_1px,transparent_1px_7px)]";

export function BacktestTag() {
  return (
    <span className="inline-flex items-center rounded-sm border border-dashed border-muted-foreground px-1.5 text-caption font-semibold tracking-widest text-muted-foreground uppercase">
      Backtest
    </span>
  );
}

function Run({ run, breakEven }: { run: BacktestRunView; breakEven: string }) {
  return (
    <div role="group" aria-label={run.summary} data-slot="backtest-run" className="flex min-w-0 flex-col gap-1 rounded-md border border-dashed p-3">
      <span className="text-label text-muted-foreground">{run.title} · ATS win %</span>
      <span className="flex flex-wrap items-baseline gap-x-2.5">
        <span data-stat="backtest-win-pct" className="text-title font-semibold">
          {run.winPct}
        </span>
        <span className="text-caption text-muted-foreground">
          break-even {breakEven} · <b className="font-semibold text-edge">{run.vsBreakEven}</b>
        </span>
      </span>
      <span className="text-caption text-muted-foreground">{run.figures}</span>
    </div>
  );
}

export function BacktestFrame({ view }: { view: BacktestView }) {
  return (
    <section
      aria-label="Backtest"
      data-slot="backtest-frame"
      className={`flex flex-col gap-3 rounded-lg border border-dashed p-3.5 ${HATCH}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <BacktestTag />
        <span className="text-body font-semibold">
          Simulated on past seasons{view.version ? ` with ${view.version}’s rules` : ""}
        </span>
        <span className="text-caption text-muted-foreground">Not live results. Never added to the numbers above.</span>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Run run={view.validation} breakEven={view.breakEven} />
        {view.holdout ? <Run run={view.holdout} breakEven={view.breakEven} /> : null}
        <div data-slot="backtest-mae" className="flex min-w-0 flex-col gap-1 rounded-md border border-dashed p-3">
          <span className="text-label text-muted-foreground">{view.mae.title}</span>
          <span className="flex flex-wrap items-baseline gap-x-2.5">
            <span className="text-title font-semibold">{view.mae.value}</span>
            <span className="text-caption text-muted-foreground">{view.mae.closing}</span>
          </span>
          <span className="text-caption text-muted-foreground">{view.mae.note}</span>
        </div>
      </div>
    </section>
  );
}
