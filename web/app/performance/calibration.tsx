"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";

import { formatPoints } from "@/lib/format";
import type { CalibrationView } from "@/lib/performance";
import type { Tone } from "@/lib/slate";
import { cn } from "@/lib/utils";

import { BacktestTag } from "./backtest-frame";
import { Marker } from "./units-chart";

// Calibration (F-37, D-071; Performance boards): each backtest bin's predicted cover % against the
// hit rate it actually had, with a dotted Perfect diagonal. Overconfidence (a point under the
// diagonal) is drawn as a gap line in `--neg` (the board's note says red; the file uses `--neg`),
// and the table beside it lists every bin and its gap. Colours are design tokens, never literals.

const HEIGHT = 260;
const MARGIN = { top: 16, right: 24, bottom: 4, left: 4 };
const TICK = { className: "text-caption", fill: "var(--muted-foreground)" };

type Size = { width: number; height: number };

function chartProps(size?: Size) {
  return size
    ? { width: size.width, height: size.height }
    : { responsive: true, style: { width: "100%", height: HEIGHT } };
}

const GAP_TONE: Record<Tone, string> = {
  ink: "text-foreground",
  muted: "text-muted-foreground",
  pos: "text-pos",
  neg: "text-neg",
};

export function Calibration({
  view,
  uncalibrated,
  size,
}: {
  view: CalibrationView;
  /** The version's cover % isn't calibrated yet: Picks and This Week label it, and the note says so. */
  uncalibrated: boolean;
  size?: Size;
}) {
  const [lo, hi] = view.domain;
  const worst = view.gaps.reduce<(typeof view.gaps)[number] | null>(
    (w, g) => (w === null || g.from - g.to < w.from - w.to ? g : w),
    null,
  );
  const description = `Calibration, backtest. ${view.rows.map((r) => `${r.bin} predicted hit ${r.actual}, gap ${r.gap}`).join("; ")}.`;
  return (
    <section
      aria-labelledby="calibration-title"
      data-slot="calibration"
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 id="calibration-title" className="text-panel font-semibold">
          Calibration
        </h2>
        <BacktestTag />
        <span className="text-caption text-muted-foreground">predicted cover % vs actual hit rate</span>
      </div>

      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-start">
        <div role="img" aria-label={description} data-slot="calibration-plot" className="h-65 min-w-0 flex-1">
          <LineChart {...chartProps(size)} data={view.points} margin={MARGIN} accessibilityLayer={false}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              type="number"
              dataKey="x"
              domain={view.domain}
              ticks={view.ticks}
              tickFormatter={(v: number) => formatPoints(v)}
              tick={TICK}
              tickLine={false}
              axisLine={{ stroke: "var(--border)" }}
            />
            <YAxis
              type="number"
              dataKey="y"
              domain={view.domain}
              ticks={view.ticks}
              tickFormatter={(v: number) => `${formatPoints(v)}%`}
              tick={TICK}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <ReferenceLine y={view.breakEven} stroke="var(--breakeven)" strokeDasharray="4 3" strokeWidth={1.5} />
            <ReferenceLine
              segment={[
                { x: lo, y: lo },
                { x: hi, y: hi },
              ]}
              stroke="var(--muted-foreground)"
              strokeDasharray="1 3"
              strokeWidth={1.5}
              ifOverflow="hidden"
            />
            {view.gaps.map((g) => (
              <ReferenceLine
                key={g.x}
                segment={[
                  { x: g.x, y: g.from },
                  { x: g.x, y: g.to },
                ]}
                stroke="var(--neg)"
                strokeWidth={2}
                label={
                  g === worst
                    ? { value: g.text, position: "right", fill: "var(--neg)", className: "text-caption font-semibold" }
                    : undefined
                }
              />
            ))}
            <Line
              dataKey="y"
              type="linear"
              stroke="var(--chart-1)"
              strokeWidth={1.75}
              strokeDasharray="5 3"
              dot={(p: { cx?: number; cy?: number; index?: number }) => <Marker key={p.index} {...p} hollow />}
              activeDot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </div>

        <div className="flex min-w-0 flex-col gap-3 md:w-56 md:shrink-0">
          <ul aria-hidden className="flex flex-col gap-1.5 text-caption text-muted-foreground">
            <li className="flex items-center gap-2">
              <svg width="26" height="8" aria-hidden>
                <line x1="0" y1="4" x2="26" y2="4" stroke="var(--chart-1)" strokeWidth="2" strokeDasharray="5 3" />
              </svg>
              Backtest hit rate
            </li>
            <li className="flex items-center gap-2">
              <svg width="26" height="8" aria-hidden>
                <line x1="0" y1="4" x2="26" y2="4" stroke="var(--muted-foreground)" strokeWidth="2" strokeDasharray="1 3" />
              </svg>
              Perfect calibration
            </li>
            <li className="flex items-center gap-2">
              <svg width="26" height="8" aria-hidden>
                <line x1="0" y1="4" x2="26" y2="4" stroke="var(--breakeven)" strokeWidth="2" strokeDasharray="4 3" />
              </svg>
              Break-even
            </li>
            <li className="flex items-center gap-2">
              <svg width="26" height="10" aria-hidden>
                <line x1="13" y1="0" x2="13" y2="10" stroke="var(--neg)" strokeWidth="2" />
              </svg>
              Overconfidence gap
            </li>
          </ul>
          <table data-slot="gap-table" className="w-full text-label">
            <thead>
              <tr className="text-left text-caption font-medium text-muted-foreground">
                <th scope="col" className="py-1 font-medium">
                  Pred.
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Actual
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Gap
                </th>
              </tr>
            </thead>
            <tbody>
              {view.rows.map((r) => (
                <tr key={r.bin} data-bin={r.bin}>
                  <th scope="row" className="py-1 text-left font-normal">
                    {r.bin}
                  </th>
                  <td className="py-1 text-right">{r.actual}</td>
                  <td className={cn("py-1 text-right font-medium", GAP_TONE[r.tone])}>{r.gap}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {view.note && <p className="text-label text-pretty">{view.note}</p>}
      {uncalibrated && (
        <p className="text-caption text-pretty text-muted-foreground">
          Until this closes, cover % is labelled “uncalibrated” wherever it appears.
        </p>
      )}
    </section>
  );
}
