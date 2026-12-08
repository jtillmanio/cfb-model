import { RefreshCw } from "lucide-react";

import { CoverPercent } from "@/components/cover-percent";
import { type ImportPreview, movedRows, movedSummary, movedTitle, teamAbbr, type Tone } from "@/lib/contest";
import { cn } from "@/lib/utils";

import { TeamDot } from "./team-picker";

// RepasteDiff (C2e, Components › Added in pass 2026-10-07): before Confirm, the rows whose contest
// line differs from the week's current one: line then → now, the model's cover % and rank on the
// current lines then on the re-paste's (TASK-079, as the slate ranks them), and whether the move is
// better or worse for the side the game ranks on. Once confirmed, the slate (TASK-073) ranks on the
// new lines.

const TONE: Record<Tone, string> = { muted: "text-muted-foreground", pos: "text-pos", neg: "text-neg" };
const COLUMNS = "md:grid-cols-[minmax(0,1fr)_200px_140px_120px_200px]";

export function RepasteDiff({
  preview,
  picks,
  calibrated,
}: {
  preview: ImportPreview;
  picks: number;
  /** `shell.calibrated`: the cover %s are underlined while false. */
  calibrated: boolean;
}) {
  const moved = movedRows(preview, picks);
  if (moved.length === 0) return null;
  const same = preview.rows.length - moved.length;
  const summary = movedSummary(moved, picks);
  return (
    <section
      data-slot="repaste-diff"
      aria-label="Contest lines that moved"
      className="flex flex-col overflow-hidden rounded-lg border border-input bg-card"
    >
      <div className="flex items-start gap-2.5 border-b px-3.5 py-3">
        <RefreshCw aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-body font-semibold">{movedTitle(preview.changes)}</h2>
          <p className="text-label text-muted-foreground">
            {summary ? `${summary} ` : ""}
            Confirm saves the new lines. Your picks keep the line you picked them at.
            {same > 0 ? ` The other ${same} game${same === 1 ? " is" : "s are"} unchanged.` : ""}
          </p>
        </div>
      </div>
      <div
        className={cn(
          "hidden h-8 items-center gap-x-4 border-b px-3.5 text-caption font-medium text-muted-foreground md:grid",
          COLUMNS,
        )}
      >
        <span>Game</span>
        <span>Contest line, then → now</span>
        <span className="text-right">Cover %</span>
        <span className="text-right">Rank</span>
        <span>For the model&apos;s side</span>
      </div>
      <ul>
        {moved.map((row) => (
          <li
            key={row.index}
            data-slot="moved-row"
            className={cn(
              "grid min-h-11 grid-cols-2 items-center gap-x-4 gap-y-1 border-b px-3.5 py-2 last:border-b-0 md:py-0",
              COLUMNS,
            )}
          >
            <span className="col-span-2 flex min-w-0 items-center gap-1.5 text-label md:col-span-1">
              <TeamDot color={row.away.color} />
              <span className="font-medium whitespace-nowrap">{teamAbbr(row.away)}</span>
              <span className="text-muted-foreground">@</span>
              <TeamDot color={row.home.color} />
              <span className="font-medium whitespace-nowrap">{teamAbbr(row.home)}</span>
            </span>
            <span className="col-span-2 flex items-center gap-1.5 text-label whitespace-nowrap md:col-span-1">
              <span className="text-muted-foreground">{row.was}</span>
              <span aria-label="moved to" className="text-muted-foreground">
                →
              </span>
              <span className="font-semibold">{row.now}</span>
            </span>
            <span aria-label="Cover %" className="flex items-center gap-1.5 text-label whitespace-nowrap md:justify-end">
              {row.cover ? (
                <>
                  <span className="text-muted-foreground">
                    <CoverPercent text={row.cover.was} calibrated={calibrated} />
                  </span>
                  <span aria-hidden className="text-muted-foreground">
                    →
                  </span>
                  <span className="font-semibold">
                    <CoverPercent text={row.cover.now} calibrated={calibrated} />
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </span>
            <span aria-label="Rank" className="flex items-center gap-1.5 text-label whitespace-nowrap md:justify-end">
              {row.rank ? (
                <>
                  <span className="text-muted-foreground">{row.rank.was}</span>
                  <span aria-hidden className="text-muted-foreground">
                    →
                  </span>
                  <span className="font-semibold">{row.rank.now}</span>
                  <span className={cn("w-6 text-caption font-semibold", TONE[row.rank.tone])}>{row.rank.move}</span>
                </>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </span>
            <span
              className={cn(
                "col-span-2 text-caption font-medium whitespace-nowrap md:col-span-1",
                row.verdict ? TONE[row.verdict.tone] : "text-muted-foreground",
              )}
            >
              {row.verdict ? (
                <>
                  <span aria-hidden>{row.verdict.tone === "pos" ? "▲ " : "▼ "}</span>
                  <span>{row.verdict.text}</span>
                </>
              ) : (
                "—"
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
