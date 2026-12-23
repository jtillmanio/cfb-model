"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";

import { ResultMarker } from "@/components/result-marker";
import { TeamChip } from "@/components/team-chip";
import { TierBadge } from "@/components/tier-badge";
import { activeFilters, type Conferences, filterGroups, NO_FILTERS, type PastGroup, type PastRow } from "@/lib/picks";
import type { Tone } from "@/lib/slate";
import { cn } from "@/lib/utils";

import { usePicksFilters } from "./filters-state";
import { NoMatch, PicksFilters } from "./picks-filters";

// Past weeks (S-07, AC-4): one collapsible group per earlier week, newest first, the newest open
// (`Picks Desktop.dc.html` shows Week 5 expanded). A native <details>, so it opens without script and
// the rows stay in the document. Each header carries the week's W-L-P, units and avg CLV; each row
// the line picked at, the close, CLV, score and result. The numbers are the response's.
// The Week tab's filters narrow each week's rows (TASK-093); the header stays the whole week's.

const TONE: Record<Tone, string> = {
  ink: "text-foreground",
  muted: "text-muted-foreground",
  pos: "text-pos",
  neg: "text-neg",
};

const COLS =
  "md:grid-cols-[28px_minmax(0,1fr)_80px_64px_56px_136px_96px_14px] wide:grid-cols-[28px_minmax(0,1fr)_88px_72px_64px_168px_104px_14px]";
const GRID = cn("md:grid md:items-center md:gap-x-2 md:px-3", COLS);

function Header() {
  const right = "flex justify-end text-right";
  return (
    <div
      data-slot="past-header"
      className={cn("hidden h-9 border-b text-caption font-medium text-muted-foreground", GRID)}
    >
      <span>Tier</span>
      <span>Pick · game</span>
      <span className={right}>Picked at</span>
      <span className={right}>Close</span>
      <span className={right}>CLV</span>
      <span>Score</span>
      <span>Result</span>
      <span />
    </div>
  );
}

function Result({ row }: { row: PastRow }) {
  return (
    <span className="flex items-center gap-2 text-caption">
      {row.result === "void" ? (
        <span className="text-muted-foreground">Void</span>
      ) : (
        <ResultMarker result={row.result} />
      )}
      {row.units ? <span className={cn("font-semibold", TONE[row.unitsTone])}>{row.units}</span> : null}
    </span>
  );
}

function PastItem({ row }: { row: PastRow }) {
  return (
    <Link
      href={row.href}
      prefetch={false}
      data-slot="past-row"
      data-game={row.id}
      data-tier={row.tier ?? ""}
      className={cn(
        "flex flex-col gap-2 rounded-lg border bg-card px-3.5 py-3 active:bg-accent",
        "md:min-h-14 md:gap-0 md:rounded-none md:border-0 md:border-b md:bg-transparent md:py-2 md:hover:bg-accent",
        GRID,
      )}
    >
      <div className="flex items-start justify-between gap-3 md:contents">
        <div className="flex min-w-0 items-start gap-2 md:contents">
          <span className="pt-0.5 md:pt-0">
            <TierBadge tier={row.tier} />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-2">
              <TeamChip
                abbreviation={row.team.abbr}
                logoUrl={row.team.logoUrl}
                color={row.team.color}
                fcs={row.team.fcs}
                hideName
                className="h-5 shrink-0 px-0"
              />
              <span data-cell="bet" className="truncate text-panel font-semibold md:text-body">
                {row.bet}
              </span>
            </span>
            <span className="truncate text-caption text-muted-foreground md:text-label">{row.matchup}</span>
          </div>
        </div>
        <span className="shrink-0 md:hidden">
          <Result row={row} />
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 border-t pt-2 text-caption md:contents md:border-0 md:pt-0">
        <span className="flex flex-col md:block md:text-right">
          <span className="text-muted-foreground md:hidden">Picked at</span>
          <span data-cell="picked-line" className="text-body font-semibold">
            {row.pickedLine}
          </span>
        </span>
        <span className="flex flex-col md:block md:text-right">
          <span className="text-muted-foreground md:hidden">Close</span>
          <span data-cell="close" className="text-body font-semibold">
            {row.close}
          </span>
        </span>
        <span className="flex flex-col md:block md:text-right">
          <span className="text-muted-foreground md:hidden">CLV</span>
          <span data-cell="clv" className={cn("text-body font-semibold", row.clv ? TONE[row.clv.tone === "muted" ? "ink" : row.clv.tone] : "")}>
            {row.clv?.text ?? "—"}
          </span>
        </span>
      </div>
      <span data-cell="score" className="text-caption text-muted-foreground md:pl-2 md:text-label md:text-foreground">
        {row.score}
      </span>
      <span className="hidden md:block">
        <Result row={row} />
      </span>
      <ChevronRight aria-hidden className="hidden size-3.5 text-muted-foreground md:block" />
    </Link>
  );
}

function Group({ group, open, onClear }: { group: PastGroup; open: boolean; /** Null with no filter on. */ onClear: (() => void) | null }) {
  return (
    <details
      data-slot="past-week"
      data-week={group.key}
      open={open}
      className="group/week overflow-hidden rounded-lg border bg-card"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-3.5 py-2 hover:bg-accent md:min-h-12 [&::-webkit-details-marker]:hidden">
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-not-open/week:-rotate-90"
        />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="text-panel font-semibold">{group.label}</span>
          {group.date ? <span className="text-caption text-muted-foreground">{group.date}</span> : null}
        </span>
        <span className="flex shrink-0 items-baseline gap-2.5 text-label md:gap-4 md:text-body">
          <span data-cell="record" className="font-semibold">
            {group.record}
          </span>
          <span data-cell="units" className={cn("font-semibold", TONE[group.units.tone === "muted" ? "ink" : group.units.tone])}>
            {group.units.text}
          </span>
          <span className="hidden text-muted-foreground md:inline">
            CLV <span className="text-foreground">{group.avgClv}</span>
          </span>
          <span className="hidden text-muted-foreground md:inline">
            {group.count} {group.count === 1 ? "pick" : "picks"}
          </span>
        </span>
      </summary>
      <div className="border-t bg-muted p-2.5 md:bg-transparent md:p-0">
        {onClear !== null && group.rows.length === 0 ? (
          <NoMatch onClear={onClear} />
        ) : (
          <>
            <Header />
            <div className="flex flex-col gap-2.5 md:block">
              {group.rows.map((row) => (
                <PastItem key={row.id} row={row} />
              ))}
            </div>
          </>
        )}
        {onClear !== null ? (
          <p data-slot="past-footer" className="px-1 pt-2.5 text-caption text-muted-foreground md:px-3 md:py-2">
            {group.rows.length} of {group.count} picks match filters
          </p>
        ) : null}
      </div>
    </details>
  );
}

export function PastWeeks({
  groups,
  conferences,
  week,
}: {
  groups: PastGroup[];
  conferences: Conferences;
  /** The week on screen, which the filters belong to. */
  week: string;
}) {
  const [filters, setFilters] = usePicksFilters(week);
  const filtered = filterGroups(groups, filters, conferences.named);
  const onClear = activeFilters(filters) > 0 ? () => setFilters(NO_FILTERS) : null;
  return (
    <div data-slot="past-weeks" className="flex flex-col gap-3">
      <PicksFilters
        filters={filters}
        onChange={setFilters}
        conferences={conferences}
        shown={filtered.reduce((total, group) => total + group.rows.length, 0)}
        sort="Newest week first"
      />
      {filtered.map((group, i) => (
        <Group key={group.key} group={group} open={i === 0} onClear={onClear} />
      ))}
      <p className="px-1 text-caption text-muted-foreground">
        Results are live picks only. Backtests live on Performance.
      </p>
    </div>
  );
}
