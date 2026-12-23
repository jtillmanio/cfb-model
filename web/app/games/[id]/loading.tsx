import { AppShell } from "@/components/shell/app-shell";

import { GameFrame } from "./game-header";

// Drawn at the loaded size inside the shell (Loading States board, Game Detail): the header's two
// teams and kickoff, The Number's header row and five cells (two rows of two under the edge below
// lg), the gap line, then the panels' cards (drivers, projected margin, Line movement, recent form, unit matchup)
// at about their heights. The shell's nav is real
// and its data values are bars. With `wake`, the "Waking up the database…" note shows too
// (page.tsx, after 1.5 s with no answer). The pulse stops under reduced motion.

const BAR = "animate-pulse rounded-sm bg-muted motion-reduce:animate-none";

function Bar({ className }: { className: string }) {
  return <span aria-hidden className={`block ${BAR} ${className}`} />;
}

// Line for line with the-number.tsx's Cell: a caption label, the value (title size from lg), a caption
// sub, and in the market cell the sparkline, which sets the row's height.
function NumberCell({ className = "", spark = false }: { className?: string; spark?: boolean }) {
  return (
    <div className={`flex flex-col gap-1 px-4 py-3.5 ${className}`}>
      <Bar className="my-0.5 h-3 w-20" />
      <Bar className="my-0.5 h-6 w-28 lg:my-1" />
      <Bar className="my-0.5 h-3 w-24" />
      {spark && (
        <>
          <Bar className="mt-1.5 h-9 w-full max-w-50" />
          <Bar className="h-4 w-full max-w-50" />
        </>
      )}
    </div>
  );
}

export function GameLoading({ wake = false }: { wake?: boolean }) {
  return (
    <AppShell active="this-week" path="/" shell={null} state="loading" wake={wake}>
      <GameFrame title="Game">
        <div role="status" aria-label="Loading game" className="flex flex-col gap-4">
          <h1 className="sr-only">Game</h1>
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 md:flex md:gap-5">
              {[0, 1].map((i) => (
                <div key={i} className={`flex items-center gap-2 md:gap-3 ${i === 1 ? "order-3 flex-row-reverse md:flex-row" : ""}`}>
                  <span aria-hidden className={`size-8 shrink-0 rounded-full md:size-10 ${BAR}`} />
                  <div className="flex flex-col gap-1.5">
                    <Bar className="h-4 w-20 md:h-6 md:w-28" />
                    <Bar className="h-3 w-10" />
                  </div>
                </div>
              ))}
              <Bar className="order-2 h-4 w-5" />
            </div>
            <div className="flex flex-col items-center gap-1.5 md:items-start">
              <Bar className="h-3.5 w-40" />
              <Bar className="h-3 w-32" />
            </div>
          </div>

          <section className="overflow-hidden rounded-lg border bg-card">
            <div className="flex items-center gap-2.5 border-b px-4 py-2.5 lg:h-11 lg:py-0">
              <span className="text-body font-semibold">The Number</span>
              <Bar className="h-3 w-44" />
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-[1.3fr_0.85fr_1.05fr_1fr_1fr]">
              <NumberCell spark className="order-2 border-r border-b lg:order-1 lg:border-b-0" />
              <NumberCell className="order-3 border-b lg:order-2 lg:border-r lg:border-b-0" />
              <NumberCell className="order-1 col-span-2 border-b lg:order-3 lg:col-span-1 lg:border-r lg:border-b-0" />
              <NumberCell className="order-5 border-r lg:order-4" />
              <NumberCell className="order-6 lg:order-5" />
              <div className="order-4 col-span-2 border-b px-4 pt-3.5 pb-1 lg:order-6 lg:col-span-5 lg:border-t lg:border-b-0 lg:pb-4">
                <Bar className="h-15.5 w-full" />
              </div>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
            <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 pt-3.5 pb-4 lg:col-start-1 lg:row-start-1">
              <span className="text-body font-semibold">Prediction drivers</span>
              <Bar className="h-3 w-48" />
              <Bar className="h-80 w-full" />
              <Bar className="h-3.5 w-3/4" />
            </section>
            <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 pt-3.5 pb-4 lg:col-start-2 lg:row-start-1">
              <span className="text-body font-semibold">Projected margin</span>
              <Bar className="h-3 w-56" />
              <Bar className="h-59 w-full" />
              <Bar className="h-7 w-full" />
              <Bar className="h-3.5 w-3/4" />
            </section>
            <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 pt-3.5 pb-4 lg:col-start-2 lg:row-start-2">
              <span className="text-body font-semibold">Line movement</span>
              <Bar className="h-3 w-56" />
              <Bar className="h-52 w-full" />
              <Bar className="h-3.5 w-3/4" />
            </section>
            <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 pt-3.5 pb-4 lg:col-start-2 lg:row-start-3">
              <span className="text-body font-semibold">Recent form vs the spread</span>
              <Bar className="h-3 w-44" />
              <Bar className="h-32 w-full" />
              <Bar className="h-3.5 w-3/4" />
            </section>
            <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 pt-3.5 pb-4 lg:col-start-1 lg:row-span-3 lg:row-start-2">
              <span className="text-body font-semibold">Unit matchup</span>
              <Bar className="h-3 w-64" />
              <Bar className="h-72 w-full" />
            </section>
          </div>
        </div>
      </GameFrame>
    </AppShell>
  );
}

export default function Loading() {
  return <GameLoading />;
}
