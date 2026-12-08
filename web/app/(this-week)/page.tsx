import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachable } from "@/components/shell/api-unreachable";
import { AppShell } from "@/components/shell/app-shell";
import { getSlate } from "@/lib/api";
import { raceWakeNote } from "@/lib/login";
import {
  comingWeek,
  parseSlateView,
  parseWeekParams,
  shownWeek,
  type Slate,
  type SlateMode,
  type SlateWeek,
  slateViewHref,
} from "@/lib/slate";

import { SlateLoading } from "./loading";
import { SlatePage, SlateView } from "./slate";

export const metadata: Metadata = { title: "This Week · CFB Model" };

const REQUEST = "GET /api/py/slate";

type Result = { ok: true; data: Slate } | { ok: false };

// This Week (S-01, TASK-056). The page's one API call carries the shell's data too (D-156), so
// the shell is drawn here, around the content (D-157). A failed call is caught here and drawn on
// the server too ("API unreachable" inside the shell), so the client error boundary never has to
// draw the shell.
//
// The week comes from the URL (TASK-061): `/` is the coming week, `/?season=2026&week=5` another
// one (`&type=postseason` for the postseason); a bad or partial query falls back to the coming week.
// `?view=best` opens Best lines (TASK-087), served from the same call.
export default async function ThisWeek({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Request-time data: never prerendered at build, streamed behind loading.tsx.
  await connection();
  const params = await searchParams;
  const asked = parseWeekParams(params);
  const mode = parseSlateView(params);
  const call: Promise<Result> = getSlate(asked).then(
    (data) => ({ ok: true, data }),
    (error: unknown) => {
      console.error(`${REQUEST} failed`, error);
      return { ok: false };
    },
  );

  // Settled within 1.5 s: draw the page.
  if ((await raceWakeNote(call)) === "ready") return <ThisWeekView result={await call} asked={asked} mode={mode} />;

  // Still waiting: the skeleton with the "Waking up the database…" note, until the same call
  // settles (D-072, D-097). No second call is made.
  return (
    <Suspense fallback={<SlateLoading wake />}>
      <ThisWeekWhenAwake call={call} asked={asked} mode={mode} />
    </Suspense>
  );
}

async function ThisWeekWhenAwake({
  call,
  asked,
  mode,
}: {
  call: Promise<Result>;
  asked: SlateWeek | null;
  mode: SlateMode;
}) {
  return <ThisWeekView result={await call} asked={asked} mode={mode} />;
}

function ThisWeekView({ result, asked, mode }: { result: Result; asked: SlateWeek | null; mode: SlateMode }) {
  if (!result.ok) {
    return (
      <AppShell active="this-week" path={slateViewHref(asked, null, mode)} shell={null} state="error">
        <SlatePage caption="Couldn't load this week's games">
          <ApiUnreachable request={REQUEST} />
        </SlatePage>
      </AppShell>
    );
  }
  const { data } = result;
  const shown = shownWeek(data);
  const coming = comingWeek(data.shell);
  return (
    <AppShell
      active="this-week"
      path={slateViewHref(shown, coming, mode)}
      shell={data.shell}
      state="ready"
      weekNav={{ shown, coming, weeks: data.weeks }}
    >
      <SlateView slate={data} mode={mode} />
    </AppShell>
  );
}
