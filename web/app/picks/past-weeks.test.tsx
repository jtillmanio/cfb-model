// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { pastGroups } from "@/lib/picks";
import { LSU, MISS, pick, type PickWeek } from "@/lib/picks-fixture";

import { PicksFiltersProvider } from "./filters-state";
import { NoPastWeeks, NoPicks, PicksTabs } from "./picks-page";
import { PastWeeks } from "./past-weeks";

// Past weeks (TASK-086 AC-4) and the empty states (AC-5): one collapsible group per earlier week,
// newest first, each header with W-L-P and units; the empty week 1; the no-picks note.

afterEach(cleanup);

const past = (id: number, over = {}) =>
  pick({
    line: -3.5,
    current_spread_home: -5,
    closing_spread_home: -5,
    clv: 1.5,
    clv_so_far: null,
    edge_now: null,
    cover_now: null,
    result: "won",
    units: 1,
    game: { id, status: "final", away: MISS, home: LSU, away_points: 31, home_points: 17, game_date: "2026-10-03", kickoff_at: "2026-10-03T19:30:00Z" },
    ...over,
  });

function week(n: number, picks: ReturnType<typeof past>[], record: Partial<PickWeek["record"]> = {}): PickWeek {
  return {
    season: 2026,
    season_type: "regular",
    week: n,
    record: { wins: 9, losses: 6, pushes: 0, voids: 0, win_pct: 60, units: 2.4, roi_pct: 10, avg_clv: 1.1, live: 0, to_play: 0, ...record },
    picks,
  };
}

const GROUPS = pastGroups([
  week(5, [past(1), past(2, { result: "lost", units: -1.1, clv: -0.5 })]),
  week(4, [past(3)], { wins: 7, losses: 7, pushes: 1, units: -0.7 }),
]);

const show = (groups = GROUPS) =>
  render(
    <PicksFiltersProvider>
      <PastWeeks groups={groups} conferences={{ named: ["SEC"], other: false }} week="2026-regular-6" />
    </PicksFiltersProvider>,
  );

describe("past weeks filtered (TASK-093 AC-3)", () => {
  const mixed = pastGroups([
    week(5, [past(1, { tier: "C" }), past(2, { tier: "A" }), past(3, { tier: "C" })]),
    week(4, [past(4, { tier: "B" })]),
  ]);
  const tierC = () =>
    fireEvent.click(within(screen.getAllByRole("group", { name: "Tier" })[0]).getByRole("button", { name: "C" }));
  const groupsIn = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("details[data-slot=past-week]")];
  const idsIn = (group: HTMLElement) =>
    [...group.querySelectorAll<HTMLElement>("a[data-slot=past-row]")].map((r) => r.dataset.game);
  const footer = (group: HTMLElement) => group.querySelector("[data-slot=past-footer]")?.textContent ?? null;

  it("lists each week's matching picks over an 'N of M picks match filters' footer", () => {
    const { container } = show(mixed);
    expect(groupsIn(container).map(footer)).toEqual([null, null]);
    tierC();
    const [five, four] = groupsIn(container);
    expect(idsIn(five)).toEqual(["1", "3"]);
    expect(footer(five)).toBe("2 of 3 picks match filters");
    expect(idsIn(four)).toEqual([]);
    expect(footer(four)).toBe("0 of 1 picks match filters");
    expect(within(four).getByText("No picks match these filters")).toBeTruthy();
    expect(within(five).queryByText("No picks match these filters")).toBeNull();
    // The header is still the whole week's.
    expect(five.querySelector("summary")?.textContent).toContain("3 picks");
  });

  it("clears from a week with no match", () => {
    const { container } = show(mixed);
    tierC();
    fireEvent.click(within(groupsIn(container)[1]).getByRole("button", { name: "Clear filters" }));
    expect(groupsIn(container).map(idsIn)).toEqual([["1", "2", "3"], ["4"]]);
  });
});

describe("past weeks (AC-4)", () => {
  it("lists one group per week, newest first, each header with W-L-P and units", () => {
    const { container } = show();
    const groups = [...container.querySelectorAll<HTMLElement>("details[data-slot=past-week]")];
    expect(groups.map((g) => g.dataset.week)).toEqual(["regular-5", "regular-4"]);
    expect(groups.map((g) => g.querySelector("[data-cell=record]")?.textContent)).toEqual(["9-6", "7-7-1"]);
    expect(groups.map((g) => g.querySelector("[data-cell=units]")?.textContent)).toEqual(["+2.4u", "−0.7u"]);
  });

  it("opens the newest week and collapses the rest; a header opens its group", () => {
    const { container } = show();
    const [newest, older] = [...container.querySelectorAll<HTMLDetailsElement>("details")];
    expect(newest.open).toBe(true);
    expect(older.open).toBe(false);
    fireEvent.click(within(older).getByText("Week 4"));
    // jsdom runs a summary's activation: the group opens.
    expect(older.open).toBe(true);
  });

  it("lists a week's picks with the line picked at, the close, CLV, score and result", () => {
    const { container } = show();
    const rows = [...container.querySelectorAll<HTMLElement>("details[data-week=regular-5] a[data-slot=past-row]")];
    expect(rows).toHaveLength(2);
    const [won, lost] = rows;
    const text = (row: HTMLElement, name: string) => row.querySelector(`[data-cell=${name}]`)?.textContent;
    expect(text(won, "picked-line")).toBe("+3.5");
    expect(text(won, "close")).toBe("+5");
    expect(text(won, "clv")).toBe("+1.5");
    expect(text(won, "score")).toBe("MISS 31, LSU 17");
    expect(won.textContent).toContain("Covered");
    expect(won.textContent).toContain("+1.0u");
    expect(lost.textContent).toContain("Not covered");
    expect(lost.textContent).toContain("−1.1u");
    expect(text(lost, "clv")).toBe("−0.5");
  });

  it("draws week 1's empty state with a link back to this week's picks", () => {
    render(<NoPastWeeks week="Week 1" picks={7} href="/picks?season=2026&week=1" />);
    expect(screen.getByText("No past weeks yet")).toBeTruthy();
    expect(screen.getByText(/It's Week 1\. Past weeks fill in once this week's picks are graded/)).toBeTruthy();
    expect(screen.getByText("Week 1 · 7 picks")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See this week's picks" }).getAttribute("href")).toBe("/picks?season=2026&week=1");
  });
});

describe("no picks and the tabs (AC-5)", () => {
  it("draws the no-picks note with the version's threshold", () => {
    render(<NoPicks week="Week 7" threshold={2.5} />);
    expect(screen.getByText("No picks this week")).toBeTruthy();
    expect(screen.getByText(/clears 2\.5 pts\. None of Week 7's lines do\./)).toBeTruthy();
  });

  it("names no threshold when the response has none", () => {
    render(<NoPicks week="Week 7" threshold={null} />);
    expect(screen.queryByText(/clears/)).toBeNull();
  });

  it("marks the open tab and keeps the week asked for in the other's link", () => {
    render(
      <PicksTabs
        active="week"
        asked={{ season: 2026, season_type: "regular", week: 5 }}
        labels={{ week: "Week 5 · 9", best: "Best lines · 12", past: "Past weeks · 4" }}
      />,
    );
    const week = screen.getByRole("link", { name: "Week 5 · 9" });
    const pastTab = screen.getByRole("link", { name: "Past weeks · 4" });
    const best = screen.getByRole("link", { name: "Best lines · 12" });
    expect(week.getAttribute("aria-current")).toBe("page");
    expect(pastTab.getAttribute("aria-current")).toBeNull();
    expect(pastTab.getAttribute("href")).toBe("/picks?season=2026&week=5&tab=past");
    expect(best.getAttribute("href")).toBe("/picks?season=2026&week=5&tab=best");
    // The board's order: Week, Best lines, Past weeks.
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Week 5 · 9", "Best lines · 12", "Past weeks · 4"]);
  });
});
