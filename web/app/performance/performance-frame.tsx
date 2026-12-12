import { ArrowLeft, ChevronRight, LineChart as TrendIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ApiUnreachable } from "@/components/shell/api-unreachable";
import { AppShell } from "@/components/shell/app-shell";

import {
  backtestView,
  breakdownTables,
  calibrationView,
  edgeBucketsView,
  kpiView,
  type Performance,
  type PerformanceView,
  performanceHref,
  type Scope,
  statusLine,
  unitsView,
} from "@/lib/performance";
import type { SlateWeek } from "@/lib/slate";
import { cn } from "@/lib/utils";

import { BacktestFrame } from "./backtest-frame";
import { BreakdownTables } from "./breakdowns";
import { Calibration } from "./calibration";
import { EdgeBuckets } from "./edge-buckets";
import { KpiTiles } from "./kpi-tiles";
import { UnitsChart } from "./units-chart";

// Performance (S-08, TASK-089): the frame the loaded page, loading.tsx and the failed call share,
// and the loaded page's body. Phones get two screens (D-087, B9a): the summary (the KPIs, the
// backtest and the units chart, then a link) and the detail (edge buckets, calibration and the
// breakdowns stacked in one column, tables as cards). From 768 up everything is shown. Which
// screen a phone sees is `?view=detail`, drawn on the server by hiding the other with CSS, so the
// page keeps its one API call and no client state.

export function PerformanceFrame({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-304 flex-col gap-4 px-4 py-6 md:px-6">
      <header className="flex flex-col gap-1 md:flex-row md:items-baseline md:gap-4">
        <h1 className="text-section font-semibold tracking-tight md:text-title">Performance</h1>
        <p className="text-caption text-muted-foreground md:text-body">
          Model track record · live picks graded automatically, backtest kept separate
        </p>
      </header>
      {children}
    </main>
  );
}

const SWITCH_LINK =
  "inline-flex min-h-11 min-w-11 flex-1 items-center justify-center rounded-md px-4 text-label font-medium md:flex-none";

/** The Season / All-time switch (B9b–d) and where the numbers run through. */
export function ScopeRow({ data, week, view }: { data: Performance; week: SlateWeek | null; view: PerformanceView }) {
  const link = (scope: Scope, text: string) => (
    <Link
      key={scope}
      href={performanceHref({ week, scope, view })}
      prefetch={false}
      aria-current={data.scope === scope ? "page" : undefined}
      data-scope={scope}
      className={cn(
        SWITCH_LINK,
        data.scope === scope ? "bg-accent font-semibold text-foreground" : "text-muted-foreground hover:bg-accent",
      )}
    >
      {text}
    </Link>
  );
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
      <span className="flex items-center gap-2 text-label font-medium">
        <span aria-hidden className="size-2 rounded-full bg-pos" />
        Live picks
      </span>
      <nav aria-label="Scope" className="flex gap-1 rounded-lg border bg-card p-1">
        {link("season", data.season === null ? "Season" : `${data.season} season`)}
        {link("all", "All-time")}
      </nav>
      <span data-slot="status-line" className="text-label text-muted-foreground">
        {statusLine(data)}
        {data.scope === "all" && data.first_pick_at !== null ? ` · since ${data.first_pick_at.slice(0, 4)}` : ""}
      </span>
    </div>
  );
}

/** A season with no live picks (C8a, C8c): the tiles hold dashes and the backtest is still shown. */
function NoLivePicks() {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div
        data-slot="no-live"
        className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-10 text-center"
      >
        <TrendIcon aria-hidden className="size-6 text-muted-foreground" />
        <h2 className="text-panel font-semibold">No live picks yet</h2>
        <p className="max-w-125 text-body text-muted-foreground">
          The record, units and breakdowns fill in as the model&apos;s picks are graded. Until then, the backtest below is
          what the same rules did on past seasons.
        </p>
      </div>
    </div>
  );
}

/** The detail screen with nothing to draw: no live picks and no published backtest. */
function NothingToBreakDown() {
  return (
    <p data-slot="no-detail" className="rounded-lg border border-dashed px-4 py-10 text-center text-body text-muted-foreground">
      Nothing to break down yet. The edge buckets, calibration and breakdowns fill in once there are live picks or a
      published backtest.
    </p>
  );
}

const DETAIL_LINK =
  "inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-input px-4 text-body font-medium hover:bg-accent md:hidden";

export function PerformanceBody({ data, view, week }: { data: Performance; view: PerformanceView; week: SlateWeek | null }) {
  const kpi = kpiView(data);
  const backtest = backtestView(data);
  const units = unitsView(data);
  const edge = edgeBucketsView(data);
  const calibration = calibrationView(data);
  const tables = breakdownTables(data);
  const noLive = data.record === null;
  const label = data.scope === "all" ? "all-time" : String(data.season ?? "season");
  const uncalibrated = data.backtest?.calibrated === false;

  return (
    <>
      <ScopeRow data={data} week={week} view={view} />
      <div data-part="summary" className={cn("flex flex-col gap-4", view === "detail" && "max-md:hidden")}>
        <KpiTiles kpi={kpi} />
        {noLive && <NoLivePicks />}
        {backtest && <BacktestFrame view={backtest} />}
        <UnitsChart view={units} title={`Cumulative units · live ${label}`} />
        <Link href={performanceHref({ week, scope: data.scope, view: "detail" })} prefetch={false} className={DETAIL_LINK}>
          Edge buckets, calibration &amp; breakdowns
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      <div data-part="detail" className={cn("flex flex-col gap-4", view === "summary" && "max-md:hidden")}>
        <Link
          href={performanceHref({ week, scope: data.scope, view: "summary" })}
          prefetch={false}
          className="-ml-2 inline-flex min-h-11 w-fit min-w-11 items-center gap-1.5 rounded-md px-2 text-label font-medium hover:bg-accent md:hidden"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Performance
        </Link>
        {(edge || calibration) && (
          <div className="grid gap-4 wide:grid-cols-2 wide:items-start">
            {edge && <EdgeBuckets view={edge} />}
            {calibration && <Calibration view={calibration} uncalibrated={uncalibrated} />}
          </div>
        )}
        {!noLive && <BreakdownTables tables={tables} scope={label} />}
        {noLive && !edge && !calibration && <NothingToBreakDown />}
      </div>
    </>
  );
}

export type Result = { ok: true; data: Performance } | { ok: false };
export type Asked = { week: SlateWeek | null; scope: Scope; view: PerformanceView };

/** The page's two outcomes inside the shell: the loaded body, or "API unreachable" (C8b, C8d, D-096). */
export function PerformanceScreen({ result, asked }: { result: Result; asked: Asked }) {
  const path = performanceHref(asked);
  if (!result.ok) {
    return (
      <AppShell active="performance" path={path} shell={null} state="error">
        <PerformanceFrame>
          <ApiUnreachable request="GET /api/py/performance" />
        </PerformanceFrame>
      </AppShell>
    );
  }
  return (
    <AppShell active="performance" path={path} shell={result.data.shell} state="ready">
      <PerformanceFrame>
        <PerformanceBody data={result.data} view={asked.view} week={asked.week} />
      </PerformanceFrame>
    </AppShell>
  );
}
