// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import type { Game } from "@/lib/game";
import { FUR_CLEM, MICH_NW, PUR_OSU, TEX_OU, UNLV_BSU } from "@/lib/game-fixture";

import { MathProvider } from "./math-mode";
import { GamePanels } from "./panels";

// What sits under The Number: the panels each state shows (TASK-092 AC-5) and the disabled
// adjustment control (AC-4).

beforeAll(() => {
  // jsdom has no ResizeObserver; Recharts asks for one.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

/** The seeded DB stores drivers for Texas vs Oklahoma only: the others borrow its rows. */
const withDrivers = (game: Game): Game => ({ ...game, drivers: TEX_OU.drivers });

function draw(game: Game) {
  const { container } = render(
    <MathProvider>
      <GamePanels game={game} />
    </MathProvider>,
  );
  const has = (slot: string) => container.querySelector(`[data-slot=${slot}]`) !== null;
  return { container, has };
}

const PANELS = ["drivers", "margin-distribution", "unit-matchup"] as const;

describe("the panels by state (AC-5)", () => {
  it.each([
    ["Purdue @ Ohio State (live)", PUR_OSU],
    ["UNLV @ Boise State (final)", UNLV_BSU],
    ["Michigan @ Northwestern (not a pick)", MICH_NW],
  ])("%s shows the three panels from the pregame prediction", (_name, game) => {
    const { has, container } = draw(withDrivers(game));
    for (const slot of PANELS) expect(has(slot), slot).toBe(true);
    expect(container.querySelector("[data-slot=driver-total-value]")?.textContent).toMatch(/^[+−]\d+\.\d$/);
    expect(has("manual-adjustment")).toBe(true);
  });

  it("the live and final games' curves keep their market line and cover split", () => {
    for (const game of [PUR_OSU, UNLV_BSU]) {
      const { container, has } = draw(withDrivers(game));
      expect(has("split"), game.home.school).toBe(true);
      expect(container.querySelector("[data-slot=distribution-chart]")?.getAttribute("data-cover")).not.toBeNull();
      cleanup();
    }
  });

  it("Furman @ Clemson: drivers and unit matchup, a curve with no market line or cover split", () => {
    const { has, container } = draw(withDrivers(FUR_CLEM));
    expect(has("drivers")).toBe(true);
    expect(has("unit-matchup")).toBe(true);
    expect(has("margin-distribution")).toBe(true);
    expect(has("split")).toBe(false);
    const chart = container.querySelector("[data-slot=distribution-chart]")!;
    expect(chart.getAttribute("data-cover")).toBeNull();
    expect(container.querySelector("[data-slot=margin-distribution]")?.textContent).not.toContain("Market");
    expect(container.querySelector("[data-slot=distribution-caption]")?.textContent).toContain("No sportsbook line");
  });

  it("a prediction with no stored drivers says so and still draws the curve and the matchup", () => {
    const { has, container } = draw(PUR_OSU);
    expect(has("drivers")).toBe(false);
    expect(container.querySelector("[data-slot=drivers-empty]")?.textContent).toContain(
      "This prediction has no driver breakdown.",
    );
    expect(has("margin-distribution")).toBe(true);
    expect(has("unit-matchup")).toBe(true);
  });

  it("a game with no prediction shows none of the three, nor the adjustment", () => {
    const { has } = draw({ ...TEX_OU, model: null, drivers: [], distribution: null, units: [] });
    for (const slot of [...PANELS, "drivers-empty", "manual-adjustment"]) expect(has(slot), slot).toBe(false);
  });
});

describe("Apply adjustment (AC-4)", () => {
  const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

  it("is drawn disabled with 'Coming later': aria-disabled, nothing focusable", () => {
    const { container } = draw(TEX_OU);
    const card = container.querySelector("[data-slot=manual-adjustment]") as HTMLElement;
    expect(card.textContent).toContain("Apply adjustment");
    expect(card.textContent).toContain("Coming later");
    expect(card.querySelector("[role=group]")?.getAttribute("aria-disabled")).toBe("true");
    expect(card.querySelectorAll(FOCUSABLE)).toHaveLength(0);
    const apply = [...card.querySelectorAll("button")].find((b) => b.textContent === "Apply")!;
    expect(apply.disabled).toBe(true);
    expect(apply.getAttribute("aria-disabled")).toBe("true");
    expect(apply.tabIndex).toBe(-1);
    for (const field of card.querySelectorAll("input, select")) expect((field as HTMLInputElement).disabled).toBe(true);
  });

  it("TASK-096 AC-3: every control has its own accessible name", () => {
    const { container } = draw(TEX_OU);
    const card = within(container.querySelector("[data-slot=manual-adjustment]") as HTMLElement);
    const controls = [
      card.getByRole("combobox", { name: "Team to adjust" }),
      card.getByRole("textbox", { name: "Points to adjust" }),
      card.getByRole("textbox", { name: "Reason for adjustment" }),
      card.getByRole("button", { name: "Apply adjustment" }),
    ];
    for (const control of controls) expect(control.getAttribute("aria-label")).not.toBeNull();
    expect(new Set(controls).size).toBe(4);
  });

  it("changes nothing: the page reads the same after a click on Apply", () => {
    const { container } = draw(TEX_OU);
    const before = container.innerHTML;
    const apply = [...container.querySelectorAll("[data-slot=manual-adjustment] button")].find(
      (b) => b.textContent === "Apply",
    )!;
    fireEvent.click(apply);
    expect(container.innerHTML).toBe(before);
  });
});
