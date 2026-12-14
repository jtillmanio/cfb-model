// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { driversView } from "@/lib/game";
import { TEX_OU } from "@/lib/game-fixture";

import { Drivers } from "./drivers";
import { MathProvider, MathToggle } from "./math-mode";

// Prediction drivers (TASK-092 AC-1) drawn from Texas vs Oklahoma's response.

afterEach(cleanup);

function draw() {
  const result = render(
    <MathProvider>
      <MathToggle />
      <Drivers view={driversView(TEX_OU)!} />
    </MathProvider>,
  );
  const panel = result.container.querySelector("[data-slot=drivers]") as HTMLElement;
  const bars = () => [...panel.querySelectorAll<HTMLElement>("[data-slot=driver-bar]")];
  return { ...result, panel, bars };
}

describe("Prediction drivers (AC-1)", () => {
  it("one neutral bar per driver in the response's order, each with its points and a running total", () => {
    const { panel, bars } = draw();
    const rows = [...panel.querySelectorAll("[data-slot=driver-row]")];
    expect(rows).toHaveLength(7);
    expect(bars()).toHaveLength(7);
    for (const bar of bars()) {
      expect(bar.className).toContain("bg-chart-5");
      // Position and length only: the colour is the token's, never inline.
      expect(bar.getAttribute("style")).not.toMatch(/color|background/);
    }
    expect(rows.map((r) => r.querySelector("[data-slot=driver-label]")?.textContent)).toEqual([
      "Home field (neutral site)",
      "Oklahoma pass offense vs Texas pass defense",
      "Texas pass offense vs Oklahoma pass defense",
      "Oklahoma rush offense vs Texas rush defense",
      "Texas rush offense vs Oklahoma rush defense",
      "Oklahoma offense vs Texas defense · success rate",
      "Texas offense vs Oklahoma defense · success rate",
    ]);
    expect(rows.map((r) => r.querySelector("[data-slot=driver-points]")?.textContent)).toEqual([
      "0.0", "−1.6", "+3.8", "−2.4", "+0.9", "+0.4", "+0.2",
    ]); // prettier-ignore
    expect(rows.map((r) => r.querySelector("[data-slot=driver-running]")?.textContent)).toEqual([
      "= 0.0", "= −1.6", "= +2.2", "= −0.2", "= +0.7", "= +1.1", "= +1.3",
    ]); // prettier-ignore
  });

  it("a bar starts where the last one ended, on an axis centred on zero", () => {
    const { bars } = draw();
    // Texas's pass offense: from −1.6 to +2.2 on an axis of −4…+4.
    expect(bars()[2].style.left).toBe("30%");
    expect(bars()[2].style.width).toBe("47.5%");
    expect(bars()[2].dataset).toMatchObject({ from: "-1.6", to: "2.2" });
  });

  it("lands on Model margin, equal to the response's margin, with the model line under it", () => {
    const { panel } = draw();
    const total = panel.querySelector("[data-slot=driver-total]") as HTMLElement;
    expect(total.textContent).toContain("Model margin");
    expect(total.querySelector("[data-slot=driver-total-value]")?.textContent).toBe("+1.3");
    expect(total.textContent).toContain("TEX");
    expect(total.textContent).toContain("= model line TEX −1.3");
    expect(panel.textContent).toContain("Why the model has Texas by 1.3");
  });

  it("names the teams in the Helps chips and marks home field even", () => {
    const { panel } = draw();
    expect(panel.querySelector("[data-slot=drivers-legend]")?.textContent).toBe("← Helps OUHelps TEX →");
    const first = panel.querySelector("[data-slot=driver-row]") as HTMLElement;
    expect(within(first).getByText("Even")).toBeTruthy();
  });

  it("Show the math swaps the explanation and leaves the bars alone", () => {
    const { panel, bars } = draw();
    const before = bars().map((b) => b.getAttribute("style"));
    const explain = () => panel.querySelector("[data-slot=explain]") as HTMLElement;
    expect(explain().textContent).toContain("Read top to bottom");

    fireEvent.click(screen.getByRole("button", { name: /Show the math/ }));
    expect(explain().dataset.mode).toBe("math");
    expect(explain().textContent).toContain("0.0 + 1.6 − 3.8 + 2.4 − 0.9 − 0.4 − 0.2 = −1.3");
    expect(bars().map((b) => b.getAttribute("style"))).toEqual(before);

    fireEvent.click(screen.getByRole("button", { name: "Plain English" }));
    expect(explain().textContent).toContain("Read top to bottom");
  });

  it("Bars starts every bar at zero and drops the running totals", () => {
    const { panel, bars } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Bars" }));
    expect(bars()[2].dataset).toMatchObject({ from: "0", to: "3.8" });
    expect(bars()[2].style.left).toBe("50%");
    expect(panel.querySelectorAll("[data-slot=driver-running]")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Waterfall" }));
    expect(panel.querySelectorAll("[data-slot=driver-running]")).toHaveLength(7);
  });
});
