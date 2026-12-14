// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { type Game, unitsView } from "@/lib/game";
import { FUR_CLEM, TEX_OU } from "@/lib/game-fixture";

import { MathProvider, MathToggle } from "./math-mode";
import { UnitMatchup } from "./unit-matchup";

// Unit matchup (TASK-092 AC-3): one row per input, each team's offense against the other's defense
// as percentile bars with ordinal labels, from the response.

afterEach(cleanup);

function draw(game: Game) {
  const result = render(
    <MathProvider>
      <MathToggle />
      <UnitMatchup view={unitsView(game)!} />
    </MathProvider>,
  );
  const panel = result.container.querySelector("[data-slot=unit-matchup]") as HTMLElement;
  return { ...result, panel };
}

describe("Unit matchup (AC-3)", () => {
  it("one row per input in each team's group, offense against the defense it faces", () => {
    const { panel } = draw(TEX_OU);
    const groups = [...panel.querySelectorAll("[data-slot=unit-group]")];
    expect(groups.map((g) => g.querySelector("h3")?.textContent)).toEqual([
      "When Texas has the ball",
      "When Oklahoma has the ball",
    ]);
    for (const group of groups) {
      expect([...group.querySelectorAll("[data-slot=unit-row] [data-slot=unit-name]")].map((n) => n.textContent)).toEqual([
        "Rush EPA/play",
        "Pass EPA/play",
        "Success rate",
      ]);
    }
  });

  it("percentile bars with ordinal labels, e.g. TEX offense 97th", () => {
    const { panel } = draw(TEX_OU);
    const bar = (name: string) => within(panel).getAllByRole("img", { name })[0];
    const tex = bar("TEX offense 97th");
    expect(tex.textContent).toBe("TEX offense97th");
    expect(tex.getAttribute("data-pct")).toBe("96.9");
    const fill = tex.querySelector("[data-slot=unit-fill]") as HTMLElement;
    expect(fill.style.width).toBe("96.9%");
    expect(bar("OU defense 99th")).toBeTruthy();
    expect(bar("OU offense 98th")).toBeTruthy();
    expect(bar("TEX defense 96th")).toBeTruthy();
    // 6 bars a side: 3 inputs, offense and defense each.
    expect(panel.querySelectorAll("[data-slot=unit-bar]")).toHaveLength(12);
  });

  it("marks the 50th percentile on every bar and names it in the subtitle", () => {
    const { panel } = draw(TEX_OU);
    expect(panel.querySelectorAll("[data-slot=unit-average]")).toHaveLength(12);
    expect(panel.textContent).toContain("50th = average");
  });

  it("an unrated team's bars say 'Not rated' and draw no fill", () => {
    const { panel } = draw(FUR_CLEM);
    const bar = within(panel).getAllByRole("img", { name: "FUR offense not rated" })[0];
    expect(bar.textContent).toBe("FUR offenseNot rated");
    expect(bar.querySelector("[data-slot=unit-fill]")).toBeNull();
    expect(within(panel).getAllByRole("img", { name: "CLEM defense 96th" })).toHaveLength(1);
  });

  it("Show the math swaps the explanation, not the bars", () => {
    const { panel } = draw(TEX_OU);
    const widths = () => [...panel.querySelectorAll<HTMLElement>("[data-slot=unit-fill]")].map((f) => f.style.width);
    const before = widths();
    const explain = () => panel.querySelector("[data-slot=explain]") as HTMLElement;
    expect(explain().textContent).toContain("widest gap");
    fireEvent.click(screen.getByRole("button", { name: /Show the math/ }));
    expect(explain().textContent).toContain("ties counting half");
    expect(widths()).toEqual(before);
  });
});
