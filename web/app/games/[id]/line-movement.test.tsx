// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { type Game, lineChart } from "@/lib/game";
import { FUR_CLEM, NCST_MSU, TEX_OU, UNLV_BSU } from "@/lib/game-fixture";

import { LineMovement } from "./line-movement";

// Line movement (TASK-091 AC-2): the Recharts step chart through every pull in order with the
// kickoff marker and the pick's point; a past season's open and close only, as such.

const SIZE = { width: 480, height: 208 };

beforeAll(() => {
  // jsdom has no ResizeObserver; Recharts asks for one even at a fixed size.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

function draw(game: Game) {
  const { container } = render(<LineMovement view={lineChart(game)} size={SIZE} />);
  return container.querySelector("[data-slot=line-movement]") as HTMLElement;
}

describe("Line movement (AC-2)", () => {
  it("steps through every pull in the response's order, labelling each change", () => {
    const card = draw(TEX_OU);
    expect(card.getAttribute("data-kind")).toBe("steps");
    const dots = [...card.querySelectorAll("[data-point]")];
    expect(dots.map((d) => [d.getAttribute("data-point"), d.getAttribute("data-changed")])).toEqual([
      ["−7", "true"],
      ["−6.5", "true"],
      ["−6.5", "false"],
      ["−6", "true"],
      ["−6.5", "true"],
    ]);
    // Left to right in time.
    const xs = dots.map((d) => Number(d.querySelector("circle")!.getAttribute("cx")));
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    // A step line, not a slope: every segment of the path is flat or upright.
    const path = card.querySelector(".recharts-line-curve")!.getAttribute("d")!;
    expect(path).toMatch(/^M[\d.]+,[\d.]+(L[\d.]+,[\d.]+)+$/);
    const coords = [...path.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    for (let i = 1; i < coords.length; i++) {
      const [x0, y0] = coords[i - 1];
      const [x1, y1] = coords[i];
      expect(x0 === x1 || y0 === y1, `segment ${i}`).toBe(true);
    }
    expect(card.querySelector("[data-slot=line-caption]")?.textContent).toBe(
      "Texas spread at each line snapshot · opened −7, now −6.5",
    );
  });

  it("marks kickoff and the pick's point", () => {
    const card = draw(TEX_OU);
    expect(card.querySelector(".recharts-reference-line line")?.getAttribute("stroke-dasharray")).toBe("3 3");
    expect(card.querySelector("svg")?.textContent).toContain("Kickoff Sat 7:30 PM");
    const pick = card.querySelector(".recharts-reference-dot circle");
    expect(pick?.getAttribute("fill")).toBe("var(--edge)");
    expect(card.textContent).toContain("Picked OU +6.5");
  });

  it("draws the large instance's 20 pulls", () => {
    expect(draw(NCST_MSU).querySelectorAll("[data-point]")).toHaveLength(20);
  });

  it("a past season shows two dots, open and close, joined by a dashed line, labelled as such", () => {
    const past: Game = { ...UNLV_BSU, past_season: true, market: { ...UNLV_BSU.market, snapshots: [] } };
    const card = draw(past);
    expect(card.getAttribute("data-kind")).toBe("openclose");
    expect([...card.querySelectorAll("[data-point]")].map((d) => d.getAttribute("data-point"))).toEqual([
      "Opened −9.5",
      "Closed −10",
    ]);
    expect(card.querySelector(".recharts-line-curve")?.getAttribute("stroke-dasharray")).toBe("4 4");
    expect(card.querySelector("[data-slot=line-caption]")?.textContent).toContain("opening and closing line only");
    expect(card.textContent).not.toMatch(/error|couldn't/i);
  });

  it("a game with no pulls draws no chart and says why", () => {
    const card = draw(FUR_CLEM);
    expect(card.getAttribute("data-kind")).toBe("none");
    expect(card.querySelector("svg")).toBeNull();
    expect(card.textContent).toContain("No line yet");
  });

  it("uses token colours only", () => {
    const card = draw(TEX_OU);
    const colours = [...card.querySelectorAll("[stroke], [fill]")].flatMap((el) =>
      ["stroke", "fill"].map((a) => el.getAttribute(a)).filter((v): v is string => v !== null && v !== "none"),
    );
    expect(colours.length).toBeGreaterThan(0);
    // Recharts' own defaults (grey #666 ticks, #ccc grid) would show up here as literals.
    expect(colours.filter((c) => !c.startsWith("var(--"))).toEqual([]);
  });
});
