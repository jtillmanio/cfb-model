import { History } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { CoverPercent, UncalibratedBadge } from "@/components/cover-percent";
import { sparklinePoints } from "@/components/sparkline";
import { TierBadge } from "@/components/tier-badge";
import type { Explainer, GapView, NumberView, SparkDay } from "@/lib/game";
import { cn } from "@/lib/utils";

// The Number (S-03; Game Detail Desktop / Mobile boards, Game Detail States, Pass C1 C3a–h): the
// market and where it opened, the model's line, the edge with its tier, the cover and win chances
// and what was picked, above the fold, then the gap between the model's margin and the market's.
// One tree laid out per width: below lg the edge leads and the cells pair up (the mobile board),
// from lg the five cells sit in a row with the gap under them (the desktop board).
//
// A live or final game reads "Pregame · frozen at kickoff" with the closing line (TASK-090 serves
// the pregame numbers). No line: "No line", the edge "—" with why, the cover "—". Not a pick: the
// edge is plain muted text with no tier, the cover bar neutral (D-061).

function Cell({ className, children, slot }: { className?: string; children: ReactNode; slot: string }) {
  return (
    <div data-cell={slot} className={cn("flex min-w-0 flex-col gap-1 px-4 py-3.5", className)}>
      {children}
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <span className="text-caption text-muted-foreground">{children}</span>;
}

/** The market's pulls as a small line, the newest dot filled, with the days under it
 *  (decorative: the numbers say it). */
function MarketSpark({ values, days }: { values: number[]; days: SparkDay[] }) {
  if (values.length < 2) return null;
  const width = 200;
  const height = 36;
  const pts = sparklinePoints(values, width, height)
    .split(" ")
    .map((p) => p.split(",").map(Number));
  const last = pts.at(-1)!;
  return (
    <div aria-hidden="true" className="mt-1.5 flex w-full max-w-50 flex-col gap-1">
      <svg data-slot="market-spark" viewBox={`0 0 ${width} ${height}`} className="h-auto w-full overflow-visible">
        <polyline
          points={sparklinePoints(values, width, height)}
          className="fill-none stroke-muted-foreground"
          strokeWidth={1.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx={last.at(0)} cy={last.at(1)} r={3.5} className="fill-foreground" />
      </svg>
      <div data-slot="spark-days" className="relative h-4 text-caption text-muted-foreground">
        {days.map((day) => (
          <span
            key={day.at}
            className={cn(
              "absolute top-0 whitespace-nowrap",
              day.at < 0.09 ? "" : day.at > 0.91 ? "-translate-x-full" : "-translate-x-1/2",
              day.latest && "font-semibold text-foreground",
            )}
            style={{ left: `${day.at * 100}%` }}
          >
            {day.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Gap({ gap }: { gap: GapView }) {
  // Labels sit over their markers. Two markers close together share one label, left one first,
  // over the middle of the pair; a label near an end leans in, so nothing runs past the axis.
  const close = Math.abs(gap.model.at - gap.market.at) < 30;
  const anchor = (at: number) => (at < 15 ? "" : at > 85 ? "-translate-x-full" : "-translate-x-1/2");
  const modelLeft = gap.model.at <= gap.market.at;
  const middle = (gap.model.at + gap.market.at) / 2;
  return (
    <div data-slot="gap" className="relative h-15.5 min-w-0" role="img" aria-label={`${gap.model.label}; ${gap.market.label}; ${gap.edge.label}`}>
      <div className="absolute inset-x-0 top-6.5 h-0.5 bg-input" />
      {gap.ticks.map((t) => (
        <span key={t.label} aria-hidden>
          <span className="absolute top-5.5 h-2.5 w-px bg-input" style={{ left: `${t.at}%` }} />
          <span
            className={cn(
              "absolute top-9.5 text-caption whitespace-nowrap text-muted-foreground",
              t.at < 8 ? "" : t.at > 92 ? "-translate-x-full" : "-translate-x-1/2",
            )}
            style={{ left: `${t.at}%` }}
          >
            {t.label}
          </span>
        </span>
      ))}
      <div
        className="absolute top-6 h-2 rounded-sm bg-edge"
        style={{ left: `${gap.edge.from}%`, width: `${gap.edge.to - gap.edge.from}%` }}
      />
      <span
        className="absolute top-5 -ml-1.75 size-3.5 rounded-full border-2 border-foreground bg-card"
        style={{ left: `${gap.model.at}%` }}
      />
      <span className="absolute top-5 -ml-1.75 size-3.5 rounded-full bg-foreground" style={{ left: `${gap.market.at}%` }} />
      {close ? (
        // On a phone the pair's label is wider than the room either side of its middle, so it sits
        // flush with the nearer end; from md it is centred over the pair.
        <span
          className={cn(
            "absolute top-0 text-caption font-semibold whitespace-nowrap md:right-auto md:left-(--at)",
            middle > 50 ? "right-0" : "left-0",
            middle < 15 ? "md:translate-x-0" : middle > 85 ? "md:-translate-x-full" : "md:-translate-x-1/2",
          )}
          style={{ "--at": `${middle}%` } as CSSProperties}
        >
          <span data-slot={modelLeft ? "gap-model" : "gap-market"}>{modelLeft ? gap.model.label : gap.market.label}</span>
          <span className="text-muted-foreground"> · </span>
          <span data-slot={modelLeft ? "gap-market" : "gap-model"}>{modelLeft ? gap.market.label : gap.model.label}</span>
        </span>
      ) : (
        <>
          <span
            data-slot="gap-model"
            className={cn("absolute top-0 text-caption font-semibold whitespace-nowrap", anchor(gap.model.at))}
            style={{ left: `${gap.model.at}%` }}
          >
            {gap.model.label}
          </span>
          <span
            data-slot="gap-market"
            className={cn("absolute top-0 text-caption font-semibold whitespace-nowrap", anchor(gap.market.at))}
            style={{ left: `${gap.market.at}%` }}
          >
            {gap.market.label}
          </span>
        </>
      )}
      {gap.edge.to - gap.edge.from >= 40 && (
        <span
          aria-hidden
          className="absolute top-0 hidden -translate-x-1/2 text-caption font-semibold whitespace-nowrap text-edge md:inline"
          style={{ left: `${(gap.edge.from + gap.edge.to) / 2}%` }}
        >
          ← {gap.edge.label} →
        </span>
      )}
    </div>
  );
}

export function TheNumber({
  view,
  gap,
  explainer,
  calibrated,
}: {
  view: NumberView;
  gap: GapView | null;
  explainer: Explainer | null;
  calibrated: boolean;
}) {
  const { market, model, edge, cover, win, picked } = view;
  return (
    <section aria-labelledby="the-number" data-slot="the-number" className="overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b px-4 py-2.5 lg:h-11 lg:py-0">
        <h2 id="the-number" className="text-body font-semibold">
          The Number
        </h2>
        <span data-slot="number-sub" className="text-caption text-muted-foreground">
          {view.sub}
        </span>
        <span
          data-slot="picked"
          className="inline-flex basis-full items-center gap-1.5 text-caption text-muted-foreground lg:ml-auto lg:basis-auto"
        >
          <History aria-hidden className="size-3" />
          <span>
            {picked.label}
            {picked.bet && <b className="font-semibold text-foreground"> {picked.bet}</b>}
            {picked.tail && ` · ${picked.tail}`}
          </span>
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-[1.3fr_0.85fr_1.05fr_1fr_1fr]">
        <Cell slot="market" className="order-2 border-r border-b lg:order-1 lg:border-b-0">
          <Label>{market.label}</Label>
          <span
            data-slot="market-value"
            className={cn("text-section font-semibold lg:text-title", !market.hasLine && "text-muted-foreground")}
          >
            {market.value}
          </span>
          <Label>
            <span data-slot="market-sub">{market.sub}</span>
          </Label>
          <MarketSpark values={market.spark} days={market.days} />
        </Cell>

        <Cell slot="model" className="order-3 border-b lg:order-2 lg:border-r lg:border-b-0">
          <Label>Model line</Label>
          <span data-slot="model-value" className="text-section font-semibold lg:text-title">
            {model ? model.value : "—"}
          </span>
          <span className="text-caption text-pretty text-muted-foreground">
            {model ? model.sub : "No prediction for this game"}
          </span>
        </Cell>

        <Cell
          slot="edge"
          className={cn(
            "order-1 col-span-2 border-b lg:order-3 lg:col-span-1 lg:border-r lg:border-b-0",
            edge?.kind === "pick" && "bg-edge/6",
          )}
        >
          <span className={edge?.kind === "pick" ? "hidden lg:inline" : undefined}>
            <Label>Edge</Label>
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:flex-col lg:items-start lg:gap-1">
            {edge === null ? (
              <span className="text-title font-semibold text-muted-foreground">—</span>
            ) : edge.kind === "pick" ? (
              <span className="flex items-center gap-2">
                <span
                  data-slot="edge-pill"
                  className="inline-flex h-8.5 items-center rounded-full bg-edge px-3 text-section font-semibold whitespace-nowrap text-edge-foreground lg:text-title"
                >
                  {edge.text}
                </span>
                <span data-slot="edge-tier">
                  <TierBadge tier={edge.tier} size="lg" />
                </span>
              </span>
            ) : (
              <span data-slot="edge-text" className="text-section font-semibold text-muted-foreground lg:text-title">
                {edge.text}
              </span>
            )}
            {edge && (
              <span className="flex min-w-0 flex-col lg:mt-0.5">
                <span className="text-label font-semibold">{edge.line1}</span>
                <span className="text-caption text-pretty text-muted-foreground">{edge.line2}</span>
              </span>
            )}
          </div>
        </Cell>

        {gap && (
          <div className="order-4 col-span-2 border-b px-4 pt-3.5 pb-1 lg:order-6 lg:col-span-3 lg:border-t lg:border-b-0 lg:pb-4">
            <Gap gap={gap} />
          </div>
        )}
        {explainer && (
          <Explanation
            explainer={explainer}
            className={cn(
              "order-7 col-span-2 border-t px-4 py-3",
              gap ? "lg:flex lg:items-center lg:border-l-0 lg:pl-3 lg:pr-4" : "lg:col-span-5",
            )}
          />
        )}

        <Cell slot="cover" className="order-5 border-r lg:order-4">
          {cover === null ? (
            <>
              <Label>Cover chance</Label>
              <span className="text-title font-semibold text-muted-foreground">—</span>
            </>
          ) : (
            <>
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-caption text-muted-foreground">
                <span>
                  Cover chance
                  {cover.bet && (
                    <>
                      {" · "}
                      <b className="font-semibold whitespace-nowrap text-foreground">{cover.bet}</b>
                    </>
                  )}
                </span>
                {!calibrated && cover.fill !== null && <UncalibratedBadge />}
              </span>
              <span data-slot="cover-value" className="text-section font-semibold lg:text-title">
                {cover.fill === null ? (
                  <span className="text-muted-foreground">{cover.text}</span>
                ) : (
                  <CoverPercent text={cover.text} calibrated={calibrated} />
                )}
              </span>
              <div aria-hidden className="relative mt-1 h-2 rounded-sm bg-secondary">
                {cover.fill !== null && (
                  <span
                    className={cn("absolute inset-y-0 left-0 rounded-sm", cover.pick ? "bg-edge" : "bg-input")}
                    style={{ width: `${cover.fill}%` }}
                  />
                )}
                <span className="absolute -inset-y-1 w-0.5 bg-breakeven" style={{ left: `${cover.breakeven}%` }} />
              </div>
              <span className="text-caption text-muted-foreground">{cover.note}</span>
            </>
          )}
        </Cell>

        <Cell slot="win" className="order-6 lg:order-5">
          <Label>
            Win chance<span className="hidden lg:inline"> (straight up)</span>
          </Label>
          {win === null ? (
            <span className="text-title font-semibold text-muted-foreground">—</span>
          ) : (
            <>
              <span data-slot="win-value" className="flex flex-wrap items-baseline gap-x-3">
                <span className="flex items-baseline gap-1">
                  <span className="text-label font-semibold">{win.favourite}</span>
                  <span className="text-section font-semibold lg:text-title">{win.favouritePct}</span>
                </span>
                <span className="flex items-baseline gap-1 text-muted-foreground">
                  <span className="text-label font-semibold">{win.underdog}</span>
                  <span className="text-body font-semibold lg:text-section">{win.underdogPct}</span>
                </span>
              </span>
              <div aria-hidden className="mt-1 flex h-2 gap-0.5">
                <span className="rounded-l-sm bg-chart-1" style={{ width: `${win.favouriteShare}%` }} />
                <span className="flex-1 rounded-r-sm bg-chart-4" />
              </div>
              <span className="text-caption text-muted-foreground">{win.sub}</span>
            </>
          )}
        </Cell>
      </div>
    </section>
  );
}

function Explanation({ explainer, className }: { explainer: Explainer; className?: string }) {
  return (
    <p data-slot="explainer" className={cn("text-label text-pretty", className)}>
      {explainer.text}
      {explainer.backtest && <span className="text-muted-foreground"> {explainer.backtest}</span>}
    </p>
  );
}
