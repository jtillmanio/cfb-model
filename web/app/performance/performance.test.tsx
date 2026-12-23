// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  backtestView,
  breakdownTables,
  calibrationView,
  edgeBucketsView,
  kpiView,
  type Performance,
  unitsView,
} from "@/lib/performance";
import { NO_LIVE, PERFORMANCE } from "@/lib/performance-fixture";

import { BacktestFrame } from "./backtest-frame";
import { BreakdownTables } from "./breakdowns";
import { Calibration } from "./calibration";
import { EdgeBuckets } from "./edge-buckets";
import { KpiTiles } from "./kpi-tiles";
import { PerformanceLoading } from "./loading";
import PerformanceError from "./error";
import { PerformanceBody, PerformanceScreen } from "./performance-frame";
import { UnitsChart } from "./units-chart";

// Performance (TASK-089): the tiles, the BACKTEST frame, the three charts, the tables and the
// phone's two screens, drawn from the seeded Sat 2026-10-10 2:15 PM ET response. Charts draw at a
// fixed size here (jsdom has no layout); lib/performance.test.ts holds the numbers.

const SIZE = { width: 480, height: 256 };

// The failed-call card refreshes through the router; the shell's week picker pushes through it.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/performance",
}));

beforeAll(() => {
  // jsdom has no ResizeObserver; Recharts asks for one even at a fixed size.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

const stat = (root: HTMLElement, name: string) => root.querySelector(`[data-stat="${name}"]`)?.textContent;

describe("KPI tiles (AC-1)", () => {
  function draw(data: Performance) {
    const { container } = render(<KpiTiles kpi={kpiView(data)} />);
    return container;
  }

  it("shows the response's record, win % and break-even tick, units, ROI, CLV and picks", () => {
    const c = draw(PERFORMANCE);
    expect(stat(c, "record")).toBe("32-24-1");
    expect(stat(c, "win-pct")).toBe("57.1%");
    expect(c.textContent).toContain("Break-even 52.4%");
    expect(stat(c, "range")).toBe("95% range 44.1–69.2%");
    expect(c.querySelector("[data-slot=break-even-tick]")).not.toBeNull();
    expect(stat(c, "units")).toBe("+5.6u");
    expect(stat(c, "roi")).toBe("+9.1%");
    expect(stat(c, "clv")).toBe("+0.8 pts");
    expect(c.querySelector("[data-slot=clv]")?.textContent).toContain("vs the closing line");
    expect(stat(c, "picks")).toBe("65");
  });

  it("puts the break-even tick left of the win dot when the win rate is above break-even", () => {
    const c = draw(PERFORMANCE);
    const left = (slot: string) => parseFloat((c.querySelector(`[data-slot=${slot}]`) as HTMLElement).style.left);
    expect(left("break-even-tick")).toBeLessThan(left("win-dot"));
  });

  it("is dashes with no live picks, and no range", () => {
    const c = draw(NO_LIVE);
    expect(stat(c, "win-pct")).toBe("—");
    expect(stat(c, "units")).toBe("—");
    expect(c.querySelector("[data-slot=win-dot]")).toBeNull();
    expect(c.querySelector("[data-slot=range-band]")).toBeNull();
    expect(c.querySelector("[data-stat=range]")).toBeNull();
  });
});

describe("BACKTEST frame (AC-2)", () => {
  it("shows the validation and holdout lines from the response's backtest", () => {
    const { getByRole, container } = render(<BacktestFrame view={backtestView(PERFORMANCE)!} />);
    expect(getByRole("group", { name: "Validation 2016–2023 · 54.1% · 1,184 picks" })).toBeTruthy();
    expect(getByRole("group", { name: "Holdout 2024–2025 · 53.2% · 263 picks" })).toBeTruthy();
    expect(container.textContent).toContain("Backtest");
    expect(container.textContent).toContain("Not live results. Never added to the numbers above.");
    expect(container.textContent).toContain("Simulated on past seasons with v1.0’s rules");
    // Dashed, as a backtest is drawn (D-071).
    expect(container.querySelector("[data-slot=backtest-frame]")?.className).toContain("border-dashed");
  });

  it("changes with the backtest while every live tile stays as it was", () => {
    const other: Performance = {
      ...PERFORMANCE,
      backtest: {
        ...PERFORMANCE.backtest!,
        validation: { ...PERFORMANCE.backtest!.validation, win_pct: 49.9, picks: 77 },
        holdout: { ...PERFORMANCE.backtest!.holdout!, win_pct: 48.2, picks: 12 },
      },
    };
    const live = (data: Performance) => {
      const { container, unmount } = render(<PerformanceBody data={data} view="summary" week={null} />);
      const tiles = container.querySelector("[data-slot=kpi-tiles]")!.innerHTML;
      const frame = container.querySelector("[data-slot=backtest-frame]")!.textContent;
      unmount();
      return { tiles, frame };
    };
    const base = live(PERFORMANCE);
    const changed = live(other);
    expect(changed.tiles).toBe(base.tiles);
    expect(changed.frame).not.toBe(base.frame);
    expect(changed.frame).toContain("49.9%");
    expect(changed.frame).toContain("Validation 2016–2023");
    expect(changed.frame).toContain("77 picks");
  });

  it("is not drawn when the response has no backtest", () => {
    const { container } = render(<PerformanceBody data={{ ...PERFORMANCE, backtest: null }} view="summary" week={null} />);
    expect(container.querySelector("[data-slot=backtest-frame]")).toBeNull();
    expect(container.querySelector("[data-slot=edge-buckets]")).toBeNull();
    expect(container.querySelector("[data-slot=calibration]")).toBeNull();
    // The live side is untouched.
    expect(stat(container, "win-pct")).toBe("57.1%");
  });
});

describe("Cumulative units (AC-3)", () => {
  function draw(data: Performance = PERFORMANCE) {
    const { container } = render(<UnitsChart view={unitsView(data)} title="Cumulative units · live 2026" size={SIZE} />);
    return container;
  }

  it("draws the live line solid with filled markers and the backtest dashed with hollow ones", () => {
    const c = draw();
    const lines = [...c.querySelectorAll("path.recharts-line-curve")];
    expect(lines).toHaveLength(2);
    const dashed = lines.filter((l) => l.getAttribute("stroke-dasharray"));
    const solid = lines.filter((l) => !l.getAttribute("stroke-dasharray"));
    expect(dashed).toHaveLength(1);
    expect(solid).toHaveLength(1);
    // Markers are drawn in their own layer, so they are read from the whole chart.
    const markers = (kind: string) => [...c.querySelectorAll(`circle[data-marker=${kind}]`)];
    expect(markers("filled")).toHaveLength(6);
    expect(markers("filled").every((d) => d.getAttribute("fill") === "var(--chart-1)")).toBe(true);
    expect(markers("hollow")).toHaveLength(6);
    expect(markers("hollow").every((d) => d.getAttribute("fill") === "var(--card)")).toBe(true);
  });

  it("labels the backtest reference and where each line ends", () => {
    const c = draw();
    expect(c.textContent).toContain("Backtest pace");
    expect(c.textContent).toContain("+4.6u");
    expect(c.textContent).toContain("+2.0u");
    expect(c.textContent).toContain("Week 6 (+1.0u so far) joins when it finishes.");
  });

  it("moves the Through Week card when a week is tapped (phone)", () => {
    const c = draw();
    const card = c.querySelector("[data-slot=week-card]") as HTMLElement;
    expect(within(card).getByText("Through Week 5")).toBeTruthy();
    expect(within(card).getByText("Week 5: 9-6 · +2.4u")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Wk 2" }));
    expect(card.querySelector("[data-slot=card-title]")?.textContent).toBe("Through Week 2");
    expect(card.querySelector("[data-slot=card-live]")?.textContent).toBe("+0.5u");
    expect(within(card).getByText("Week 2: 2-3 · −1.3u")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Wk 2" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("has no pace line without a backtest", () => {
    const c = draw({ ...PERFORMANCE, backtest: null });
    expect(c.querySelectorAll("path.recharts-line-curve")).toHaveLength(1);
    expect(c.textContent).not.toContain("Backtest pace");
  });

  it("says so, with no chart, before the first graded week", () => {
    const c = draw(NO_LIVE);
    expect(c.querySelector("[data-slot=units-empty]")).not.toBeNull();
    expect(c.querySelector(".recharts-wrapper")).toBeNull();
  });
});

describe("Edge buckets (AC-3)", () => {
  it("bars the backtest's four buckets with the break-even line, the axis from 50%", () => {
    const { container } = render(<EdgeBuckets view={edgeBucketsView(PERFORMANCE)!} size={SIZE} />);
    expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(4);
    expect(container.textContent).toContain("Backtest");
    expect(container.textContent).toContain("validation 2016–2023 · 1,184 picks");
    const ticks = [...container.querySelectorAll("[data-y-tick]")].map((t) => t.textContent);
    expect(ticks[0]).toBe("50%");
    expect(ticks.at(-1)).toBe("58%");
    expect(container.querySelectorAll(".recharts-reference-line")).toHaveLength(1);
    expect(container.textContent).toContain("52.0%");
    expect(container.textContent).toContain("56.9%");
    expect(container.textContent).toContain("512 picks");
    expect(container.textContent).toContain("Dashed line = break-even 52.4%.");
  });
});

describe("Calibration (AC-3)", () => {
  function draw(data: Performance = PERFORMANCE) {
    const { container } = render(<Calibration view={calibrationView(data)!} uncalibrated size={SIZE} />);
    return container;
  }

  it("lists each bin with its gap; the 65%+ row reads 59.6% and −5.4", () => {
    const c = draw();
    const rows = [...c.querySelectorAll("[data-slot=gap-table] tbody tr")];
    expect(rows).toHaveLength(6);
    const top = c.querySelector('[data-bin="65%+"]') as HTMLElement;
    expect([...top.children].map((x) => x.textContent)).toEqual(["65%+", "59.6%", "−5.4"]);
  });

  it("draws a dotted Perfect diagonal and a --neg gap line for each overconfident bin", () => {
    const c = draw();
    const lines = [...c.querySelectorAll(".recharts-reference-line-line")];
    expect(lines.filter((l) => l.getAttribute("stroke") === "var(--neg)")).toHaveLength(6);
    const perfect = lines.filter((l) => l.getAttribute("stroke-dasharray") === "1 3");
    expect(perfect).toHaveLength(1);
    expect(c.textContent).toContain("Perfect calibration");
  });

  it("colours the gap cells --neg and the worst gap's label", () => {
    const c = draw();
    const gap = c.querySelector('[data-bin="65%+"] td:last-child') as HTMLElement;
    expect(gap.className).toContain("text-neg");
  });

  it("draws no gap line for a bin the model was underconfident in", () => {
    const under: Performance = {
      ...PERFORMANCE,
      backtest: {
        ...PERFORMANCE.backtest!,
        calibration: [
          { low_pct: 55, high_pct: 57.5, predicted_pct: 55, hit_rate_pct: 56, gap: 1, count: 10 },
          { low_pct: 57.5, high_pct: null, predicted_pct: 57.5, hit_rate_pct: 59, gap: 1.5, count: 10 },
        ],
      },
    };
    const c = draw(under);
    const neg = [...c.querySelectorAll(".recharts-reference-line-line")].filter((l) => l.getAttribute("stroke") === "var(--neg)");
    expect(neg).toHaveLength(0);
  });

  it("says the cover % is uncalibrated only when it is", () => {
    expect(draw().textContent).toContain("uncalibrated");
    cleanup();
    const { container } = render(<Calibration view={calibrationView(PERFORMANCE)!} uncalibrated={false} size={SIZE} />);
    expect(container.textContent).not.toContain("uncalibrated");
  });
});

describe("Breakdown tables (AC-4)", () => {
  function draw() {
    const { container } = render(<BreakdownTables tables={breakdownTables(PERFORMANCE)} scope="2026" />);
    return container;
  }

  /** The record text of every row of one table, summed W-L-P. */
  function recordOf(c: HTMLElement, which: string): string {
    const rows = [...c.querySelectorAll(`[data-breakdown=${which}] tbody [data-cell=record]`)].map((x) => x.textContent!);
    const sum = [0, 0, 0];
    for (const r of rows) r.split("-").forEach((n, i) => (sum[i] += Number(n)));
    return `${sum[0]}-${sum[1]}-${sum[2]}`;
  }

  for (const which of ["tier", "week", "conference", "side"]) {
    it(`${which}: the rows add up to the season record, 32-24-1`, () => {
      expect(recordOf(draw(), which)).toBe("32-24-1");
    });
  }

  it("prints W-L-P, win % and units for a row, as cards too below 768", () => {
    const c = draw();
    const tier = c.querySelector("[data-breakdown=tier]") as HTMLElement;
    const b = tier.querySelector("[data-row=B]") as HTMLElement;
    expect(b.querySelector("[data-cell=record]")?.textContent).toBe("13-9-1");
    expect(b.querySelector("[data-cell=win-pct]")?.textContent).toBe("59.1%");
    expect(b.querySelector("[data-cell=units]")?.textContent).toBe("+3.1u");
    const card = tier.querySelector("[data-card=B]") as HTMLElement;
    expect(card.textContent).toContain("13-9-1");
    expect(card.textContent).toContain("59.1%");
    expect(card.textContent).toContain("+3.1u");
    expect(tier.querySelector("table")?.className).toMatch(/\bhidden\b.*\bmd:table\b/);
  });

  it("groups conferences and says what the group holds", () => {
    const c = draw();
    const conf = c.querySelector("[data-breakdown=conference]") as HTMLElement;
    const names = [...conf.querySelectorAll("tbody th")].map((x) => x.textContent);
    expect(names).toEqual(["SEC", "Big Ten", "Big 12", "ACC", "G5 & Ind"]);
    expect(conf.textContent).toContain("G5 & Ind groups American, Pac-12, Ind.");
  });

  it("draws a bar to the right in the edge colour above break-even and to the left in --neg below", () => {
    const c = draw();
    const a = c.querySelector("[data-breakdown=tier] [data-row=A] [data-bar]") as HTMLElement;
    expect(a.getAttribute("data-bar")).toBe("pos");
    expect(a.className).toContain("bg-chart-1");
    const cTier = c.querySelector("[data-breakdown=tier] [data-row=C] [data-bar]") as HTMLElement;
    expect(cTier.className).toContain("bg-neg");
  });

  it("shows each tier's threshold under its letter and its backtest record in a dashed column (TASK-095)", () => {
    const c = draw();
    const tier = c.querySelector("[data-breakdown=tier]") as HTMLElement;
    const headers = within(tier.querySelector("thead") as HTMLElement).getAllByRole("columnheader");
    expect(headers.at(-1)?.textContent).toBe("BACKTEST");
    expect(headers.at(-1)?.querySelector("[class*=border-dashed]")).not.toBeNull();
    const a = tier.querySelector("[data-row=A]") as HTMLElement;
    expect(a.querySelector("[data-cell=threshold]")?.textContent).toBe("edge ≥ 5.0");
    expect(a.querySelector("[data-cell=backtest]")?.textContent).toBe("56.3% · 241");
    const card = tier.querySelector("[data-card=A]") as HTMLElement;
    expect(card.querySelector("[data-cell=threshold]")?.textContent).toBe("edge ≥ 5.0");
    expect(card.querySelector("[data-cell=backtest]")?.textContent).toBe("BACKTEST 56.3% · 241");
    expect(c.querySelector("[data-breakdown=week] [data-cell=backtest]")).toBeNull();
    expect(c.querySelector("[data-breakdown=week]")?.textContent).not.toContain("BACKTEST");
  });

  it("leaves out what the response lacks, with no empty column (TASK-095 AC-3)", () => {
    const { container: noRules } = render(
      <BreakdownTables tables={breakdownTables({ ...PERFORMANCE, rules: null })} scope="2026" />,
    );
    expect(noRules.querySelector("[data-cell=threshold]")).toBeNull();
    expect(noRules.querySelector("[data-breakdown=tier] [data-cell=backtest]")).not.toBeNull();
    cleanup();

    const { container } = render(<BreakdownTables tables={breakdownTables({ ...PERFORMANCE, backtest: null })} scope="2026" />);
    const tier = container.querySelector("[data-breakdown=tier]") as HTMLElement;
    expect(tier.querySelector("[data-cell=backtest]")).toBeNull();
    expect(tier.textContent).not.toContain("BACKTEST");
    expect(within(tier.querySelector("thead") as HTMLElement).getAllByRole("columnheader")).toHaveLength(5);
    expect(tier.querySelector("[data-row=A]")?.children).toHaveLength(5);
    cleanup();

    const { container: neither } = render(
      <BreakdownTables tables={breakdownTables({ ...PERFORMANCE, rules: null, backtest: null })} scope="2026" />,
    );
    const bare = neither.querySelector("[data-breakdown=tier]") as HTMLElement;
    expect(bare.querySelector("[data-cell=threshold], [data-cell=backtest]")).toBeNull();
    expect(bare.textContent).not.toContain("BACKTEST");
    expect(within(bare.querySelector("thead") as HTMLElement).getAllByRole("columnheader")).toHaveLength(5);
  });

  it("says a split has no picks yet instead of an empty table", () => {
    const empty = breakdownTables({ ...PERFORMANCE, sides: [] });
    const { container } = render(<BreakdownTables tables={empty} scope="2026" />);
    expect(container.querySelector("[data-breakdown=side]")?.textContent).toContain("No picks in this split yet.");
  });
});

describe("The page body (AC-5)", () => {
  const detail = (c: HTMLElement) => c.querySelector("[data-part=detail]") as HTMLElement;
  const summary = (c: HTMLElement) => c.querySelector("[data-part=summary]") as HTMLElement;

  it("shows the KPIs, the backtest and the units chart on the summary, and the link to the detail", () => {
    const { container, getByRole } = render(<PerformanceBody data={PERFORMANCE} view="summary" week={null} />);
    expect(summary(container).className).not.toContain("max-md:hidden");
    expect(detail(container).className).toContain("max-md:hidden");
    expect(summary(container).querySelector("[data-slot=kpi-tiles]")).not.toBeNull();
    expect(summary(container).querySelector("[data-slot=units-chart]")).not.toBeNull();
    expect(summary(container).querySelector("[data-slot=backtest-frame]")).not.toBeNull();
    const link = getByRole("link", { name: /Edge buckets, calibration & breakdowns/ });
    expect(link.getAttribute("href")).toBe("/performance?view=detail");
    expect(link.className).toContain("md:hidden");
  });

  it("opens the desktop sections stacked on the detail screen, with a way back", () => {
    const { container, getByRole } = render(<PerformanceBody data={PERFORMANCE} view="detail" week={null} />);
    expect(summary(container).className).toContain("max-md:hidden");
    expect(detail(container).className).not.toContain("max-md:hidden");
    for (const slot of ["edge-buckets", "calibration", "breakdowns"]) {
      expect(detail(container).querySelector(`[data-slot=${slot}]`)).not.toBeNull();
    }
    const back = getByRole("link", { name: "Performance" });
    expect(back.getAttribute("href")).toBe("/performance");
    expect(back.className).toContain("md:hidden");
  });

  it("switches scope with links that keep the week and the view", () => {
    const week = { season: 2026, season_type: "regular" as const, week: 5 };
    const { getByRole, rerender } = render(<PerformanceBody data={PERFORMANCE} view="detail" week={week} />);
    const all = getByRole("link", { name: "All-time" });
    expect(all.getAttribute("href")).toBe("/performance?season=2026&week=5&scope=all&view=detail");
    expect(getByRole("link", { name: "2026 season" }).getAttribute("aria-current")).toBe("page");
    rerender(<PerformanceBody data={{ ...PERFORMANCE, scope: "all" }} view="detail" week={week} />);
    expect(getByRole("link", { name: "All-time" }).getAttribute("aria-current")).toBe("page");
    expect(getByRole("link", { name: "2026 season" }).getAttribute("href")).toBe(
      "/performance?season=2026&week=5&view=detail",
    );
  });

  it("labels the All-time tiles and the table sections by scope", () => {
    const { container } = render(<PerformanceBody data={{ ...PERFORMANCE, scope: "all" }} view="summary" week={null} />);
    expect(container.textContent).toContain("ATS win % · all-time");
    expect(container.textContent).toContain("Cumulative units · live all-time");
    expect(container.textContent).toContain("Breakdowns · live all-time");
  });

  it("says there is nothing to break down when there are no live picks and no backtest", () => {
    const { container } = render(<PerformanceBody data={{ ...NO_LIVE, backtest: null }} view="detail" week={null} />);
    expect(detail(container).querySelector("[data-slot=no-detail]")?.textContent).toContain("Nothing to break down yet");
    // With a backtest or live picks there is something to draw, and no such note.
    cleanup();
    const withBacktest = render(<PerformanceBody data={NO_LIVE} view="detail" week={null} />).container;
    expect(withBacktest.querySelector("[data-slot=no-detail]")).toBeNull();
    cleanup();
    const live = render(<PerformanceBody data={{ ...PERFORMANCE, backtest: null }} view="detail" week={null} />).container;
    expect(live.querySelector("[data-slot=no-detail]")).toBeNull();
  });

  it("with no live picks draws the note, dash tiles and the backtest, but no breakdowns (C8a, C8c)", () => {
    const { container } = render(<PerformanceBody data={NO_LIVE} view="summary" week={null} />);
    expect(container.querySelector("[data-slot=no-live]")?.textContent).toContain("No live picks yet");
    expect(stat(container, "win-pct")).toBe("—");
    expect(container.querySelector("[data-slot=backtest-frame]")).not.toBeNull();
    expect(container.querySelector("[data-slot=edge-buckets]")).not.toBeNull();
    expect(container.querySelector("[data-slot=breakdowns]")).toBeNull();
  });
});

describe("A failed call (AC-5, C8b, C8d)", () => {
  const asked = { week: null, scope: "season" as const, view: "summary" as const };

  it("draws the unreachable card (C8b, C8d) inside the shell, with the page's title and no numbers", () => {
    const { container, getByRole } = render(<PerformanceScreen result={{ ok: false }} asked={asked} />);
    expect(getByRole("heading", { level: 1, name: "Performance" })).toBeTruthy();
    expect(container.textContent).toContain("Couldn't reach the server");
    // The shell's nav is there around it, Performance marked current.
    expect(container.querySelector('a[href="/performance"][aria-current="page"]')).not.toBeNull();
    expect(container.querySelector("[data-slot=kpi-tiles]")).toBeNull();
    expect(container.querySelector("[data-slot=backtest-frame]")).toBeNull();
  });

  it("draws the loaded page inside the same shell for a good response", () => {
    const { container } = render(<PerformanceScreen result={{ ok: true, data: PERFORMANCE }} asked={asked} />);
    expect(container.textContent).not.toContain("Couldn't reach the server");
    expect(container.querySelector("[data-slot=kpi-tiles]")).not.toBeNull();
  });

  it("has an error boundary that draws the same card, retrying through its own callback", () => {
    const retry = vi.fn();
    const { container, getByRole } = render(<PerformanceError error={new Error("boom")} retry={retry} />);
    expect(getByRole("heading", { level: 1, name: "Performance" })).toBeTruthy();
    expect(container.textContent).toContain("Couldn't reach the server");
    fireEvent.click(getByRole("button", { name: /Retry/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe("Not drawn (F-36)", () => {
  for (const view of ["summary", "detail"] as const) {
    it(`the version compare and menu are absent on the ${view} screen`, () => {
      const { container, queryByRole, queryByText } = render(<PerformanceBody data={PERFORMANCE} view={view} week={null} />);
      expect(queryByRole("button", { name: /compare/i })).toBeNull();
      expect(queryByRole("link", { name: /compare/i })).toBeNull();
      expect(queryByRole("combobox")).toBeNull();
      expect(container.querySelector("[aria-haspopup]")).toBeNull();
      expect(queryByText(/production/i)).toBeNull();
    });
  }
});

describe("Loading (AC-5)", () => {
  it("draws the five tiles, the backtest and the charts as bars, and the wake note when asked", () => {
    const { container, queryByText, rerender } = render(<PerformanceLoading />);
    expect(container.querySelectorAll("[data-slot=skeleton-tile]")).toHaveLength(5);
    expect(container.querySelector("[data-slot=skeleton-backtest]")).not.toBeNull();
    expect(container.querySelector("h1")?.textContent).toBe("Performance");
    expect(queryByText(/Waking up the database/)).toBeNull();
    rerender(<PerformanceLoading wake />);
    expect(queryByText(/Waking up the database/)).not.toBeNull();
  });

  it("draws a bar for every block the loaded page draws, one for one", () => {
    const loading = render(<PerformanceLoading />).container;
    const SLOTS = ["skeleton-tile", "skeleton-backtest", "skeleton-units", "skeleton-chart", "skeleton-table", "skeleton-scope"];
    // Counted now: cleanup() detaches the skeleton before the loaded page is drawn.
    const counted = Object.fromEntries(SLOTS.map((s) => [s, loading.querySelectorAll(`[data-slot=${s}]`).length]));
    const bars = (slot: string) => counted[slot];
    cleanup();
    const loaded = render(<PerformanceBody data={PERFORMANCE} view="summary" week={null} />).container;
    const blocks = (slot: string) => loaded.querySelectorAll(`[data-slot=${slot}]`).length;
    // Five tiles: the win tile and the four beside it.
    expect(bars("skeleton-tile")).toBe(
      ["kpi-win", "units", "roi", "clv", "picks"].reduce((n, s) => n + blocks(s), 0),
    );
    expect(bars("skeleton-backtest")).toBe(blocks("backtest-frame"));
    expect(bars("skeleton-units")).toBe(blocks("units-chart"));
    expect(bars("skeleton-chart")).toBe(blocks("edge-buckets") + blocks("calibration"));
    expect(bars("skeleton-table")).toBe(blocks("breakdown"));
    expect(bars("skeleton-scope")).toBe(1);
  });
});
