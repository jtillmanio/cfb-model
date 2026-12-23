// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { conferenceOptions, weekRows } from "@/lib/picks";
import { LSU, OSU, pick, PUR } from "@/lib/picks-fixture";

import { PicksFiltersProvider } from "./filters-state";
import { WeekPicks } from "./week-picks";

// This week's picks (TASK-086 AC-1 to AC-3): rows in the response's order, each cell the
// response's number, a live pick never lost, and the filters leaving exactly the matching picks.

afterEach(cleanup);

const PICKS = [
  pick({ tier: "A", side: "away", line: -6.5, game: { id: 1 } }),
  pick({ tier: "B", game: { id: 2 } }), // Ole Miss: +2.5, now +3.5, CLV −1.0 so far
  pick({
    tier: "B",
    side: "home",
    line: -27.5,
    current_spread_home: -27.5,
    clv_so_far: 0,
    edge_now: 3.7,
    edge_at_pick: 3.7,
    cover_now: 0.59,
    cover_at_pick: 0.59,
    result: "lost", // a live pick is never shown as lost, whatever the grade says
    game: { id: 3, away: PUR, home: OSU, status: "in_progress", period: 3, clock: "09:12", away_points: 3, home_points: 24 },
  }),
  pick({
    tier: "C",
    side: "away",
    line: 4, // the away team lays 4: a favourite
    result: "won",
    units: 1,
    closing_spread_home: -3.5,
    clv: 0.5,
    game: { id: 4, status: "final", away_points: 27, home_points: 24 },
  }),
  pick({ tier: "C", game: { id: 5, home: LSU } }),
];

function renderWeek(calibrated = false) {
  const picked = weekRows(PICKS, 2.5);
  return render(
    <PicksFiltersProvider>
      <WeekPicks
        rows={picked}
        conferences={conferenceOptions(picked)}
        week="2026-regular-6"
        breakEven={110 / 210}
        footer="5 picks · 1 final"
        legend="CLV = points"
        calibrated={calibrated}
      />
    </PicksFiltersProvider>,
  );
}

const rows = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("a[data-slot=pick-row]")];
const ids = (container: HTMLElement) => rows(container).map((r) => r.dataset.game);
const cell = (row: HTMLElement, name: string) => row.querySelector(`[data-cell=${name}]`)?.textContent;

describe("rows (AC-1, AC-2)", () => {
  it("lists every pick in the response's order, each a link to its game", () => {
    const { container } = renderWeek();
    expect(ids(container)).toEqual(["1", "2", "3", "4", "5"]);
    expect(rows(container)[1].getAttribute("href")).toBe("/games/2");
  });

  it("reads the Ole Miss row: MISS +2.5, picked Sun 6:10 AM, now +3.5 (moved), CLV −1.0 so far", () => {
    const { container } = renderWeek();
    const miss = rows(container)[1];
    expect(cell(miss, "bet")).toBe("MISS +2.5");
    expect(cell(miss, "matchup")).toBe("Ole Miss @ LSU · Sat 3:30 PM");
    expect(cell(miss, "picked-line")).toBe("+2.5");
    expect(cell(miss, "picked-when")).toBe("Sun 6:10 AM");
    expect(cell(miss, "now-line")).toContain("+3.5");
    expect(cell(miss, "now-label")).toBe("moved");
    expect(cell(miss, "clv")).toBe("−1.0");
    expect(cell(miss, "clv-label")).toBe("so far");
    expect(cell(miss, "edge-at-pick")).toBe("at pick +3.9 MISS");
    expect(cell(miss, "cover")).toBe("62%");
    expect(cell(miss, "cover-was")).toBe("was 60%");
    expect(miss.querySelector("[data-cell=edge] [data-variant]")?.textContent).toBe("+4.9 MISS");
  });

  it("a live pick shows its score and clock and where it stands, never a lost marker", () => {
    const { container } = renderWeek();
    const live = rows(container)[2];
    const status = live.querySelector("[data-cell=status]")!;
    expect(status.textContent).toContain("Q3 9:12");
    expect(status.textContent).toContain("OSU 24, PUR 3");
    expect(within(status as HTMLElement).getByText("Not covering · needs 28+")).toBeTruthy();
    expect(live.textContent).not.toMatch(/Not covered|Lost/);
  });

  it("a final pick shows its score, the result marker and the units", () => {
    const { container } = renderWeek();
    const final = rows(container)[3];
    const status = final.querySelector("[data-cell=status]")!;
    expect(status.textContent).toContain("MISS 27, LSU 24");
    expect(status.textContent).toContain("Final · +1.0u");
    expect(within(status as HTMLElement).getByText("Covered")).toBeTruthy();
  });

  it("prints the footer and the legend", () => {
    renderWeek();
    expect(screen.getByText("5 picks · 1 final")).toBeTruthy();
    expect(screen.getByText("CLV = points")).toBeTruthy();
  });
});

describe("filters (AC-3)", () => {
  const press = (name: string) => fireEvent.click(screen.getAllByRole("button", { name, pressed: false })[0]);

  it("choosing tier C leaves exactly the tier-C picks", () => {
    const { container } = renderWeek();
    press("C");
    expect(ids(container)).toEqual(["4", "5"]);
  });

  it("leaves the picks that match every filter on, and Clear brings them back", () => {
    const { container } = renderWeek();
    press("Away");
    expect(ids(container)).toEqual(["1", "2", "4", "5"]); // side picked: away
    press("Dog");
    expect(ids(container)).toEqual(["1", "2", "5"]); // takes points (4 lays them)
    fireEvent.click(screen.getAllByRole("button", { name: "Clear" })[0]);
    expect(ids(container)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("counts the filters on the phone's Filters button", () => {
    renderWeek();
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
    press("C");
    press("Home");
    const button = screen.getByRole("button", { name: "Filters, 2 on" });
    expect(button.querySelector("[data-slot=filter-count]")?.textContent).toBe("2");
  });

  it("opens the filters in a sheet that carries the same controls and a Show N picks button", () => {
    renderWeek();
    const sheet = document.getElementById("picks-filters-sheet")!;
    expect(sheet.getAttribute("popover")).toBe("auto");
    expect(within(sheet).getByRole("group", { name: "Tier", hidden: true })).toBeTruthy();
    expect(within(sheet).getByRole("group", { name: "Conference", hidden: true })).toBeTruthy();
    expect(within(sheet).getByRole("group", { name: "Favorite or underdog", hidden: true })).toBeTruthy();
    expect(within(sheet).getByRole("group", { name: "Home or away", hidden: true })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Show 5 picks", hidden: true })).toBeTruthy();
  });

  it("says so when no pick matches, and clears from there", () => {
    const { container } = renderWeek();
    press("A");
    press("Home");
    expect(ids(container)).toEqual([]);
    expect(screen.getByText("No picks match these filters")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(ids(container)).toHaveLength(5);
  });
});

describe("the cover % label (TASK-087 AC-5)", () => {
  it("underlines every cover % and names them UNCALIBRATED while the shell says so", () => {
    const { container } = renderWeek(false);
    const covers = container.querySelectorAll("[data-cell=cover] [data-cover-pct]");
    expect(covers).toHaveLength(5);
    for (const c of covers) expect(c.className).toContain("decoration-dotted");
    expect(container.querySelectorAll("[data-slot=calibration-note]")).toHaveLength(1);
    expect(screen.getByText("UNCALIBRATED")).toBeTruthy();
    // The "was 60%" beside the cover is a cover % too.
    const was = container.querySelector("[data-cell=cover-was] [data-cover-pct]")!;
    expect(was.textContent).toBe("60%");
    expect(was.className).toContain("decoration-dotted");
  });

  it("shows neither once it is calibrated", () => {
    const { container } = renderWeek(true);
    const covers = container.querySelectorAll("[data-cell=cover] [data-cover-pct]");
    expect(covers).toHaveLength(5);
    for (const c of covers) expect(c.className).not.toContain("decoration-dotted");
    expect(screen.queryByText("UNCALIBRATED")).toBeNull();
    expect(container.querySelector("[data-slot=calibration-note]")).toBeNull();
    expect(container.querySelector("[data-cell=cover-was] [data-cover-pct]")?.className).not.toContain("decoration-dotted");
  });
});
