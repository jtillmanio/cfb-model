import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import type { HeaderTeam, HeaderView } from "@/lib/game";
import { logoPath } from "@/lib/logos";
import { cn } from "@/lib/utils";

// Game Detail's frame and header (S-03; Game Detail Desktop / Mobile boards, TASK-091). The loaded
// page, loading.tsx and not-found.tsx share the frame, so the skeleton sits where the page will.
// The header carries the teams with each one's model rank, W-L and record against the spread
// before the game (D-192, TASK-094), the kickoff in ET and the venue; `actions` holds the Plain English / Show the math switch (TASK-092)
// when the game has a prediction to explain. The weather line and the star are later work
// (TASK-091 Follow-ups).

/** The page's column: the breadcrumb back to This Week, then the content. */
export function GameFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-304 flex-col gap-4 px-4 pt-2 pb-8 md:px-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-caption text-muted-foreground">
        <Link
          href="/"
          className="-ml-2 inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-md px-2 text-foreground hover:bg-accent"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          This Week
        </Link>
        <span aria-hidden>/</span>
        <span className="truncate" aria-current="page">
          {title}
        </span>
      </nav>
      {children}
    </main>
  );
}

/** A team's 40px mark: its logo from the app's own /logos (D-154), else a dot in its colour. */
function TeamMark({ team }: { team: HeaderTeam }) {
  const logo = logoPath(team.logoUrl);
  if (logo) {
    return <Image src={logo} unoptimized alt="" width={40} height={40} className="size-8 shrink-0 object-contain md:size-10" />;
  }
  return (
    <span
      aria-hidden
      className={cn("size-8 shrink-0 rounded-full ring-1 ring-border md:size-10", !team.color && "bg-muted")}
      style={team.color ? { backgroundColor: team.color } : undefined}
    />
  );
}

function Team({ team, align }: { team: HeaderTeam; align: "start" | "end" }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2 md:gap-3", align === "end" && "flex-row-reverse text-right md:flex-row md:text-left")}>
      <TeamMark team={team} />
      <div className="flex min-w-0 flex-col">
        <span className={cn("flex items-baseline gap-1.5", align === "end" && "justify-end md:justify-start")}>
          {team.rank !== null && <span className="text-caption text-muted-foreground md:text-label">#{team.rank}</span>}
          <span data-slot="team-name" className="truncate text-body font-semibold md:text-title">
            {team.school}
          </span>
        </span>
        <span data-slot="team-record" className="text-caption text-muted-foreground">
          {team.fcs ? "FCS" : `${team.record} · ${team.ats} ATS`}
        </span>
      </div>
    </div>
  );
}

export function GameHeader({ view, actions }: { view: HeaderView; actions?: ReactNode }) {
  return (
    <header data-slot="game-header" className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:gap-x-5 md:gap-y-2">
      <h1 className="sr-only">{view.title}</h1>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 md:flex md:gap-5">
        <Team team={view.away} align="start" />
        <div className="flex flex-col items-center gap-0.5">
          <span className="text-label text-muted-foreground">{view.separator}</span>
          {view.neutral && (
            <span title="Neutral site" className="rounded-sm border px-1 text-caption font-semibold text-muted-foreground">
              N
            </span>
          )}
        </div>
        <Team team={view.home} align="end" />
      </div>
      <span aria-hidden className="hidden h-10 w-px bg-border md:block" />
      <div
        data-slot="game-when"
        className="flex flex-col items-center gap-0.5 text-caption text-muted-foreground md:items-start md:text-label"
      >
        <span className="font-medium text-foreground">
          {view.status ? (
            <>
              <span className={cn(view.status.startsWith("Live") && "text-live")}>{view.status}</span>
              <span className="font-normal text-muted-foreground"> · {view.kickoff}</span>
            </>
          ) : (
            view.kickoff
          )}
        </span>
        {view.venue && <span>{view.venue}</span>}
      </div>
      {actions && <div className="md:ml-auto">{actions}</div>}
    </header>
  );
}
