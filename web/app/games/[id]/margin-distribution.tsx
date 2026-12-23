"use client";

import { Area, AreaChart, ReferenceLine, usePlotArea, useXAxisScale, XAxis, YAxis } from "recharts";

import { formatPercent } from "@/lib/format";
import type { DistributionView } from "@/lib/game";
import { cn } from "@/lib/utils";

import { Explain } from "./math-mode";

// Projected margin (F-05; Game Detail boards, Charts › distribution curve; D-006, D-139): where
// the final score could land, as the response's curve (whole-number margins, centred on the margin
// The Number reads its cover % from), with the model's centre and the market's line marked and the
// area where the model's side covers shaded, each side of the market line labelled with its chance
// to cover and the axis titled with who wins each way. Under it a bar splits the outcomes three ways from the
// favourite's side. The UI draws what the API sent: the curve, the split and the cover % are never
// computed here. The axis is positive for the market favourite (the model's when there is no line).
//
// The chart is a picture of numbers the caption and the bar also give in words, so it is one
// `role="img"` with that text as its label, and Recharts' keyboard layer is off. Colours are design
// tokens (`var(--…)`), never literals (hard rule 7).

/** The chart's share of its 236px box; the axis title takes the rest. */
const HEIGHT = 218;
/** A side label's width per character at caption size, and its gap from a line. */
const CHAR = 6.5;
const GAP = 6;
const MARGIN = { top: 30, right: 14, bottom: 4, left: 14 };
/** A part under this share of the bar is too narrow for its own number; the label row carries it. */
const TINY = 8;
const TICK = { className: "text-caption", fill: "var(--muted-foreground)" };

type Size = { width: number; height: number };

/** `size` draws at a fixed size (tests); otherwise the chart fills its card's width. */
function chartProps(size?: Size) {
  return size
    ? { width: size.width, height: size.height }
    : { responsive: true, style: { width: "100%", height: HEIGHT } };
}

/** A reference line's label above the plot: the left line's ends at it, the right line's starts. */
function LineLabel({
  text,
  anchor,
  strong,
  viewBox,
}: {
  text: string;
  anchor: "start" | "end";
  strong?: boolean;
  viewBox?: { x?: number; y?: number };
}) {
  if (viewBox?.x === undefined || viewBox.y === undefined) return null;
  return (
    <text
      x={viewBox.x + (anchor === "start" ? 5 : -5)}
      y={viewBox.y - 10}
      textAnchor={anchor}
      className={cn("text-caption", strong ? "fill-foreground font-semibold" : "fill-muted-foreground")}
    >
      {text}
    </text>
  );
}

type TickProps = { x?: number; y?: number; payload?: { value: number } };

/** An axis label that stays inside the chart: one on the left edge sits right of its tick, one on the right edge left of it. */
function EdgeTick({
  x = 0,
  y = 0,
  payload,
  domain,
  labels,
}: TickProps & { domain: DistributionView["domain"]; labels: DistributionView["ticks"] }) {
  const value = payload?.value;
  const [first, last] = domain;
  const anchor = value === first ? "start" : value === last ? "end" : "middle";
  return (
    <text x={x} y={y} dy={12} textAnchor={anchor} {...TICK}>
      {labels.find((t) => t.value === payload?.value)?.label ?? ""}
    </text>
  );
}

/** `OU covers` over `65%` low inside the curve, each beside the market line on its own side, and past
 *  the model's line when that one is in the way. A side with no room for its label leaves the number
 *  to the split bar. */
function SideLabels({ view }: { view: DistributionView }) {
  const scale = useXAxisScale();
  const plot = usePlotArea();
  const { sides, model, market, cover, positive } = view;
  const at = market && scale ? Number(scale(market.x)) : NaN;
  const modelAt = scale ? Number(scale(model.x)) : NaN;
  if (!sides || !plot || !Number.isFinite(at)) return null;
  const covering = cover?.side === positive ? "positive" : "negative";
  return (["negative", "positive"] as const).map((key) => {
    const { name, pct } = sides[key];
    const width = Math.max(name.length, pct.length) * CHAR;
    const way = key === "negative" ? -1 : 1;
    // How far out from the market line the model's line is, on this label's side.
    const out = (modelAt - at) * way;
    const from = out > 0 && out < width + 2 * GAP ? modelAt : at;
    const room = key === "negative" ? from - plot.x : plot.x + plot.width - from;
    if (room < width + GAP) return null;
    const x = from + way * (GAP + width / 2);
    return (
      <text
        key={key}
        data-slot="side-label"
        x={x}
        y={plot.y + plot.height - 19}
        textAnchor="middle"
        className={cn("text-caption font-semibold", key === covering ? "fill-foreground" : "fill-muted-foreground")}
      >
        <tspan x={x}>{name}</tspan>
        <tspan x={x} dy={14}>
          {pct}
        </tspan>
      </text>
    );
  });
}

function Curve({ view, size }: { view: DistributionView; size?: Size }) {
  const { model, market, cover } = view;
  // The two labels face away from each other so they never overlap, whichever side is further out.
  const modelLeft = market === null || model.x <= market.x;
  return (
    <AreaChart {...chartProps(size)} data={view.points} margin={MARGIN} accessibilityLayer={false}>
      <XAxis
        type="number"
        dataKey="x"
        domain={view.domain}
        ticks={view.ticks.map((t) => t.value)}
        tickFormatter={(v: number) => view.ticks.find((t) => t.value === v)?.label ?? ""}
        interval={0}
        allowDataOverflow
        tick={<EdgeTick domain={view.domain} labels={view.ticks} />}
        tickLine={false}
        axisLine={{ stroke: "var(--input)" }}
      />
      <YAxis hide domain={[0, "dataMax"]} />
      <Area
        dataKey="p"
        type="monotone"
        stroke="var(--muted-foreground)"
        strokeWidth={1.5}
        fill="var(--chart-5)"
        fillOpacity={0.18}
        dot={false}
        activeDot={false}
        isAnimationActive={false}
      />
      {cover && (
        <Area
          dataKey="cover"
          type="monotone"
          stroke="none"
          fill={cover.pick ? "var(--edge)" : "var(--chart-5)"}
          fillOpacity={0.5}
          dot={false}
          activeDot={false}
          isAnimationActive={false}
        />
      )}
      <ReferenceLine
        x={model.x}
        stroke="var(--muted-foreground)"
        strokeDasharray="4 3"
        strokeWidth={1.5}
        ifOverflow="extendDomain"
        label={<LineLabel text={model.label} anchor={modelLeft ? "end" : "start"} />}
      />
      {market && (
        <ReferenceLine
          x={market.x}
          stroke="var(--foreground)"
          strokeWidth={1.5}
          ifOverflow="extendDomain"
          label={<LineLabel text={market.label} anchor={modelLeft ? "start" : "end"} strong />}
        />
      )}
      <SideLabels view={view} />
    </AreaChart>
  );
}

function Split({ split, pick }: { split: NonNullable<DistributionView["split"]>; pick: boolean }) {
  return (
    <div data-slot="split" className="flex flex-col gap-1">
      <div className="flex h-7 overflow-hidden rounded-sm" aria-hidden>
        {split.parts.map((part) => (
          <div
            key={part.key}
            data-slot="split-part"
            data-key={part.key}
            data-pct={part.pct}
            data-covering={part.covering ? "true" : "false"}
            className={cn(
              "flex items-center justify-center overflow-hidden text-caption font-semibold tabular-nums",
              part.covering ? (pick ? "bg-edge/30" : "bg-chart-5/30") : "bg-muted",
            )}
            style={{ width: `${part.pct}%` }}
          >
            {part.pct >= TINY ? formatPercent(part.pct / 100) : null}
          </div>
        ))}
      </div>
      <div
        data-slot="split-labels"
        className="flex flex-wrap gap-x-4 text-caption text-muted-foreground"
        aria-hidden
      >
        {split.parts.map((part) => (
          <span key={part.key}>
            {part.label}
            {part.pct < TINY ? ` ${formatPercent(part.pct / 100)}` : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

export function MarginDistribution({ view, size }: { view: DistributionView; size?: Size }) {
  const description = `${view.subtitle}. ${view.axisTitle}. ${view.caption}${
    view.split ? ` ${view.split.parts.map((p) => `${p.label} ${formatPercent(p.pct / 100)}`).join(", ")}.` : ""
  }`;
  return (
    <section
      aria-labelledby="margin-distribution"
      data-slot="margin-distribution"
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <span className="flex flex-col">
        <h2 id="margin-distribution" className="text-body font-semibold">
          Projected margin
        </h2>
        <span data-slot="distribution-subtitle" className="text-caption text-muted-foreground">
          {view.subtitle}
        </span>
      </span>
      <div
        role="img"
        aria-label={description}
        data-slot="distribution-chart"
        data-cover={view.cover?.side}
        className="flex min-h-59 min-w-0 flex-col"
      >
        <Curve view={view} size={size} />
        <span data-slot="axis-title" className="text-center text-caption text-muted-foreground">
          {view.axisTitle}
        </span>
      </div>
      {view.split && <Split split={view.split} pick={view.cover?.pick ?? false} />}
      <p data-slot="distribution-caption" className="text-label font-semibold">
        {view.caption}
      </p>
      <Explain plain={view.plain} math={view.math} />
    </section>
  );
}
