"use client";

import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, XAxis, YAxis } from "recharts";

import { formatPoints } from "@/lib/format";
import type { EdgeBucketsView } from "@/lib/performance";

import { BacktestTag } from "./backtest-frame";

// Win % by edge bucket (F-37, D-071, D-077; Performance boards): the backtest's pick buckets, so
// the bars are hatched with a dashed outline, the mark of a backtest. The y-axis starts at 50%
// (a coin flip) and says so; the dashed line is break-even. The buckets are for display only
// (D-077): the model's own edge buckets are different. Colours are design tokens, never literals.

const HEIGHT = 240;
const MARGIN = { top: 22, right: 12, bottom: 4, left: 4 };

type Size = { width: number; height: number };

function chartProps(size?: Size) {
  return size
    ? { width: size.width, height: size.height }
    : { responsive: true, style: { width: "100%", height: HEIGHT } };
}

type TickProps = { x?: number | string; y?: number | string; payload?: { value?: string | number } };

/** The y-axis's labels (`50%`): a function so each one carries its value, `data-y-tick`. */
function PercentTick({ x, y, payload }: TickProps) {
  if (typeof x !== "number" || typeof y !== "number" || payload?.value === undefined) return null;
  return (
    <text x={x} y={y} dy={4} textAnchor="end" data-y-tick={payload.value} className="fill-muted-foreground text-caption">
      {formatPoints(Number(payload.value))}%
    </text>
  );
}

/** The bucket's range with its pick count under it (`2.5–3.5` / `512 picks`). */
function BucketTick({ view, ...props }: TickProps & { view: EdgeBucketsView }) {
  if (typeof props.x !== "number" || typeof props.y !== "number") return null;
  const bar = view.bars.find((b) => b.label === props.payload?.value);
  return (
    <text x={props.x} y={props.y + 14} textAnchor="middle" className="text-caption">
      <tspan x={props.x} className="fill-foreground font-medium">
        {bar?.label}
      </tspan>
      <tspan x={props.x} dy="15" className="fill-muted-foreground">
        {bar?.picks}
      </tspan>
    </text>
  );
}

export function EdgeBuckets({ view, size }: { view: EdgeBucketsView; size?: Size }) {
  const description = `Win % by edge bucket, backtest. ${view.bars.map((b) => `${b.label}: ${b.text}`).join(", ")}. Break-even ${view.breakEvenText}.`;
  return (
    <section
      aria-labelledby="buckets-title"
      data-slot="edge-buckets"
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 id="buckets-title" className="text-panel font-semibold">
          Win % by edge bucket
        </h2>
        <BacktestTag />
        <span className="text-caption text-muted-foreground">{view.caption}</span>
      </div>
      <div role="img" aria-label={description} data-slot="buckets-plot" className="h-64 min-w-0">
        <BarChart {...chartProps(size)} data={view.bars} margin={MARGIN} accessibilityLayer={false} barCategoryGap="18%">
          <defs>
            <pattern id="backtest-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="var(--card)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-1)" strokeWidth="2.5" />
            </pattern>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
            interval={0}
            height={44}
            tick={(p: TickProps) => <BucketTick {...p} view={view} />}
          />
          <YAxis
            type="number"
            domain={view.domain}
            ticks={view.ticks}
            allowDataOverflow
            tickFormatter={(v: number) => `${formatPoints(v)}%`}
            tick={(p: TickProps) => <PercentTick {...p} />}
            tickLine={false}
            axisLine={false}
            width={40}
          />
          <ReferenceLine y={view.breakEven} stroke="var(--breakeven)" strokeDasharray="4 3" strokeWidth={1.5} />
          <Bar
            dataKey="winPct"
            fill="url(#backtest-hatch)"
            stroke="var(--chart-1)"
            strokeDasharray="3 2"
            strokeWidth={1.25}
            radius={[2, 2, 0, 0]}
            isAnimationActive={false}
          >
            <LabelList dataKey="text" position="top" className="fill-foreground text-label font-semibold" />
          </Bar>
        </BarChart>
      </div>
      <p className="text-caption text-pretty text-muted-foreground">
        Dashed line = break-even {view.breakEvenText}. Bars start at 50% (a coin flip), stated on the axis. Hatched + dashed
        outline = backtest.
      </p>
    </section>
  );
}
