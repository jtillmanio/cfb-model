import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { bannerText, type BestBin } from "@/lib/best-lines";
import { cn } from "@/lib/utils";

// The one place a cover % learns it is uncalibrated (TASK-087, AC-5; F-04, F-37). Until the shown
// version passes its calibration check the shell's `calibrated` is false (TASK-085, D-190), and
// every cover % in the app is underlined with a dotted line and its screen carries the UNCALIBRATED
// badge; when it passes, all of it goes at once. The pages read `shell.calibrated` once and pass
// it down as a prop (most renderers are server components, so not context). A test fails if a cover
// renderer skips this file, or if the label or the underline appears anywhere else.

const TITLE = "Cover % is not yet calibrated against real results: use it to rank games, not as odds";

/** The dashed UNCALIBRATED chip (Picks Desktop board). */
export function UncalibratedBadge({ className }: { className?: string }) {
  return (
    <span
      data-slot="uncalibrated-badge"
      title="Not yet calibrated against real results"
      className={cn(
        "inline-flex shrink-0 items-center rounded-sm border border-dashed border-input px-1 text-caption font-semibold tracking-wider text-muted-foreground",
        className,
      )}
    >
      UNCALIBRATED
    </span>
  );
}

/** A cover %, dotted-underlined while uncalibrated. `text` is the formatted value (`61%`). */
export function CoverPercent({
  text,
  calibrated,
  className,
}: {
  text: string;
  calibrated: boolean;
  className?: string;
}) {
  return (
    <span
      data-cover-pct=""
      data-calibrated={calibrated ? "true" : "false"}
      title={calibrated ? undefined : TITLE}
      className={cn(!calibrated && "underline decoration-dotted underline-offset-3", className)}
    >
      {text}
    </span>
  );
}

/** A column's or card's label with the badge beside it while uncalibrated (Best lines' Cover % header). */
export function CoverLabel({ calibrated, children }: { calibrated: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {children}
      {calibrated ? null : <UncalibratedBadge />}
    </span>
  );
}

/**
 * The strip at the top of a table of cover %: the badge and one line, where the column is too
 * narrow for a badge of its own (This Week, Picks › Week, Contest). Nothing once calibrated.
 */
export function CalibrationNote({ calibrated, className }: { calibrated: boolean; className?: string }) {
  if (calibrated) return null;
  return (
    <p
      data-slot="calibration-note"
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 border-b bg-muted px-3 py-2 text-caption text-muted-foreground",
        className,
      )}
    >
      <UncalibratedBadge />
      <span>Cover % ranks games; it isn&apos;t proven odds yet.</span>
    </p>
  );
}

/**
 * Best lines' banner (Picks Desktop and Mobile boards): the badge's sentence with the backtest's
 * numbers from the response's calibration bin. A dashed box carrying the badge below 1440, a muted
 * box with its own title at 1440 and up. Nothing once calibrated.
 */
export function CalibrationBanner({ calibrated, bin }: { calibrated: boolean; bin: BestBin | null }) {
  if (calibrated) return null;
  return (
    <div
      data-slot="calibration-banner"
      className="flex items-start gap-2.5 rounded-lg border border-dashed border-input px-3 py-2.5 text-label wide:border-solid wide:border-border wide:bg-muted wide:px-3.5"
    >
      <Info aria-hidden className="mt-0.5 hidden size-4 shrink-0 text-muted-foreground wide:block" />
      <UncalibratedBadge className="wide:hidden" />
      <span className="text-pretty">
        <b className="hidden font-semibold wide:inline">Cover % is uncalibrated. </b>
        <span data-slot="calibration-bin" className="text-muted-foreground">
          {bannerText(bin)}
        </span>
        <span className="text-muted-foreground">
          {" "}
          Use it to rank games, not as odds, until calibration passes in Lab.
        </span>
      </span>
    </div>
  );
}
