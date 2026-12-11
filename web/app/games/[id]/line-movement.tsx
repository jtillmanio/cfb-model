"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";

import { formatLineNumber } from "@/lib/format";
import { GAME_ZONE, type LineChart as LineChartView, type LinePoint, weekdayOf } from "@/lib/game";

// Line movement (F-06; Game Detail board 2a/2b, "Line movement"): the first Recharts chart (D-006).
// A step line through every line pull the response holds, oldest first: we only know the line when
// the lines job ran, so it holds flat until the next pull. Each change is labelled, kickoff is a
// dashed marker and the line runs on to it dotted, and the current pick's point is marked. A past
// season (D-163) has only the open and the close: two dots joined by a dashed line, captioned as
// such, never an error. Colours are design tokens (`var(--…)`), never literals (hard rule 7).
//
// The chart is a picture of numbers the caption and summary also give in words, so it is one
// `role="img"` with that text as its label, and Recharts' keyboard layer is off.

const HEIGHT = 208;
const MARGIN = { top: 30, right: 18, bottom: 8, left: 6 };
const TICK = { className: "text-caption", fill: "var(--muted-foreground)" };

/** A line from the favourite's side, as an axis reads it: `−7`, `+1`, `PK`. */
function lineLabel(value: number): string {
  return formatLineNumber(value, "home");
}

type Size = { width: number; height: number };

/** Kickoff's label, above the plot and ending at the marker, clear of the line's own labels. */
function KickoffLabel({ text, viewBox }: { text: string; viewBox?: { x?: number; y?: number } }) {
  if (viewBox?.x === undefined || viewBox.y === undefined) return null;
  return (
    <text x={viewBox.x} y={viewBox.y - 12} textAnchor="end" fill="var(--muted-foreground)" className="text-caption">
      {text}
    </text>
  );
}

/** `size` draws at a fixed size (tests); otherwise the chart fills its card's width. */
function chartProps(size?: Size) {
  return size
    ? { width: size.width, height: size.height }
    : { responsive: true, style: { width: "100%", height: HEIGHT } };
}

type DotProps = { cx?: number; cy?: number; index?: number; payload?: LinePoint };

// A change's label sits up and to the right of its dot, clear of the step's upright (which
// meets the dot from above or below) and of the flat run leaving it; the last one leans left.
function StepDot({ cx, cy, index, payload, last }: DotProps & { last: number }) {
  if (cx === undefined || cy === undefined || payload === undefined) return null;
  const isLast = index === last;
  const r = isLast ? 4.5 : payload.changed ? 3.5 : 2.5;
  return (
    <g data-point={payload.label} data-changed={payload.changed ? "true" : "false"}>
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={isLast ? "var(--foreground)" : "var(--card)"}
        stroke={isLast ? "var(--foreground)" : "var(--muted-foreground)"}
        strokeWidth={1.5}
      />
      {payload.labelled && (
        <text
          x={isLast ? cx - 7 : cx + 6}
          y={cy - 7}
          textAnchor={isLast ? "end" : "start"}
          className={isLast ? "fill-foreground text-caption font-semibold" : "fill-muted-foreground text-caption"}
        >
          {payload.label}
        </text>
      )}
    </g>
  );
}

function Steps({ view, size }: { view: Extract<LineChartView, { kind: "steps" }>; size?: Size }) {
  const { points, kickoff, pick } = view;
  const first = points.at(0)!;
  const last = points.at(-1)!;
  const end = kickoff !== null && kickoff > last.t ? kickoff : last.t;
  const tail = kickoff !== null && kickoff > last.t ? [last, { ...last, t: kickoff, changed: false }] : null;
  return (
    <LineChart {...chartProps(size)} data={points} margin={MARGIN} accessibilityLayer={false}>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis
        type="number"
        dataKey="t"
        domain={[first.t, end]}
        ticks={view.dayTicks}
        tickFormatter={(t: number) => weekdayOf(t, GAME_ZONE)}
        tick={TICK}
        tickLine={false}
        axisLine={{ stroke: "var(--border)" }}
        padding={{ left: 14, right: 10 }}
      />
      <YAxis
        type="number"
        dataKey="value"
        reversed
        domain={view.domain}
        ticks={view.yTicks}
        tickFormatter={lineLabel}
        tick={TICK}
        tickLine={false}
        axisLine={false}
        width={36}
      />
      {kickoff !== null && (
        <ReferenceLine
          x={kickoff}
          stroke="var(--input)"
          strokeDasharray="3 3"
          label={<KickoffLabel text={view.kickoffLabel ?? "Kickoff"} />}
        />
      )}
      {tail && (
        <Line
          data={tail}
          dataKey="value"
          type="linear"
          stroke="var(--muted-foreground)"
          strokeWidth={1.5}
          strokeDasharray="2 3"
          dot={false}
          activeDot={false}
          isAnimationActive={false}
        />
      )}
      <Line
        dataKey="value"
        type="stepAfter"
        stroke="var(--foreground)"
        strokeWidth={1.75}
        dot={(props: DotProps) => <StepDot key={props.index} {...props} last={points.length - 1} />}
        activeDot={false}
        isAnimationActive={false}
      />
      {pick && (
        <ReferenceDot
          x={pick.t}
          y={pick.value}
          r={5}
          fill="var(--edge)"
          stroke="var(--card)"
          strokeWidth={2}
          ifOverflow="extendDomain"
        />
      )}
    </LineChart>
  );
}

function OpenClose({ view, size }: { view: Extract<LineChartView, { kind: "openclose" }>; size?: Size }) {
  const data = [
    { x: 0, value: view.open.value, label: `Opened ${view.open.label}` },
    { x: 1, value: view.close.value, label: `Closed ${view.close.label}` },
  ];
  const lo = Math.min(view.open.value, view.close.value);
  const hi = Math.max(view.open.value, view.close.value);
  return (
    <LineChart {...chartProps(size)} data={data} margin={{ ...MARGIN, left: 48, right: 60 }} accessibilityLayer={false}>
      <XAxis type="number" dataKey="x" domain={[0, 1]} hide />
      <YAxis type="number" dataKey="value" reversed domain={[lo - 1, hi + 1]} hide />
      <Line
        dataKey="value"
        type="linear"
        stroke="var(--muted-foreground)"
        strokeWidth={1.5}
        strokeDasharray="4 4"
        dot={(props: { cx?: number; cy?: number; index?: number; payload?: (typeof data)[number] }) =>
          props.cx === undefined || props.cy === undefined || props.payload === undefined ? null : (
            <g key={props.index} data-point={props.payload.label}>
              <circle
                cx={props.cx}
                cy={props.cy}
                r={4}
                fill={props.index === 0 ? "var(--card)" : "var(--foreground)"}
                stroke="var(--foreground)"
                strokeWidth={1.5}
              />
              <text x={props.cx} y={props.cy - 10} textAnchor="middle" className="fill-foreground text-caption font-semibold">
                {props.payload.label}
              </text>
            </g>
          )
        }
        activeDot={false}
        isAnimationActive={false}
      />
    </LineChart>
  );
}

const NOTE = "Each dot is one run of our lines job, so a move between runs shows up at the next dot.";

export function LineMovement({ view, size }: { view: LineChartView; size?: Size }) {
  const description =
    view.kind === "steps" ? `${view.caption}. ${view.summary}` : view.kind === "openclose" ? view.caption : view.caption;
  return (
    <section
      aria-labelledby="line-movement"
      data-slot="line-movement"
      data-kind={view.kind}
      className="flex min-w-0 flex-col gap-2.5 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <div className="flex flex-wrap items-end gap-x-2.5 gap-y-1">
        <span className="flex flex-col">
          <h2 id="line-movement" className="text-body font-semibold">
            Line movement
          </h2>
          <span data-slot="line-caption" className="text-caption text-muted-foreground">
            {view.caption}
          </span>
        </span>
        {view.kind === "steps" && (
          <span aria-hidden className="ml-auto flex items-center gap-2.5 text-caption whitespace-nowrap text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-full border-2 border-muted-foreground" />
              moved
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full border border-muted-foreground" />
              no change
            </span>
            {view.pick && (
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-edge" />
                {view.pick.label}
              </span>
            )}
          </span>
        )}
      </div>
      {view.kind !== "none" && (
        <div role="img" aria-label={description} data-slot="line-chart" className="h-52 min-w-0">
          {view.kind === "steps" ? <Steps view={view} size={size} /> : <OpenClose view={view} size={size} />}
        </div>
      )}
      <p className="text-label text-pretty">
        {view.kind === "steps" ? (
          <>
            {view.summary} <span className="text-muted-foreground">{NOTE}</span>
          </>
        ) : view.kind === "openclose" ? (
          <span className="text-muted-foreground">
            Only the opening and closing lines were kept for past seasons, so there is no movement in between.
          </span>
        ) : (
          <span className="text-muted-foreground">Lines are checked with every run of our lines job; the chart starts with the first one posted.</span>
        )}
      </p>
    </section>
  );
}
