"use client";

import { Activity, Ban, Check, ChevronRight, Clock, EyeOff, Scale, Trophy } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { CalibrationBanner, CoverLabel, CoverPercent } from "@/components/cover-percent";
import { TeamChip } from "@/components/team-chip";
import { TierBadge } from "@/components/tier-badge";
import { Badge } from "@/components/ui/badge";
import { Toggle } from "@/components/ui/toggle";
import {
  type BestBin,
  type BestLines,
  type BestRowView,
  type BestSource,
  bestRows,
  emptyKind,
  hiddenSchools,
  shortContestName,
  sourceChips,
  splitAtThreshold,
} from "@/lib/best-lines";
import { formatThreshold } from "@/lib/format";
import { cn } from "@/lib/utils";

// Best lines (S-07 Picks › Best lines, S-01 This Week › Best lines; TASK-087): every upcoming game
// with a line, ranked by the model's cover % at the better of the market's line and the contest's,
// written as the bet, with a dashed cutoff where the pick threshold falls. The rows come from the
// page's one API call (TASK-085); the source chips re-rank on the client from the contest's quotes,
// so choosing "Splash only" makes no second call (journey 5).
//
// One link per game, laid out by width: a card below 1440 (the board's phone layout, which also
// suits a tablet), the board's table from 1440. Which cover %s are underlined, and the banner,
// come from components/cover-percent.tsx (AC-5).

const COLS = "wide:grid-cols-[28px_minmax(0,1fr)_104px_132px_204px_84px_140px_36px_16px]";
const TABLE_ROW = cn("hidden wide:grid wide:items-center wide:gap-x-2.5 wide:px-3", COLS);

function SourceTag({ row }: { row: BestRowView }) {
  if (row.source === "contest") {
    return (
      <span
        data-slot="source-tag"
        title={`${row.sourceLabel} line · you can enter this one`}
        className="inline-flex h-5.5 items-center gap-1 rounded-sm bg-secondary px-2 text-caption font-semibold whitespace-nowrap"
      >
        <Trophy aria-hidden className="size-3" />
        {row.sourceLabel}
      </span>
    );
  }
  return (
    <span
      data-slot="source-tag"
      title="Market consensus line"
      className="inline-flex h-5.5 items-center gap-1 rounded-sm border border-input px-2 text-caption font-semibold whitespace-nowrap"
    >
      <Activity aria-hidden className="size-3" />
      {row.sourceLabel}
    </span>
  );
}

function NotInContest({ row }: { row: BestRowView }) {
  if (row.notInContest === null) return null;
  return (
    <span data-slot="not-in-contest" className="inline-flex items-center gap-1 text-caption font-semibold text-neg">
      <Ban aria-hidden className="size-3" />
      {row.notInContest}
    </span>
  );
}

function Other({ row, calibrated }: { row: BestRowView; calibrated: boolean }) {
  if (row.other === null) {
    return (
      <span data-cell="other" className="text-label text-muted-foreground italic">
        Not in contest
      </span>
    );
  }
  return (
    <span data-cell="other" className="flex min-w-0 flex-col text-label text-muted-foreground">
      <span className="truncate">
        {row.other.text}
        {row.other.cover === null ? null : (
          <>
            {" · "}
            <span className="text-foreground">
              <CoverPercent text={row.other.cover} calibrated={calibrated} />
            </span>
          </>
        )}
      </span>
      {row.other.note ? <span className="text-caption">{row.other.note}</span> : null}
    </span>
  );
}

function Edge({ row, above }: { row: BestRowView; above: boolean }) {
  if (!above) {
    return (
      <span data-cell="edge" className="text-label text-muted-foreground">
        {row.edge.text}
      </span>
    );
  }
  return (
    <span data-cell="edge">
      <Badge variant={row.edge.qualifies ? "edge" : "quiet"} className="h-5.5 text-caption">
        {row.edge.text}
      </Badge>
    </span>
  );
}

function CoverBar({ prob, above }: { prob: number | null; above: boolean }) {
  if (prob === null) return null;
  return (
    <span aria-hidden className="relative h-1.5 w-15 shrink-0 overflow-hidden rounded-sm bg-secondary">
      <span
        className={cn("absolute inset-y-0 left-0", above ? "bg-edge" : "bg-input")}
        style={{ width: `${Math.round(prob * 100)}%` }}
      />
    </span>
  );
}

function Team({ row }: { row: BestRowView }) {
  return (
    <TeamChip
      abbreviation={row.team.abbr}
      logoUrl={row.team.logoUrl}
      color={row.team.color}
      fcs={row.team.fcs}
      hideName
      className="h-5 shrink-0 px-0"
    />
  );
}

/** One game: a link, with the card and the table row as the two layouts CSS picks between. */
function BestRow({ row, above, calibrated }: { row: BestRowView; above: boolean; calibrated: boolean }) {
  return (
    <Link
      href={row.href}
      prefetch={false}
      data-slot="best-row"
      data-game={row.id}
      data-rank={row.rank}
      data-source={row.source}
      data-above={above ? "" : undefined}
      className={cn(
        "flex flex-col border-b bg-card first:rounded-t-lg last:border-b-0 active:bg-accent",
        "wide:min-h-14 wide:hover:bg-accent",
        !above && "text-muted-foreground",
      )}
    >
      {/* Card, below 1440 */}
      <div className="grid min-h-19 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 px-3 py-2.5 wide:hidden">
        <span className="text-center text-panel font-semibold text-muted-foreground">{row.rank}</span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Team row={row} />
            <span data-cell="bet" className={cn("text-panel whitespace-nowrap", above ? "font-semibold text-foreground" : "font-medium")}>
              {row.bet}
            </span>
            <SourceTag row={row} />
          </span>
          <NotInContest row={row} />
          <span className="truncate text-caption text-muted-foreground">
            {row.team.school} {row.game} · {row.kickoff}
          </span>
          <Other row={row} calibrated={calibrated} />
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Edge row={row} above={above} />
          <span className="flex items-center gap-1.5">
            <span data-cell="cover" className={cn("text-body", above && "font-semibold text-foreground")}>
              <CoverPercent text={row.cover.text} calibrated={calibrated} />
            </span>
            {above ? <TierBadge tier={row.tier} /> : <span aria-hidden>—</span>}
          </span>
        </div>
      </div>

      {/* Table row, from 1440 */}
      <div className={TABLE_ROW}>
        <span className="text-center text-body font-semibold text-muted-foreground">{row.rank}</span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <Team row={row} />
            <span className={cn("truncate text-body", above ? "font-semibold text-foreground" : "font-medium")}>
              {row.team.school}
            </span>
          </span>
          <span className="truncate pl-7 text-label text-muted-foreground">
            {row.game} · {row.kickoff}
          </span>
        </span>
        <span data-cell="bet" className={cn("text-body whitespace-nowrap", above ? "font-semibold text-foreground" : "font-medium")}>
          {row.bet}
        </span>
        <span className="flex flex-col items-start gap-0.5">
          <SourceTag row={row} />
          <NotInContest row={row} />
        </span>
        <Other row={row} calibrated={calibrated} />
        <span className="flex justify-end pr-1.5">
          <Edge row={row} above={above} />
        </span>
        <span className="flex items-center gap-2">
          <span data-cell="cover" className={cn("min-w-8 text-right text-body", above && "font-semibold text-foreground")}>
            <CoverPercent text={row.cover.text} calibrated={calibrated} />
          </span>
          <CoverBar prob={row.cover.prob} above={above} />
        </span>
        <span className="flex justify-center">{above ? <TierBadge tier={row.tier} /> : <span aria-hidden>—</span>}</span>
        <ChevronRight aria-hidden className="size-3.5 text-muted-foreground" />
      </div>
    </Link>
  );
}

function TableHeader({ calibrated }: { calibrated: boolean }) {
  return (
    <div
      data-slot="best-header"
      className={cn("h-8 items-center border-b text-caption font-medium text-muted-foreground", TABLE_ROW)}
    >
      <span className="text-center">#</span>
      <span>Pick</span>
      <span>Best line</span>
      <span>Source</span>
      <span>Other source</span>
      <span className="text-right">Edge</span>
      <span className="text-foreground">
        <CoverLabel calibrated={calibrated}>Cover %</CoverLabel>
      </span>
      <span className="text-center">Tier</span>
      <span />
    </div>
  );
}

/** The dashed cutoff (Picks Desktop board): `Pick threshold · edge ≥ 2.5`, and how many fall below it. */
function ThresholdLine({ threshold, below }: { threshold: number; below: number }) {
  return (
    <div
      data-slot="pick-threshold"
      // The board's cutoff: a dashed ink rule above, a plain one below.
      className="-mt-px flex min-h-7.5 flex-wrap items-center gap-x-2.5 border-t border-b border-t-foreground bg-background px-3 py-1 wide:pl-12.5"
      style={{ borderTopStyle: "dashed" }}
    >
      <span className="text-caption font-semibold tracking-wider uppercase">
        Pick threshold · edge ≥ {formatThreshold(threshold)}
      </span>
      {below > 0 ? <span className="text-caption text-muted-foreground">{below} below · shown for comparison</span> : null}
    </div>
  );
}

function EmptyState({
  kind,
  threshold,
  version,
  week,
  contestName,
  action,
}: {
  kind: "noLines" | "bestEmpty";
  threshold: number | null;
  version: string | null;
  week: string;
  contestName: string | null;
  action?: ReactNode;
}) {
  const Icon = kind === "noLines" ? Clock : Scale;
  const t = threshold === null ? "" : formatThreshold(threshold);
  const who = contestName === null ? "market" : `${contestName} or market`;
  return (
    <div className="p-3 wide:p-4">
      <div
        data-slot={kind === "noLines" ? "best-no-lines" : "best-empty"}
        className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-10 text-center wide:py-14"
      >
        <Icon aria-hidden className="size-6 text-muted-foreground" />
        <h3 className="text-panel font-semibold">
          {kind === "noLines" ? "No lines to rank yet" : `Nothing clears ${t} pts right now`}
        </h3>
        <p className="max-w-135 text-body text-muted-foreground">
          {kind === "noLines"
            ? `Best lines needs a market line to bet against. ${week} lines haven't posted; the model's own lines are on the Slate.`
            : `No game has a line, ${who}, where the model's edge reaches ${version ?? "the model"}'s threshold. The closest lines are listed below the cutoff as not picks.`}
        </p>
        <p className="text-label text-muted-foreground">
          {kind === "noLines"
            ? "Checks for new lines with every snapshot"
            : `Threshold from ${version ?? "the model"}'s spec · refreshes with every line snapshot`}
        </p>
        {action}
      </div>
    </div>
  );
}

export function BestLinesBoard({
  best,
  calibrated,
  bin,
  version,
  week,
  heading,
  emptyAction,
}: {
  best: BestLines;
  /** `shell.calibrated`: the label and underline show while it is false. */
  calibrated: boolean;
  /** `shell.calibration_bin`, quoted in the banner. */
  bin: BestBin | null;
  /** `shell.model.version`, for the empty state's copy. */
  version: string | null;
  /** `Week 6`, for the no-lines copy. */
  week: string;
  /** This Week's heading ("Best lines to bet now"); Picks' tab needs none. */
  heading?: ReactNode;
  /** A control for the no-lines state (This Week's link back to the slate). */
  emptyAction?: ReactNode;
}) {
  const [source, setSource] = useState<BestSource>("both");
  const chips = sourceChips(best.contest);
  const contest = best.contest;
  const rows = bestRows(best, source);
  const split = splitAtThreshold(rows, best.min_edge_pts);
  const empty = emptyKind(rows, best.min_edge_pts);
  const hidden = hiddenSchools(best, source);
  const note =
    contest === null
      ? "Market lines. You have no contest, so there's no other line to compare."
      : source === "both"
        ? `The better of ${contest.name}'s line and the market's, game by game.`
        : `${contest.name}'s lines only: market lines can't be entered in the contest.`;

  return (
    <div data-slot="best-lines" data-source={source}>
      {heading ? <div className="mb-3">{heading}</div> : null}
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-2">
        {chips.length > 0 ? (
          <>
            <span className="text-caption text-muted-foreground">Lines from</span>
            <div role="group" aria-label="Lines from" className="flex gap-1.5">
              {chips.map((chip) => (
                <Toggle
                  key={chip.value}
                  variant="chip"
                  pressed={source === chip.value}
                  // A single choice: pressing the pressed chip keeps it.
                  onPressedChange={() => setSource(chip.value)}
                  className="h-11 min-w-11 px-3"
                  data-source={chip.value}
                >
                  {source === chip.value ? <Check aria-hidden className="size-3.5" /> : null}
                  {chip.label}
                </Toggle>
              ))}
            </div>
          </>
        ) : null}
        <span data-slot="source-note" className="text-caption text-muted-foreground">
          {note}
        </span>
      </div>

      <div className="mb-3 empty:hidden">
        <CalibrationBanner calibrated={calibrated} bin={bin} />
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        {empty === "noLines" ? (
          <EmptyState kind="noLines" threshold={best.min_edge_pts} version={version} week={week} contestName={null} action={emptyAction} />
        ) : (
          <>
            <TableHeader calibrated={calibrated} />
            {empty === "bestEmpty" ? (
              <EmptyState
                kind="bestEmpty"
                threshold={best.min_edge_pts}
                version={version}
                week={week}
                contestName={contest === null ? null : shortContestName(contest.name)}
              />
            ) : null}
            <div data-slot="best-rows">
              {split.above.map((row) => (
                <BestRow key={row.id} row={row} above calibrated={calibrated} />
              ))}
              {split.line && best.min_edge_pts !== null ? (
                <ThresholdLine threshold={best.min_edge_pts} below={split.below.length} />
              ) : null}
              {split.below.map((row) => (
                <BestRow key={row.id} row={row} above={false} calibrated={calibrated} />
              ))}
            </div>
          </>
        )}
        {hidden.length > 0 ? (
          <div
            data-slot="best-hidden"
            className="flex min-h-9 items-center gap-2 border-t px-3 py-2 text-caption text-muted-foreground wide:pl-12.5"
          >
            <EyeOff aria-hidden className="size-3.5 shrink-0" />
            Not in the contest, so hidden: {hidden.join(", ")}
          </div>
        ) : null}
        <p className="flex flex-col gap-1 border-t px-3 py-2 text-caption text-muted-foreground wide:min-h-10 wide:flex-row wide:items-center wide:justify-between wide:gap-6 wide:pl-12.5">
          <span data-slot="best-footer" className="text-pretty">
            One row per game, on whichever line gives the model&apos;s side the higher cover %.
            {contest === null ? "" : " Ties go to the contest line. Market lines can't be entered in the contest."}
          </span>
          <span className="wide:whitespace-nowrap">NFL games have no model yet, so they&apos;re on Contest only.</span>
        </p>
      </div>
    </div>
  );
}
