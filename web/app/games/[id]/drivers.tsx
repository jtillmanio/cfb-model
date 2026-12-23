"use client";

import { useState } from "react";

import { signed } from "@/lib/format";
import type { DriverRow, DriversView, Side } from "@/lib/game";
import { cn } from "@/lib/utils";

import { Explain } from "./math-mode";

// Prediction drivers (F-05; Game Detail Desktop / Mobile boards, Charts › waterfall): why the model
// has the number it has. Each row is one thing that moved the margin, in points from the model's
// favourite's side, largest first; in Waterfall each bar starts where the last one
// ended and the last lands on Model margin, in Bars each starts at zero so sizes compare. Every bar
// is the one neutral chart colour (D-071): direction is position and sign plus the "Helps …" chip,
// never colour. The bars are a picture of the points beside them, so they are decorative.

type Mode = "waterfall" | "bars";

const GRID =
  "grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-2 gap-y-1 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto_auto_auto] md:gap-x-3";

/** A percent of the axis for a value from −half to +half, trimmed (`30`, `47.5`). */
function percent(value: number, half: number): string {
  return `${Number((((value + half) / (2 * half)) * 100).toFixed(2))}%`;
}

function span(from: number, to: number, half: number): { left: string; width: string } {
  const width = Math.max((Math.abs(to - from) / (2 * half)) * 100, 0.6);
  return {
    left: percent(Math.min(from, to), half),
    width: `${Number(width.toFixed(2))}%`,
  };
}

function Dot({ color }: { color: string | null }) {
  return (
    <span
      aria-hidden
      className={cn("size-2.5 shrink-0 rounded-full ring-1 ring-border", !color && "bg-muted")}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}

function Chip({ team, color }: { team: string | null; color: string | null }) {
  if (team === null) return <span className="w-14 text-caption text-muted-foreground">Even</span>;
  return (
    <span className="flex w-14 items-center gap-1 text-caption font-semibold">
      <Dot color={color} />
      {team}
    </span>
  );
}

function Track({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div aria-hidden className={cn("relative h-5 min-w-0", className)}>
      <span className="absolute inset-y-0 left-1/2 w-px bg-input" />
      {children}
    </div>
  );
}

function Row({
  row,
  mode,
  half,
  teams,
}: {
  row: DriverRow;
  mode: Mode;
  half: number;
  teams: DriversView["teams"];
}) {
  const from = mode === "bars" ? 0 : row.before;
  const to = mode === "bars" ? row.value : row.after;
  const color = row.side === null ? null : teams[row.side].color;
  return (
    <li data-slot="driver-row" className={cn(GRID, "py-1.5")}>
      <span data-slot="driver-label" className="col-span-4 text-label md:col-span-1">
        {row.label}
      </span>
      <Track>
        <span
          data-slot="driver-bar"
          data-from={from}
          data-to={to}
          className="absolute inset-y-0.5 rounded-xs bg-chart-5"
          style={span(from, to, half)}
        />
      </Track>
      <Chip team={row.team} color={color} />
      <span data-slot="driver-points" className="w-11 text-right text-label font-semibold tabular-nums">
        {row.points}
      </span>
      {mode === "waterfall" ? (
        <span data-slot="driver-running" className="w-14 text-right text-caption text-muted-foreground tabular-nums">
          {row.running}
        </span>
      ) : (
        <span aria-hidden className="w-14" />
      )}
    </li>
  );
}

function Segment({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-label hover:bg-accent",
        on ? "bg-accent font-semibold text-foreground" : "text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function Drivers({ view }: { view: DriversView }) {
  const [mode, setMode] = useState<Mode>("waterfall");
  const { teams, reference, domain: half } = view;
  const against: Side = reference === "home" ? "away" : "home";
  return (
    <section
      aria-labelledby="drivers"
      data-slot="drivers"
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <span className="flex flex-col">
          <h2 id="drivers" className="text-body font-semibold">
            Prediction drivers
          </h2>
          <span className="text-caption text-muted-foreground">{view.subtitle}</span>
        </span>
        <div role="group" aria-label="Drivers view" className="flex overflow-hidden rounded-md border border-input">
          <Segment on={mode === "waterfall"} onClick={() => setMode("waterfall")}>
            Waterfall
          </Segment>
          <span aria-hidden className="w-px bg-input" />
          <Segment on={mode === "bars"} onClick={() => setMode("bars")}>
            Bars
          </Segment>
        </div>
      </div>

      <div data-slot="drivers-legend" className="flex justify-center gap-4 text-caption text-muted-foreground">
        <span className="flex items-center gap-1.5">
          ← Helps {teams[against].abbr}
        </span>
        <span className="flex items-center gap-1.5">
          Helps {teams[reference].abbr} →
        </span>
      </div>

      <div data-slot="drivers-header" className={cn(GRID, "border-b border-border pb-1 text-caption text-muted-foreground")}>
        <span>Matchup</span>
        <span aria-hidden className="hidden md:block" />
        <span className="w-14">Side</span>
        <span className="w-11 text-right">Pts</span>
        <span className="w-14 text-right">{mode === "waterfall" ? "Running" : ""}</span>
      </div>

      <ol className="flex flex-col divide-y divide-border">
        {view.rows.map((row, i) => (
          <Row key={i} row={row} mode={mode} half={half} teams={teams} />
        ))}
      </ol>

      <div data-slot="driver-total" className={cn(GRID, "items-start border-t-2 border-foreground/30 pt-2")}>
        <span className="col-span-4 flex flex-col md:col-span-1">
          <span className="text-label font-semibold">Model margin</span>
          <span className="text-caption text-muted-foreground">{view.total.line}</span>
        </span>
        <div aria-hidden className="relative h-10 min-w-0">
          <Track>
            <span
              className="absolute inset-y-0.5 rounded-xs bg-foreground"
              style={span(0, view.total.value, half)}
            />
          </Track>
          {view.ticks.map((t) => (
            <span
              key={t}
              className="absolute top-5.5 -translate-x-1/2 text-caption text-muted-foreground tabular-nums"
              style={{ left: percent(t, half) }}
            >
              {signed(t, 0)}
            </span>
          ))}
        </div>
        <Chip team={view.total.team} color={teams[reference].color} />
        <span data-slot="driver-total-value" className="w-11 text-right text-body font-semibold tabular-nums">
          {view.total.text}
        </span>
        <span aria-hidden className="w-14" />
      </div>

      <Explain plain={view.plain} math={view.math} />
      {mode === "bars" && (
        <p className="text-caption text-muted-foreground">
          Each bar starts at zero, so you can compare sizes directly.
        </p>
      )}
    </section>
  );
}
