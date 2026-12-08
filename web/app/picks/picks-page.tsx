import { Clock, History } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { formatThreshold } from "@/lib/format";
import { type PicksTab, picksCaption, picksHref } from "@/lib/picks";
import type { SlateWeek } from "@/lib/slate";
import { cn } from "@/lib/utils";

// Picks (S-07, TASK-086): the page frame the loaded page, the skeleton and the empty states share.
// The tabs are links (`/picks`, `/picks?tab=past`), so only the open tab's panel is rendered and
// the page keeps its one API call; Best lines is the third (`?tab=best`, TASK-087).

export function PicksPage({ tabs, children }: { tabs?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-304 px-4 py-6 md:px-6">
      <header className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-4">
        <div className="flex flex-col gap-1 md:flex-row md:items-baseline md:gap-4">
          <h1 className="text-section font-semibold tracking-[-0.005em] md:text-title">Picks</h1>
          <p className="text-caption text-muted-foreground md:text-body">{picksCaption()}</p>
        </div>
        {tabs}
      </header>
      {children}
    </main>
  );
}

const TAB =
  "inline-flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-4 text-label font-medium md:flex-none";

/** The Week, Best lines and Past weeks tabs, labelled `Week 6 · 9`, `Best lines · 10` and `Past weeks · 5`. */
export function PicksTabs({
  active,
  asked,
  labels,
}: {
  active: PicksTab;
  /** The week asked for in the URL, kept when the tab changes. */
  asked: SlateWeek | null;
  labels: { week: string; best: string; past: string };
}) {
  const link = (tab: PicksTab, label: string) => (
    <Link
      key={tab}
      href={picksHref(asked, tab)}
      prefetch={false}
      aria-current={active === tab ? "page" : undefined}
      data-tab={tab}
      className={cn(
        TAB,
        "rounded-md",
        active === tab ? "bg-accent font-semibold text-foreground" : "text-muted-foreground hover:bg-accent",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Picks views" className="flex gap-1 rounded-lg border bg-card p-1 md:w-auto">
      {link("week", labels.week)}
      {link("best", labels.best)}
      {link("past", labels.past)}
    </nav>
  );
}

const BUTTON =
  "inline-flex h-11 min-w-11 items-center gap-1.5 rounded-md border border-input px-3 text-label font-medium hover:bg-accent";

/** A week with no picks (App States › `nopicks`): the dashed note in place of the list. */
export function NoPicks({ week, threshold }: { week: string; threshold: number | null }) {
  const why =
    threshold === null
      ? "No game qualifies as a pick."
      : `A game becomes a pick when the model's edge clears ${formatThreshold(threshold)} pts. None of ${week}'s lines do.`;
  return (
    <div className="rounded-lg border bg-card p-4">
      <div
        data-slot="no-picks"
        className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-16 text-center"
      >
        <Clock aria-hidden className="size-6 text-muted-foreground" />
        <h2 className="text-panel font-semibold">No picks this week</h2>
        <p className="max-w-125 text-body text-muted-foreground">
          {why} Lines refresh Tue, Thu and Sat mornings, so a pick can still appear if a line moves.
        </p>
      </div>
    </div>
  );
}

/** Past weeks for week 1 (C7d, C7h): nothing is graded yet. */
export function NoPastWeeks({ week, picks, href }: { week: string; picks: number; href: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div
        data-slot="no-past-weeks"
        className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-16 text-center"
      >
        <History aria-hidden className="size-6 text-muted-foreground" />
        <h2 className="text-panel font-semibold">No past weeks yet</h2>
        <p className="max-w-125 text-body text-muted-foreground">
          It&apos;s {week}. Past weeks fill in once this week&apos;s picks are graded, the morning after the
          last game.
        </p>
        <p className="text-label text-muted-foreground">
          {week} · {picks} {picks === 1 ? "pick" : "picks"}
        </p>
        <Link href={href} prefetch={false} className={cn(BUTTON, "mt-3")}>
          See this week&apos;s picks
        </Link>
      </div>
    </div>
  );
}
