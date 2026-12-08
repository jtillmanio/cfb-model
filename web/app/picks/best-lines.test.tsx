// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { bestLines, line, LSU, MISS, OU, quote, TEX } from "@/lib/best-lines-fixture";

import { BestLinesBoard } from "./best-lines";

// Best lines (TASK-087 AC-1 to AC-5): the rows ranked by cover %, the source tags and the other
// source's line, the threshold line, the contest-only re-rank, the two empty states and the label.

afterEach(cleanup);

const BIN = { low: 0.6, high: 0.65, count: 120, predicted: 0.625, hit_rate: 0.589 };

function renderBoard(best = bestLines(), calibrated = false) {
  return render(<BestLinesBoard best={best} calibrated={calibrated} bin={BIN} version="v1.0" week="Week 6" />);
}

const rows = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>("a[data-slot=best-row]"));
const bets = (c: HTMLElement) => rows(c).map((r) => r.querySelector("[data-cell=bet]")?.textContent);

describe("the ranked rows (AC-1)", () => {
  it("lists one link per game in the response's order, each to its Game Detail page", () => {
    const { container } = renderBoard();
    expect(bets(container)).toEqual(["OU +7", "MISS +3.5", "ND −17", "IOWA +1.5", "UK +21"]);
    expect(rows(container).map((r) => r.dataset.rank)).toEqual(["1", "2", "3", "4", "5"]);
    expect(rows(container)[0].getAttribute("href")).toBe("/games/101");
  });

  it("row 1 is OU +7 tagged with the contest, with the market's line and cover alongside", () => {
    const { container } = renderBoard();
    const first = rows(container)[0];
    expect(first.dataset.source).toBe("contest");
    expect(first.querySelector("[data-slot=source-tag]")?.textContent).toBe("Splash");
    expect(first.querySelector("[data-cell=other]")?.textContent).toBe("Market OU +6 · 63%");
    expect(first.querySelector("[data-cell=cover]")?.textContent).toBe("64%");
    expect(first.querySelector("[data-cell=edge]")?.textContent).toBe("+5.7 OU");
    expect(first.querySelector("[data-cell=edge] [data-variant]")?.getAttribute("data-variant")).toBe("edge");
    expect(first.textContent).toContain("Texas"); // the game reads vs Texas at a neutral site
    expect(first.textContent).toContain("vs Texas · N");
    expect(first.textContent).toContain("Sat 7:30 PM");
  });

  it("a market row is tagged Market, says the contest can't take it, and shows the contest's line", () => {
    const { container } = renderBoard();
    const miss = rows(container)[1];
    expect(miss.querySelector("[data-slot=source-tag]")?.textContent).toBe("Market");
    expect(miss.querySelector("[data-slot=not-in-contest]")?.textContent).toBe("Not in Splash");
    expect(miss.querySelector("[data-cell=other]")?.textContent).toBe("Splash MISS +3 · 61%");
  });

  it("a game with no other line says 'Not in contest'", () => {
    const { container } = renderBoard();
    expect(rows(container)[3].querySelector("[data-cell=other]")?.textContent).toBe("Not in contest");
  });
});

describe("the threshold line (AC-2)", () => {
  it("sits between the last row that clears the rules and the first that doesn't", () => {
    const { container } = renderBoard();
    const list = container.querySelector("[data-slot=best-rows]")!;
    const kids = Array.from(list.children) as HTMLElement[];
    const at = kids.findIndex((el) => el.dataset.slot === "pick-threshold");
    expect(kids[at].textContent).toContain("Pick threshold · edge ≥ 2.5");
    expect(kids[at].textContent).toContain("1 below · shown for comparison");
    expect(kids[at - 1].dataset.rank).toBe("4");
    expect(kids[at - 1].hasAttribute("data-above")).toBe(true);
    expect(kids[at + 1].dataset.rank).toBe("5");
    expect(kids[at + 1].hasAttribute("data-above")).toBe(false);
  });

  it("takes the value from the response and draws no line without one", () => {
    const { container, rerender } = renderBoard(bestLines({ min_edge_pts: 4 }));
    expect(container.querySelector("[data-slot=pick-threshold]")?.textContent).toContain("edge ≥ 4.0");
    rerender(<BestLinesBoard best={bestLines({ min_edge_pts: null })} calibrated bin={null} version={null} week="Week 6" />);
    expect(container.querySelector("[data-slot=pick-threshold]")).toBeNull();
  });
});

describe("the source chips (AC-3)", () => {
  it("default to the contest plus Market, and choose a single source at a time", () => {
    renderBoard();
    const both = screen.getByRole("button", { name: "Splash + Market" });
    const only = screen.getByRole("button", { name: "Splash only" });
    expect(both.getAttribute("aria-pressed")).toBe("true");
    expect(only.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(only);
    expect(only.getAttribute("aria-pressed")).toBe("true");
    expect(both.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(only); // pressing the pressed chip keeps it
    expect(only.getAttribute("aria-pressed")).toBe("true");
  });

  it("'Splash only' leaves the games with a contest line at that line, re-ranked, and lists the rest as hidden", () => {
    const { container } = renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Splash only" }));
    expect(bets(container)).toEqual(["OU +7", "MISS +3", "ND −17.5"]);
    expect(rows(container).every((r) => r.dataset.source === "contest")).toBe(true);
    const miss = rows(container)[1];
    expect(miss.querySelector("[data-cell=other]")?.textContent).toContain("Market MISS +3.5 · 62%");
    expect(miss.querySelector("[data-cell=other]")?.textContent).toContain("better, not in contest");
    expect(container.querySelector("[data-slot=best-hidden]")?.textContent).toBe(
      "Not in the contest, so hidden: Iowa, Kentucky",
    );
    // Back to both: the market-only games return.
    fireEvent.click(screen.getByRole("button", { name: "Splash + Market" }));
    expect(bets(container)).toHaveLength(5);
    expect(container.querySelector("[data-slot=best-hidden]")).toBeNull();
  });

  it("has no chips with no contest, and every row is Market", () => {
    const best = bestLines({
      contest: null,
      rows: bestLines().rows.map((r) => ({ ...r, best: "market" as const, contest: null })),
    });
    const { container } = renderBoard(best);
    expect(screen.queryByRole("group", { name: "Lines from" })).toBeNull();
    expect(rows(container).every((r) => r.dataset.source === "market")).toBe(true);
    expect(container.querySelector("[data-slot=not-in-contest]")).toBeNull();
  });
});

describe("the empty states (AC-4)", () => {
  const below = bestLines({
    rows: [
      line(1, { away: MISS, home: LSU, market: quote({ spread_home: -3.5, side: "away", cover_prob: 0.5, edge: 1 }) }),
      line(2, { away: TEX, home: OU, market: quote({ spread_home: 6, cover_prob: 0.51, edge: 0.4 }) }),
    ],
  });

  it("nothing clears the threshold: the scale note, with the rows listed below the cutoff", () => {
    const { container } = renderBoard(below);
    const empty = container.querySelector("[data-slot=best-empty]")!;
    expect(empty.textContent).toContain("Nothing clears 2.5 pts right now");
    expect(empty.textContent).toContain("v1.0's threshold");
    expect(empty.textContent).toContain("Threshold from v1.0's spec");
    expect(rows(container)).toHaveLength(2);
    expect(rows(container).some((r) => r.hasAttribute("data-above"))).toBe(false);
    expect(container.querySelector("[data-slot=pick-threshold]")?.textContent).toContain("2 below");
  });

  it("lines not posted yet: the clock note, with no table, threshold or rows", () => {
    const { container } = renderBoard(bestLines({ rows: [] }));
    const empty = container.querySelector("[data-slot=best-no-lines]")!;
    expect(empty.textContent).toContain("No lines to rank yet");
    expect(empty.textContent).toContain("Week 6 lines haven't posted");
    expect(rows(container)).toHaveLength(0);
    expect(container.querySelector("[data-slot=pick-threshold]")).toBeNull();
    expect(container.querySelector("[data-slot=best-header]")).toBeNull();
  });
});

describe("the label (AC-5)", () => {
  it("uncalibrated: every cover % is underlined, the header and banner carry the badge and the bin", () => {
    const { container } = renderBoard(bestLines(), false);
    const covers = container.querySelectorAll("[data-cover-pct]");
    // Each row's cover is drawn in both layouts, and its other source's cover in both.
    expect(covers.length).toBeGreaterThanOrEqual(5 * 2);
    for (const c of covers) expect(c.className).toContain("decoration-dotted");
    expect(screen.getAllByText("UNCALIBRATED").length).toBeGreaterThanOrEqual(2); // header + banner
    expect(container.querySelector("[data-slot=best-header] [data-slot=uncalibrated-badge]")).toBeTruthy();
    expect(container.querySelector("[data-slot=calibration-bin]")?.textContent).toBe(
      "In the backtest: 62.5% predicted, 58.9% hit.",
    );
  });

  it("calibrated: no badge, no underline, no banner", () => {
    const { container } = renderBoard(bestLines(), true);
    const covers = container.querySelectorAll("[data-cover-pct]");
    expect(covers.length).toBeGreaterThanOrEqual(5 * 2);
    for (const c of covers) expect(c.className).not.toContain("decoration-dotted");
    expect(screen.queryByText("UNCALIBRATED")).toBeNull();
    expect(container.querySelector("[data-slot=calibration-banner]")).toBeNull();
  });
});
