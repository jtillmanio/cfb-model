// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { seasonStrip, weekStrip } from "@/lib/picks";
import { pick } from "@/lib/picks-fixture";

import { PicksRecordStrip } from "./picks-record-strip";

// The record strip (TASK-086 AC-2): the season's W-L-P, win % against the 52.4% break-even, units,
// ROI, avg CLV and picks, and this week's record with its live and to-play counts, each the
// response's value as the component prints it.

afterEach(cleanup);

const SEASON = { wins: 31, losses: 24, pushes: 1, voids: 0, win_pct: 56.4, units: 4.6, roi_pct: 7.6, avg_clv: 0.9 };
const WEEK = { wins: 1, losses: 0, pushes: 0, voids: 0, win_pct: 100, units: 1, roi_pct: 90.9, avg_clv: 0.3, live: 2, to_play: 6 };

const live = (id: number, away: number, home: number, over: Parameters<typeof pick>[0] = {}) =>
  pick({ line: -3, ...over, game: { id, status: "in_progress", period: 2, clock: "02:41", away_points: away, home_points: home } });

function strip() {
  return render(
    <PicksRecordStrip
      season={seasonStrip(SEASON, 2026, -110)}
      week={weekStrip(WEEK, [live(1, 10, 7), live(2, 3, 24, { side: "home", line: -27.5 })])}
    />,
  );
}

const stat = (container: HTMLElement, name: string) => container.querySelector(`[data-stat='${name}']`)?.textContent;

describe("the season", () => {
  it("prints the record, win % beside break-even, units, ROI, avg CLV and picks", () => {
    const { container } = strip();
    expect(stat(container, "Season record")).toBe("31-24-1");
    expect(stat(container, "Win %")).toBe("56.4%");
    expect(screen.getByText("52.4%")).toBeTruthy();
    expect(stat(container, "Units")).toBe("+4.6u");
    expect(stat(container, "ROI")).toBe("+7.6%");
    expect(stat(container, "Avg CLV")).toBe("+0.9 pts");
    expect(stat(container, "Picks")).toBe("56");
    expect(screen.getByText("2026 · season to date")).toBeTruthy();
  });

  it("marks break-even on the win bar, and the bar green above it", () => {
    const { container } = strip();
    const bar = container.querySelector("[role=img]")!;
    expect(bar.getAttribute("aria-label")).toBe("Win 56.4%, break-even 52.4%");
    expect(bar.querySelector(".bg-pos")).not.toBeNull();
  });

  it("reads 0-0 with no win % before the first pick", () => {
    const empty = { ...SEASON, wins: 0, losses: 0, pushes: 0, win_pct: null, units: 0, roi_pct: null, avg_clv: null };
    const { container } = render(<PicksRecordStrip season={seasonStrip(empty, 2026, null)} week={null} />);
    expect(stat(container, "Season record")).toBe("0-0");
    expect(stat(container, "Win %")).toBe("—");
    expect(stat(container, "ROI")).toBe("—");
    expect(container.querySelector("[data-slot=week-record]")).toBeNull();
  });
});

describe("this week", () => {
  it("prints the week's record, units, to play, live count and who is covering", () => {
    const { container } = strip();
    const week = container.querySelector<HTMLElement>("[data-slot=week-record]")!;
    expect(stat(container, "Week record")).toBe("1-0");
    expect(week.textContent).toContain("+1.0u");
    expect(within(week).getByText("6")).toBeTruthy();
    expect(week.textContent).toContain("to play");
    expect(week.textContent).toContain("2 live");
    expect(week.textContent).toContain("(MISS covering, LSU not yet)");
  });
});

describe("a stepped week (TASK-093)", () => {
  it("heads the week's box with that week's name, not 'This week'", () => {
    const { container } = render(
      <PicksRecordStrip season={seasonStrip(SEASON, 2026, -110)} week={weekStrip(WEEK, [])} weekName="Week 5" />,
    );
    const box = container.querySelector("[data-slot=week-record]")!;
    expect(box.textContent).toContain("Week 5");
    expect(box.textContent).not.toContain("This week");
  });
});
