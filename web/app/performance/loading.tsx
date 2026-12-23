import { AppShell } from "@/components/shell/app-shell";
import { cn } from "@/lib/utils";

import { PerformanceFrame } from "./performance-frame";

// Drawn at the loaded size inside the shell (Loading States board): the real title and caption,
// the scope row, the five tiles, the backtest frame, the units chart and, from 768, the two charts
// and the tables, as bars. A phone gets the summary's blocks and the detail link. The shell's nav is
// real and its data values are bars. With `wake`, the "Waking up the database…" note shows too
// (page.tsx, after 1.5 s with no answer).

const BAR = "animate-pulse rounded-sm bg-muted motion-reduce:animate-none";
const BLOCK = "rounded-lg border bg-card p-3.5";

/** The loaded tables' heights at 1440: tier, week, conference, favorite/underdog. */
const TABLE_HEIGHTS = ["h-63", "h-80", "h-76", "h-44"];

export function PerformanceLoading({ wake = false }: { wake?: boolean }) {
  return (
    <AppShell active="performance" path="/performance" shell={null} state="loading" wake={wake}>
      <PerformanceFrame>
        <div role="status" aria-label="Loading performance" className="flex flex-col gap-4">
          <div data-slot="skeleton-scope" className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
            <span className={cn(BAR, "block h-4 w-24")} />
            <span className={cn(BAR, "block h-11 w-full md:h-11 md:w-56")} />
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 wide:grid-cols-[1.35fr_repeat(4,minmax(0,1fr))]">
            {Array.from({ length: 5 }, (_, i) => (
              <div
                key={i}
                data-slot="skeleton-tile"
                className={cn(BLOCK, "flex h-32 flex-col gap-2", i === 0 && "col-span-2 md:col-span-4 wide:col-span-1")}
              >
                <span className={cn(BAR, "block h-3.5 w-24")} />
                <span className={cn(BAR, "block h-6 w-28")} />
                <span className={cn(BAR, "block h-3 w-32")} />
              </div>
            ))}
          </div>
          <div data-slot="skeleton-backtest" className={cn(BLOCK, "h-105 border-dashed md:h-40")}>
            <span className={cn(BAR, "block h-4 w-72")} />
          </div>
          <div data-slot="skeleton-units" className={cn(BLOCK, "h-157 md:h-88")}>
            <span className={cn(BAR, "block h-4 w-60")} />
          </div>
          <div className="h-11 md:hidden" />
          <div className="hidden gap-4 wide:grid wide:grid-cols-2 md:grid">
            <div data-slot="skeleton-chart" className={cn(BLOCK, "h-102")}>
              <span className={cn(BAR, "block h-4 w-52")} />
            </div>
            <div data-slot="skeleton-chart" className={cn(BLOCK, "h-102")}>
              <span className={cn(BAR, "block h-4 w-40")} />
            </div>
          </div>
          <div className="hidden gap-4 md:grid wide:grid-cols-2 wide:items-start">
            {TABLE_HEIGHTS.map((height, i) => (
              <div key={i} data-slot="skeleton-table" className={cn(BLOCK, height)}>
                <span className={cn(BAR, "block h-4 w-32")} />
              </div>
            ))}
          </div>
        </div>
      </PerformanceFrame>
    </AppShell>
  );
}

export default function Loading() {
  return <PerformanceLoading />;
}
