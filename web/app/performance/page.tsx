import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachable } from "@/components/shell/api-unreachable";
import { AppShell } from "@/components/shell/app-shell";
import { getPerformance } from "@/lib/api";
import { raceWakeNote } from "@/lib/login";
import {
  parseScope,
  parseView,
  type Performance,
  type PerformanceView,
  performanceHref,
  type Scope,
} from "@/lib/performance";
import { parseWeekParams, type SlateWeek } from "@/lib/slate";

import { PerformanceLoading } from "./loading";
import { PerformanceBody, PerformanceFrame } from "./performance-frame";

export const metadata: Metadata = { title: "Performance · CFB Model" };

const REQUEST = "GET /api/py/performance";

type Result = { ok: true; data: Performance } | { ok: false };
type Asked = { week: SlateWeek | null; scope: Scope; view: PerformanceView };

// Performance (S-08, TASK-089). Like Picks, the page's one API call carries the shell's data too
// (D-156), so the shell is drawn here, around the content (D-157); a failed call is caught here and
// drawn as "API unreachable" inside the shell, with no saved copy (D-096, C8b, C8d).
//
// `?scope=all` is All-time (B9b–d); `?view=detail` is the phone's second screen (D-087); the week
// params are /slate's (`?season=2026&week=5`, `&type=postseason`) and a bad or partial query is the
// shell's current week. The live numbers and the backtest come apart in the response (D-071) and
// are drawn apart.
export default async function PerformanceRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Request-time data: never prerendered at build, streamed behind loading.tsx.
  await connection();
  const params = await searchParams;
  const asked: Asked = { week: parseWeekParams(params), scope: parseScope(params), view: parseView(params) };
  const call: Promise<Result> = getPerformance(asked.week, asked.scope).then(
    (data) => ({ ok: true, data }),
    (error: unknown) => {
      console.error(`${REQUEST} failed`, error);
      return { ok: false };
    },
  );

  // Settled within 1.5 s: draw the page.
  if ((await raceWakeNote(call)) === "ready") return <PerformanceScreen result={await call} asked={asked} />;

  // Still waiting: the skeleton with the "Waking up the database…" note, until the same call
  // settles (D-072, D-097). No second call is made.
  return (
    <Suspense fallback={<PerformanceLoading wake />}>
      <PerformanceWhenAwake call={call} asked={asked} />
    </Suspense>
  );
}

async function PerformanceWhenAwake({ call, asked }: { call: Promise<Result>; asked: Asked }) {
  return <PerformanceScreen result={await call} asked={asked} />;
}

function PerformanceScreen({ result, asked }: { result: Result; asked: Asked }) {
  const path = performanceHref(asked);
  if (!result.ok) {
    return (
      <AppShell active="performance" path={path} shell={null} state="error">
        <PerformanceFrame>
          <ApiUnreachable request={REQUEST} />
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
