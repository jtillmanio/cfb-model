"use client";

import { ChevronRight, History } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { CalibrationNote, CoverPercent } from "@/components/cover-percent";
import { EdgePill } from "@/components/edge-pill";
import { ResultMarker } from "@/components/result-marker";
import { TeamChip } from "@/components/team-chip";
import { TierBadge } from "@/components/tier-badge";
import { conferenceOptions, filterRows, type Filters, NO_FILTERS, type PickRow, type RowStatus } from "@/lib/picks";
import type { Tone } from "@/lib/slate";
import { cn } from "@/lib/utils";

import { PicksFilters } from "./picks-filters";

// This week's picks (S-07, AC-1 to AC-3). One tree per pick that CSS lays out by width, as This
// Week's rows are:
//   below 768   a card: tier, pick, edge and status on top, then Picked at / Now / CLV / Cover
//   768 and up  the board's table row; at 1440 the columns widen and the status line gets its room
// The rows arrive in the API's order (tier, then edge now) and keep it. The filters are this
// island's only state, so the page keeps its one API call.

const TONE: Record<Tone, string> = {
  ink: "text-foreground",
  muted: "text-muted-foreground",
  pos: "text-pos",
  neg: "text-neg",
};

const TABLET_COLS = "md:grid-cols-[28px_minmax(0,1fr)_72px_72px_56px_92px_64px_104px_14px]";
const DESKTOP_COLS = "wide:grid-cols-[32px_minmax(0,1fr)_104px_96px_72px_160px_130px_200px_16px]";
const GRID = cn("md:grid md:items-center md:gap-x-2 md:px-3", TABLET_COLS, DESKTOP_COLS);

function HeaderRow() {
  const right = "justify-end text-right";
  return (
    <div
      data-slot="picks-header"
      className={cn("hidden h-10 border-b text-caption font-medium text-muted-foreground", GRID)}
    >
      <span>Tier</span>
      <span>Pick · game</span>
      <span className={cn("flex", right)}>Picked at</span>
      <span className={cn("flex", right)}>Now</span>
      <span title="Closing line value: points gained vs the current line (the closing line once the game kicks)" className={cn("flex", right)}>
        CLV
      </span>
      <span className={cn("flex", right)}>Edge now</span>
      <span className={cn("flex", right)}>Cover</span>
      <span>Status</span>
      <span />
    </div>
  );
}

function Label({ children }: { children: string }) {
  return <span className="text-caption text-muted-foreground md:hidden">{children}</span>;
}

function Cell({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-0.5 px-3 py-2 md:block md:p-0 md:text-right", className)}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function CoverBar({ prob, breakEven }: { prob: number; breakEven: number }) {
  return (
    <span aria-hidden className="relative mt-1 hidden h-1 w-full overflow-hidden rounded-full bg-secondary wide:block">
      <span className="absolute inset-y-0 left-0 bg-muted-foreground" style={{ width: `${Math.round(prob * 100)}%` }} />
      <span className="absolute inset-y-0 w-px bg-foreground" style={{ left: `${Math.round(breakEven * 100)}%` }} />
    </span>
  );
}

/** The status cell: kickoff and To play, the live score and where it stands, or the final. */
function StatusCell({ status }: { status: RowStatus }) {
  switch (status.kind) {
    case "scheduled":
      return (
        <div className="flex flex-col text-caption">
          <span className="text-label font-medium text-foreground">{status.kickoff}</span>
          <span className="text-muted-foreground">To play</span>
        </div>
      );
    case "live":
      return (
        <div className="flex flex-col gap-0.5 text-caption">
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="inline-flex items-center gap-1.5 font-mono font-medium text-live">
              <span aria-hidden className="size-1.5 rounded-full bg-current" />
              {status.clock ?? "Live"}
            </span>
            <span className="text-foreground">{status.score}</span>
          </span>
          <span data-slot="live-note" className={cn("font-medium", TONE[status.tone])}>
            {status.note}
          </span>
        </div>
      );
    case "final":
      return (
        <div className="flex flex-col gap-0.5 text-caption">
          <span className="flex items-center gap-2">
            {status.result === "void" ? (
              <span className="text-muted-foreground">Void</span>
            ) : (
              <ResultMarker result={status.result} showLabel={false} />
            )}
            <span className="text-foreground">{status.score}</span>
          </span>
          <span className="text-muted-foreground">
            Final{status.units ? " · " : ""}
            {status.units ? <span className={TONE[status.unitsTone]}>{status.units}</span> : null}
          </span>
        </div>
      );
    case "other":
      return <span className="text-label font-medium text-muted-foreground">{status.label}</span>;
  }
}

/** The phone card's top-right status: the clock or kickoff, or the result marker with units. */
function CardStatus({ status }: { status: RowStatus }) {
  switch (status.kind) {
    case "scheduled":
      return <span className="text-label font-semibold">{status.kickoff}</span>;
    case "live":
      return (
        <span className="flex flex-col items-end text-caption">
          <span className="inline-flex items-center gap-1.5 font-mono font-medium text-live">
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            {status.clock ?? "Live"}
          </span>
          <span className={cn("font-medium", TONE[status.tone])}>{status.note.split(" · ")[0]}</span>
        </span>
      );
    case "final":
      return (
        <span className="flex flex-col items-end gap-0.5 text-caption">
          {status.result === "void" ? <span className="text-muted-foreground">Void</span> : <ResultMarker result={status.result} showLabel />}
          {status.units ? <span className={cn("font-semibold", TONE[status.unitsTone])}>{status.units}</span> : null}
        </span>
      );
    case "other":
      return <span className="text-label font-medium text-muted-foreground">{status.label}</span>;
  }
}

/** The phone card's footer line: the score and where a live pick stands, or the final score. */
function cardNote(status: RowStatus): string | null {
  if (status.kind === "live") return `${status.score} · ${status.note}`;
  if (status.kind === "final") return `Final · ${status.score}`;
  return null;
}

function PickItem({ row, breakEven, calibrated }: { row: PickRow; breakEven: number; calibrated: boolean }) {
  const note = cardNote(row.status);
  return (
    <Link
      href={row.href}
      prefetch={false}
      data-slot="pick-row"
      data-game={row.id}
      data-tier={row.tier ?? ""}
      className={cn(
        "flex flex-col rounded-lg border bg-card active:bg-accent",
        "md:min-h-15 md:rounded-none md:border-0 md:border-b md:bg-transparent md:py-2 md:hover:bg-accent",
        GRID,
      )}
    >
      <div className="flex items-start justify-between gap-3 px-3.5 pt-3 pb-2.5 md:contents md:p-0">
        <div className="flex min-w-0 items-start gap-2 md:contents">
          <span className="pt-0.5 md:flex md:justify-start md:pt-0">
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
              <span
                data-cell="edge-card"
                className="md:hidden [&_[data-variant]]:h-5.5 [&_[data-variant]]:text-caption"
              >
                <EdgePill
                  edgePts={row.edge.homePts}
                  home={row.edge.home}
                  away={row.edge.away}
                  threshold={row.edge.threshold}
                />
              </span>
            </span>
            <span data-cell="matchup" className="truncate text-caption text-muted-foreground md:text-label">
              {row.matchup}
            </span>
          </div>
        </div>
        <span className="shrink-0 text-right md:hidden">
          <CardStatus status={row.status} />
        </span>
      </div>

      <div className="grid grid-cols-4 gap-0 border-t bg-muted md:contents">
        <Cell label="Picked at" className="md:flex md:flex-col md:items-end">
          <span data-cell="picked-line" className="text-body font-semibold">
            {row.pickedLine}
          </span>
          <span data-cell="picked-when" className="hidden text-caption text-muted-foreground md:block">
            {row.pickedWhen}
          </span>
        </Cell>
        <Cell label={row.now.label === "closed" ? "Closed" : "Now"} className="md:flex md:flex-col md:items-end">
          <span data-cell="now-line" className="text-body font-semibold">
            {row.now.moved ? <span aria-hidden title="Line moved since the pick">↔ </span> : null}
            {row.now.line ?? "—"}
          </span>
          <span data-cell="now-label" className="hidden text-caption text-muted-foreground md:block">
            {row.now.moved && row.now.label !== "closed" ? "moved" : row.now.label}
          </span>
        </Cell>
        <Cell label="CLV" className="md:flex md:flex-col md:items-end">
          <span data-cell="clv" className={cn("text-body font-semibold", row.clv ? TONE[row.clv.tone === "muted" ? "ink" : row.clv.tone] : "")}>
            {row.clv?.text ?? "—"}
          </span>
          <span data-cell="clv-label" className="hidden text-caption text-muted-foreground md:block">
            {row.clv?.label ?? ""}
          </span>
        </Cell>
        <div
          data-cell="edge"
          className={cn(
            "hidden flex-col items-end gap-0.5 md:flex",
            "[&_[data-variant]]:h-6 [&_[data-variant]]:text-label wide:[&_[data-variant]]:h-5 wide:[&_[data-variant]]:text-caption",
          )}
        >
          <EdgePill edgePts={row.edge.homePts} home={row.edge.home} away={row.edge.away} threshold={row.edge.threshold} />
          {row.edge.atPick ? (
            <span data-cell="edge-at-pick" className="text-caption text-muted-foreground">
              at pick {row.edge.atPick}
            </span>
          ) : null}
        </div>
        <Cell label="Cover*" className="md:flex md:flex-col md:items-end">
          <span className="text-body font-semibold">
            <span data-cell="cover">
              <CoverPercent text={row.cover.text} calibrated={calibrated} />
            </span>
          </span>
          {row.cover.was ? (
            <span data-cell="cover-was" className="hidden text-caption text-muted-foreground md:block">
              was <CoverPercent text={row.cover.was} calibrated={calibrated} />
            </span>
          ) : null}
          {row.cover.prob !== null ? <CoverBar prob={row.cover.prob} breakEven={breakEven} /> : null}
        </Cell>
      </div>

      <div data-cell="status" className="hidden md:block md:pl-2">
        <StatusCell status={row.status} />
      </div>
      <ChevronRight aria-hidden className="hidden size-3.5 text-muted-foreground md:block" />
      {note ? (
        <div data-cell="card-note" className="border-t px-3.5 py-2 text-caption text-muted-foreground md:hidden">
          {note}
        </div>
      ) : null}
    </Link>
  );
}

export function WeekPicks({
  rows,
  breakEven,
  footer,
  legend,
  calibrated,
}: {
  rows: PickRow[];
  /** Break-even as a fraction, for the cover bars' tick. */
  breakEven: number;
  /** `9 picks · 1 final · 2 live · 6 to play · avg CLV +0.3` and the legend, printed by `lib/picks.ts`. */
  footer: string;
  legend: string;
  /** `shell.calibrated`: while false, the cover %s are underlined and the strip says they aren't proven odds. */
  calibrated: boolean;
}) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const conferences = conferenceOptions(rows);
  const shown = filterRows(rows, filters, conferences.named);
  return (
    <div data-slot="week-picks">
      <div className="mb-3">
        <PicksFilters filters={filters} onChange={setFilters} conferences={conferences} shown={shown.length} />
      </div>
      <div className="md:overflow-hidden md:rounded-lg md:border md:bg-card">
        <CalibrationNote calibrated={calibrated} className="mb-2.5 rounded-lg border md:mb-0 md:rounded-none md:border-0 md:border-b" />
        <HeaderRow />
        {shown.length === 0 ? (
          <div
            data-slot="no-match"
            className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-12 text-center md:rounded-none md:border-0"
          >
            <History aria-hidden className="size-5 text-muted-foreground" />
            <span className="text-panel font-semibold">No picks match these filters</span>
            <button
              type="button"
              onClick={() => setFilters(NO_FILTERS)}
              className="inline-flex h-11 min-w-11 items-center rounded-md border border-input px-3 text-label font-medium hover:bg-accent"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 md:block">
            {shown.map((row) => (
              <PickItem key={row.id} row={row} breakEven={breakEven} calibrated={calibrated} />
            ))}
          </div>
        )}
        <div className="flex flex-col gap-1 px-1 pt-3 text-caption text-muted-foreground md:min-h-10 md:flex-row md:items-center md:justify-between md:gap-4 md:border-t md:px-3 md:py-2">
          <span data-slot="picks-footer">{footer}</span>
          <span data-slot="picks-legend" className="md:text-right">
            {legend}
          </span>
        </div>
      </div>
    </div>
  );
}
