"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";

import { signed } from "@/lib/format";
import type { UnitsView } from "@/lib/performance";
import { cn } from "@/lib/utils";

// Cumulative units (F-09, D-071; Performance boards, Charts): the live line is solid with filled
// markers, the backtest pace dashed with hollow ones and a label, so the two can't be read as one
// number. Series are `--chart-1`, as the Charts board draws them; colours are design tokens (`var(--…)`), never literals (hard rule 7). On a phone the
// weeks are buttons under the chart: tapping one moves the "Through Week N" card, as the mobile
// board does. The chart is a picture of numbers the card, legend and caption also give in words,
// so it is one `role="img"` with those as its label.

const HEIGHT = 256;
const MARGIN = { top: 12, right: 64, bottom: 4, left: 4 };
const TICK = { className: "text-caption", fill: "var(--muted-foreground)" };

type Size = { width: number; height: number };

function chartProps(size?: Size) {
  return size
    ? { width: size.width, height: size.height }
    : { responsive: true, style: { width: "100%", height: HEIGHT } };
}

/** `+5u`, `0`, `−1u`: the axis in whole units. */
function tickLabel(value: number): string {
  return value === 0 ? "0" : `${signed(value, 0)}u`;
}

type DotProps = { cx?: number; cy?: number; index?: number };

/** A point's marker: filled for a live number, hollow for a backtest one (D-071). A function, not
 *  Recharts' dot props, so each marker carries `data-marker` and tests can see which is which. */
export function Marker({ cx, cy, hollow }: DotProps & { hollow: boolean }) {
  if (cx === undefined || cy === undefined) return null;
  return (
    <circle
      data-marker={hollow ? "hollow" : "filled"}
      cx={cx}
      cy={cy}
      r={hollow ? 3.5 : 4}
      fill={hollow ? "var(--card)" : "var(--chart-1)"}
      stroke="var(--chart-1)"
      strokeWidth={1.5}
    />
  );
}

type LabelProps = { x?: number | string; y?: number | string; index?: number };

function EndLabel({ text, last, strong, ...props }: LabelProps & { text: string; last: number; strong: boolean }) {
  if (props.index !== last || typeof props.x !== "number" || typeof props.y !== "number") return null;
  return (
    <text
      x={props.x + 9}
      y={props.y + 4}
      className={cn("text-caption", strong ? "fill-foreground font-semibold" : "fill-muted-foreground")}
    >
      {text}
    </text>
  );
}

export function UnitsChart({ view, title, size }: { view: UnitsView; title: string; size?: Size }) {
  const { points } = view;
  const [picked, setPicked] = useState(points.length - 1);
  const selected = points[Math.min(picked, points.length - 1)];
  const last = points.length - 1;
  const hasPace = points.some((p) => p.pace !== null);
  const description = `${title}. ${points.map((p) => `${p.label} ${p.card.live}`).join(", ")}.`;

  return (
    <section
      aria-labelledby="units-title"
      data-slot="units-chart"
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="units-title" className="text-panel font-semibold">
          {title}
        </h2>
        <span className="text-caption text-muted-foreground">
          Graded weeks only.{view.inProgress ? ` ${view.inProgress}` : ""}
        </span>
        <span aria-hidden className="flex items-center gap-4 text-caption text-muted-foreground md:ml-auto">
          <span className="flex items-center gap-1.5">
            <svg width="22" height="8" aria-hidden>
              <line x1="0" y1="4" x2="22" y2="4" stroke="var(--chart-1)" strokeWidth="2" />
            </svg>
            Live
          </span>
          {hasPace && (
            <span className="flex items-center gap-1.5">
              <svg width="22" height="8" aria-hidden>
                <line x1="0" y1="4" x2="22" y2="4" stroke="var(--chart-1)" strokeWidth="2" strokeDasharray="5 3" />
              </svg>
              Backtest pace
            </span>
          )}
        </span>
      </div>

      {points.length === 1 ? (
        <p
          data-slot="units-empty"
          className="rounded-md border border-dashed px-4 py-10 text-center text-body text-muted-foreground"
        >
          No graded week yet. The line starts when the first week is graded.
        </p>
      ) : (
        <div role="img" aria-label={description} data-slot="units-plot" className="h-64 min-w-0">
          <LineChart {...chartProps(size)} data={points} margin={MARGIN} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} padding={{ left: 8, right: 8 }} />
            <YAxis
              type="number"
              domain={view.domain}
              ticks={view.ticks}
              tickFormatter={tickLabel}
              tick={TICK}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <ReferenceLine y={0} stroke="var(--input)" />
            <ReferenceLine x={selected.label} stroke="var(--input)" strokeDasharray="3 3" className="md:hidden" />
            {hasPace && (
              <Line
                dataKey="pace"
                type="linear"
                stroke="var(--chart-1)"
                strokeWidth={1.75}
                strokeDasharray="6 4"
                dot={(p: DotProps) => <Marker key={p.index} {...p} hollow />}
                activeDot={false}
                isAnimationActive={false}
                label={(p: LabelProps) => <EndLabel {...p} text={view.end?.pace ?? ""} last={last} strong={false} />}
              />
            )}
            <Line
              dataKey="live"
              type="linear"
              stroke="var(--chart-1)"
              strokeWidth={2}
              dot={(p: DotProps) => <Marker key={p.index} {...p} hollow={false} />}
              activeDot={false}
              isAnimationActive={false}
              label={(p: LabelProps) => <EndLabel {...p} text={view.end?.live ?? ""} last={last} strong />}
            />
          </LineChart>
        </div>
      )}

      {points.length > 1 && (
        <div data-slot="week-card" className="flex flex-col gap-2 md:hidden">
          <div role="group" aria-label="Weeks" className="flex flex-wrap gap-1.5">
            {points.map((p, i) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={i === picked}
                onClick={() => setPicked(i)}
                className={cn(
                  "inline-flex h-11 min-w-11 items-center justify-center rounded-md border px-3 text-label font-medium",
                  i === picked ? "border-foreground bg-accent text-foreground" : "text-muted-foreground hover:bg-accent",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex items-start justify-between gap-3 rounded-md bg-muted px-3.5 py-3">
            <span className="flex flex-col">
              <span data-slot="card-title" className="text-body font-semibold">
                {selected.card.title}
              </span>
              <span className="text-label text-muted-foreground">{selected.card.detail}</span>
            </span>
            <span className="flex flex-col items-end">
              <span data-slot="card-live" className="text-body font-semibold text-pos">
                {selected.card.live}
              </span>
              {selected.card.pace && <span className="text-label text-muted-foreground">{selected.card.pace}</span>}
            </span>
          </div>
        </div>
      )}

      {view.paceNote && <p className="text-label text-pretty text-muted-foreground">{view.paceNote}</p>}
    </section>
  );
}
