import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachable } from "@/components/shell/api-unreachable";
import { AppShell } from "@/components/shell/app-shell";
import { getPicks } from "@/lib/api";
import { raceWakeNote } from "@/lib/login";
import {
  breakEven,
  commonPrice,
  conferenceOptions,
  EMPTY_RECORD,
  type Picks,
  type PicksTab,
  parsePicksTab,
  pastGroups,
  picksHref,
  picksLegend,
  picksTabs,
  seasonStrip,
  weekFooter,
  weekRows,
  weekStrip,
} from "@/lib/picks";
import { comingWeek, isShownWeek, parseWeekParams, shownWeek, type SlateWeek } from "@/lib/slate";

import { PicksFiltersWeek } from "./filters-state";
import { PicksLoading } from "./loading";
import { NoPastWeeks, NoPicks, PicksPage, PicksTabs } from "./picks-page";
import { PicksRecordStrip } from "./picks-record-strip";
import { PastWeeks } from "./past-weeks";
import { BestLinesBoard } from "./best-lines";
import { WeekPicks } from "./week-picks";

export const metadata: Metadata = { title: "Picks · CFB Model" };

const REQUEST = "GET /api/py/picks";

type Result = { ok: true; data: Picks } | { ok: false };

// Picks (S-07, TASK-086). Like This Week, the page's one API call carries the shell's data too
// (D-156), so the shell is drawn here, around the content (D-157); a failed call is caught here and
// drawn as "API unreachable" inside the shell, with no saved copy (D-096).
//
// The week comes from the URL as This Week's does (`/picks?season=2026&week=5`, `&type=postseason`);
// a bad or partial query is the coming week. `?tab=past` opens Past weeks, `?tab=best` Best lines.
export default async function PicksRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Request-time data: never prerendered at build, streamed behind loading.tsx.
  await connection();
  const params = await searchParams;
  const asked = parseWeekParams(params);
  const tab = parsePicksTab(params);
  const call: Promise<Result> = getPicks(asked).then(
    (data) => ({ ok: true, data }),
    (error: unknown) => {
      console.error(`${REQUEST} failed`, error);
      return { ok: false };
    },
  );

  // Settled within 1.5 s: draw the page.
  if ((await raceWakeNote(call)) === "ready") return <PicksView result={await call} asked={asked} tab={tab} />;

  // Still waiting: the skeleton with the "Waking up the database…" note, until the same call
  // settles (D-072, D-097). No second call is made.
  return (
    <Suspense fallback={<PicksLoading wake />}>
      <PicksWhenAwake call={call} asked={asked} tab={tab} />
    </Suspense>
  );
}

async function PicksWhenAwake({ call, asked, tab }: { call: Promise<Result>; asked: SlateWeek | null; tab: PicksTab }) {
  return <PicksView result={await call} asked={asked} tab={tab} />;
}

function PicksView({ result, asked, tab }: { result: Result; asked: SlateWeek | null; tab: PicksTab }) {
  if (!result.ok) {
    return (
      <AppShell active="picks" path={picksHref(asked, tab)} shell={null} state="error">
        <PicksPage>
          <ApiUnreachable request={REQUEST} />
        </PicksPage>
      </AppShell>
    );
  }
  const { data } = result;
  const weekNav = {
    shown: shownWeek(data),
    coming: comingWeek(data.shell),
    weeks: data.weeks,
    link: { path: "/picks", tab: tab === "week" ? undefined : tab },
  };
  return (
    <AppShell active="picks" path={picksHref(asked, tab)} shell={data.shell} state="ready" weekNav={weekNav}>
      <PicksContent data={result.data} asked={asked} tab={tab} />
    </AppShell>
  );
}

function PicksContent({ data, asked, tab }: { data: Picks; asked: SlateWeek | null; tab: PicksTab }) {
  const { current } = data;
  const threshold = data.best_lines.min_edge_pts;
  const all = [...(current?.picks ?? []), ...data.past_weeks.flatMap((w) => w.picks)];
  const price = commonPrice(all);
  const season = seasonStrip(data.season_record ?? EMPTY_RECORD, data.season, price);
  const rows = current === null ? [] : weekRows(current.picks, threshold);
  const week = current === null ? null : weekStrip(current.record, current.picks);
  const groups = pastGroups(data.past_weeks);
  // One list for both tabs, so a chip and `Other` mean the same on each.
  const conferences = conferenceOptions([...rows, ...groups.flatMap((g) => g.rows)]);
  const labels = picksTabs(current, rows.length, groups.length, data.best_lines.rows.length);
  const name = current === null ? "this week" : current.season_type === "postseason" ? "Postseason" : `Week ${current.week}`;
  const { calibrated, calibration_bin: bin, model } = data.shell;
  const weekAsked = current === null ? asked : { season: current.season, season_type: current.season_type, week: current.week };

  // What the filters belong to: they survive a tab change and clear on a new week.
  const filtersWeek = weekAsked === null ? "none" : `${weekAsked.season}-${weekAsked.season_type}-${weekAsked.week}`;

  const shown = shownWeek(data);
  const stepped = shown !== null && !isShownWeek(shown, comingWeek(data.shell));

  return (
    <PicksPage tabs={<PicksTabs active={tab} asked={asked} labels={labels} />}>
      <PicksFiltersWeek week={filtersWeek} />
      <PicksRecordStrip season={season} week={week} weekName={stepped ? name : "This week"} />
      {tab === "best" ? (
        <BestLinesBoard
          best={data.best_lines}
          calibrated={calibrated}
          bin={bin}
          version={model?.version ?? null}
          week={name === "this week" ? "This week's" : name}
        />
      ) : tab === "past" ? (
        groups.length === 0 ? (
          <NoPastWeeks week={name} picks={rows.length} href={picksHref(asked, "week")} />
        ) : (
          <PastWeeks groups={groups} conferences={conferences} week={filtersWeek} />
        )
      ) : rows.length === 0 ? (
        <NoPicks week={name} threshold={threshold} />
      ) : (
        <WeekPicks
          rows={rows}
          conferences={conferences}
          week={filtersWeek}
          breakEven={breakEven(price)}
          footer={weekFooter(week!, rows)}
          legend={picksLegend(price)}
          calibrated={calibrated}
        />
      )}
    </PicksPage>
  );
}
