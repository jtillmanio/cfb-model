import type { UnitBar, UnitGroup, UnitsView } from "@/lib/game";
import { cn } from "@/lib/utils";

import { Explain } from "./math-mode";

// Unit matchup (F-05; Game Detail boards, D-073): each offense next to the defense it faces, as
// percentile bars among the FBS teams rated this week, higher better for both. One group per side
// with the ball; the away team's bars use one chart colour and the home team's the other, so a
// bar's team reads without its label. The tick on every bar is the 50th percentile, the average.
// An unrated team (an FCS opponent) has no bar: it says so. The bars are pictures of the ordinals
// beside them, so each bar is one `role="img"` labelled with its words.

const FILL = { away: "bg-chart-1", home: "bg-chart-2" } as const;

function Bar({ bar }: { bar: UnitBar }) {
  return (
    <div
      role="img"
      aria-label={bar.text}
      data-slot="unit-bar"
      data-pct={bar.pct ?? undefined}
      className="grid grid-cols-[5.5rem_minmax(0,1fr)_3.25rem] items-center gap-x-2 text-label"
    >
      <span className="truncate">{bar.name}</span>
      <span className="relative h-2.5 rounded-full bg-muted">
        {bar.pct !== null && (
          <span
            data-slot="unit-fill"
            className={cn("absolute inset-y-0 left-0 rounded-full", FILL[bar.side])}
            style={{ width: `${bar.pct}%` }}
          />
        )}
        <span data-slot="unit-average" className="absolute -inset-y-0.5 left-1/2 w-px bg-foreground/50" />
      </span>
      <span className={cn("text-right tabular-nums", bar.pct === null ? "text-caption text-muted-foreground" : "font-semibold")}>
        {bar.value}
      </span>
    </div>
  );
}

function Group({ group, color }: { group: UnitGroup; color: string | null }) {
  return (
    <div data-slot="unit-group" className="flex min-w-0 flex-col gap-3">
      <h3 className="flex items-center gap-2 text-caption font-semibold tracking-wide text-muted-foreground uppercase">
        <span
          aria-hidden
          className={cn("size-2.5 shrink-0 rounded-full ring-1 ring-border", !color && "bg-muted")}
          style={color ? { backgroundColor: color } : undefined}
        />
        {group.title}
      </h3>
      {group.rows.map((row) => (
        <div key={row.input} data-slot="unit-row" className="flex flex-col gap-1.5">
          <span data-slot="unit-name" className="text-label font-semibold">
            {row.label}
          </span>
          <Bar bar={row.offense} />
          <Bar bar={row.defense} />
        </div>
      ))}
    </div>
  );
}

export function UnitMatchup({ view, colors }: { view: UnitsView; colors?: Record<"home" | "away", string | null> }) {
  return (
    <section
      aria-labelledby="unit-matchup"
      data-slot="unit-matchup"
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <span className="flex flex-col">
        <h2 id="unit-matchup" className="text-body font-semibold">
          Unit matchup
        </h2>
        <span className="text-caption text-muted-foreground">
          Each offense next to the defense it faces · percentile among FBS teams, higher is better for that unit ·
          tick: 50th = average
        </span>
      </span>
      <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
        {view.groups.map((group) => (
          <Group key={group.side} group={group} color={colors?.[group.side] ?? null} />
        ))}
      </div>
      <Explain plain={view.plain} math={view.math} />
    </section>
  );
}
