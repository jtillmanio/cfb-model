import { AppShell } from "@/components/shell/app-shell";
import { cn } from "@/lib/utils";

import { PicksPage } from "./picks-page";

// Drawn at the loaded size inside the shell (C7a desktop, C7e phone): the real title and caption,
// the tabs and the filter row as bars, the record strip as a bar at its loaded height and each
// pick as a bar at the loaded height (a card on a phone, 60px from 768). The shell's nav is real
// and its data values are bars. With `wake`, the "Waking up the database…" note shows too
// (page.tsx, after 1.5 s with no answer).

/** Picks in the skeleton: a typical week's. */
const PICKS = 9;

const BAR = "animate-pulse rounded-sm bg-muted motion-reduce:animate-none";

function RowBars() {
  return (
    <div
      data-slot="skeleton-row"
      className={cn(
        "h-30 rounded-lg border bg-card p-3.5",
        "md:flex md:h-15 md:items-center md:gap-4 md:rounded-none md:border-0 md:border-b md:bg-transparent md:px-3",
      )}
    >
      <span className={cn(BAR, "block size-5")} />
      <div className="mt-3 flex flex-col gap-2 md:mt-0">
        <span className={cn(BAR, "block h-3.5 w-40")} />
        <span className={cn(BAR, "block h-3.5 w-56")} />
      </div>
      <span className="hidden flex-1 md:block" />
      <span className={cn(BAR, "mt-6 block h-3.5 w-3/4 md:mt-0 md:w-72")} />
    </div>
  );
}

export function PicksLoading({ wake = false }: { wake?: boolean }) {
  return (
    <AppShell active="picks" path="/picks" shell={null} state="loading" wake={wake}>
      <PicksPage tabs={<span className={cn(BAR, "block h-11 w-full md:h-10 md:w-72")} />}>
        <div
          data-slot="skeleton-strip"
          className="mb-4 flex h-68 flex-col gap-3 rounded-lg border bg-card p-3.5 md:h-44 wide:h-28"
        >
          <span className={cn(BAR, "block h-3.5 w-32")} />
          <span className={cn(BAR, "block h-6 w-64")} />
        </div>
        <div className="mb-3 flex gap-2">
          <span className={cn(BAR, "block h-11 w-28 rounded-full md:h-8 md:w-72")} />
        </div>
        <div role="status" aria-label="Loading this week's picks">
          <div className="md:overflow-hidden md:rounded-lg md:border md:bg-card">
            <div className="hidden h-10 border-b md:block" />
            <div className="flex flex-col gap-2.5 md:block">
              {Array.from({ length: PICKS }, (_, i) => (
                <RowBars key={i} />
              ))}
            </div>
            <div className="h-10" />
          </div>
        </div>
      </PicksPage>
    </AppShell>
  );
}

export default function Loading() {
  return <PicksLoading />;
}
