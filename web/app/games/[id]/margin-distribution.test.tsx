// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { distributionView, type Game } from "@/lib/game";
import { FUR_CLEM, MICH_NW, TEX_OU } from "@/lib/game-fixture";

import { MarginDistribution } from "./margin-distribution";
import { MathProvider, MathToggle } from "./math-mode";

// Projected margin (TASK-092 AC-2): the response's curve with σ printed, the market line marked,
// the covering side's area shaded, "<Team> covers in <n>% of outcomes" and the three-part split.

const SIZE = { width: 480, height: 236 };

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
  const result = render(
    <MathProvider>
      <MathToggle />
      <MarginDistribution view={distributionView(game)!} size={SIZE} />
    </MathProvider>,
  );
  const card = result.container.querySelector("[data-slot=margin-distribution]") as HTMLElement;
  return { ...result, card };
}

describe("Projected margin (AC-2)", () => {
  it("draws the curve with σ printed and the model's centre marked", () => {
    const { card } = draw(TEX_OU);
    expect(card.querySelector("[data-slot=distribution-subtitle]")?.textContent).toBe(
      "Where the final score could land · centred on TEX by 1.3 · σ 13.8",
    );
    expect(card.querySelectorAll(".recharts-area-area").length).toBe(2);
    const refs = [...card.querySelectorAll(".recharts-reference-line")];
    expect(refs).toHaveLength(2);
    expect(card.textContent).toContain("Model TEX by 1.3");
  });

  it("marks the market line and shades the covering side", () => {
    const { card } = draw(TEX_OU);
    expect(card.textContent).toContain("Market TEX −6.5");
    const shaded = card.querySelector("[data-slot=distribution-chart][data-cover]");
    expect(shaded?.getAttribute("data-cover")).toBe("home");
    // The shaded area is the second Area; its fill is a token, never a literal.
    const fills = [...card.querySelectorAll(".recharts-area-area")].map((a) => a.getAttribute("fill"));
    expect(fills.every((f) => f?.startsWith("var(--"))).toBe(true);
    expect(fills[1]).toBe("var(--edge)");
  });

  it("the caption's % is The Number's cover %", () => {
    const { card } = draw(TEX_OU);
    expect(card.querySelector("[data-slot=distribution-caption]")?.textContent).toBe(
      "Oklahoma covers in 65% of outcomes.",
    );
  });

  it("TASK-096 AC-1: each side's cover % inside the curve, on its side of the market line", () => {
    const { card } = draw(TEX_OU);
    const labels = [...card.querySelectorAll("[data-slot=side-label]")];
    expect(labels.map((l) => [...l.querySelectorAll("tspan")].map((t) => t.textContent))).toEqual([
      ["OU covers", "65%"],
      ["TEX covers", "35%"],
    ]);
    const market = Number(card.querySelectorAll(".recharts-reference-line-line")[1].getAttribute("x1"));
    const [left, right] = labels.map((l) => Number(l.getAttribute("x")));
    expect(left).toBeLessThan(market);
    expect(right).toBeGreaterThan(market);
  });

  it("TASK-096 AC-1: the labels keep clear of the model's line", () => {
    const { card } = draw(TEX_OU);
    const model = Number(card.querySelectorAll(".recharts-reference-line-line")[0].getAttribute("x1"));
    for (const label of card.querySelectorAll("[data-slot=side-label]")) {
      // "TEX covers" is about 60px at caption size.
      expect(Math.abs(Number(label.getAttribute("x")) - model)).toBeGreaterThan(30);
    }
  });

  it("TASK-096 AC-1: the axis title under the ticks, naming who wins each way", () => {
    const { card } = draw(TEX_OU);
    expect(card.querySelector("[data-slot=axis-title]")?.textContent).toBe(
      "Final margin · Oklahoma wins ← → Texas wins",
    );
  });

  it("TASK-096 AC-1: a side too narrow for its label leaves it to the bar", () => {
    const base = distributionView(TEX_OU)!;
    const view = { ...base, market: { ...base.market!, x: 36 } };
    const { container } = render(<MarginDistribution view={view} size={SIZE} />);
    expect([...container.querySelectorAll("[data-slot=side-label]")].map((l) => l.textContent)).toEqual([
      "OU covers65%",
    ]);
  });

  it("the outcome bar has three parts that add up to 100%", () => {
    const { card } = draw(TEX_OU);
    const parts = [...card.querySelectorAll("[data-slot=split-part]")];
    expect(parts.map((p) => p.getAttribute("data-key"))).toEqual(["underdog", "between", "covers"]);
    const pcts = parts.map((p) => Number(p.getAttribute("data-pct")));
    expect(pcts).toEqual([46, 19, 35]);
    expect(pcts.reduce((a, b) => a + b, 0)).toBe(100);
    expect(parts.map((p) => p.textContent)).toEqual(["46%", "19%", "35%"]);
    expect(card.querySelector("[data-slot=split-labels]")?.textContent).toBe("Oklahoma winsTEX by 1–6TEX by 7+");
    // The model's side is tinted the way the curve's shaded area is.
    expect(parts.map((p) => p.getAttribute("data-covering"))).toEqual(["true", "true", "false"]);
  });

  it("a part too narrow for its number leaves it to the label row", () => {
    const base = distributionView(TEX_OU)!;
    const split = {
      parts: [
        { ...base.split!.parts[0], pct: 1 },
        { ...base.split!.parts[1], pct: 64 },
        { ...base.split!.parts[2], pct: 35 },
      ],
    };
    const { container } = render(<MarginDistribution view={{ ...base, split }} size={SIZE} />);
    const parts = [...container.querySelectorAll("[data-slot=split-part]")];
    expect(parts.map((p) => p.textContent)).toEqual(["", "64%", "35%"]);
    expect(container.querySelector("[data-slot=split-labels]")?.textContent).toBe(
      "Oklahoma wins 1%TEX by 1–6TEX by 7+",
    );
  });

  it("the axis's end labels hang inward so the chart's edge never clips them", () => {
    const { card } = draw(TEX_OU);
    const labels = distributionView(TEX_OU)!.ticks.map((t) => t.label);
    const ticks = [...card.querySelectorAll("svg text")].filter((t) => labels.includes(t.textContent ?? ""));
    expect(ticks.map((t) => t.textContent)).toEqual(labels);
    expect(ticks.map((t) => t.getAttribute("text-anchor"))).toEqual(["start", "middle", "end"]);
  });

  it("a game with no line draws the curve but no market line, cover or split", () => {
    const { card } = draw(FUR_CLEM);
    expect(card.querySelectorAll(".recharts-reference-line")).toHaveLength(1);
    expect(card.textContent).not.toContain("Market");
    expect(card.querySelector("[data-slot=split-part]")).toBeNull();
    expect(card.querySelector("[data-slot=distribution-caption]")?.textContent).toContain("No sportsbook line");
    expect(card.querySelector("[data-cover]")).toBeNull();
    expect(card.querySelector("[data-slot=side-label]")).toBeNull();
  });

  it("a game that isn't a pick shades in the neutral colour", () => {
    const { card } = draw({ ...MICH_NW, model: { ...MICH_NW.model!, tier: null } });
    const fills = [...card.querySelectorAll(".recharts-area-area")].map((a) => a.getAttribute("fill"));
    expect(fills[1]).toBe("var(--chart-5)");
  });

  it("Show the math swaps the words, not the curve", () => {
    const { card } = draw(TEX_OU);
    const paths = () => [...card.querySelectorAll(".recharts-area-area")].map((a) => a.getAttribute("d"));
    const before = paths();
    const explain = () => card.querySelector("[data-slot=explain]") as HTMLElement;
    expect(explain().textContent).toContain("wins outright in 46%");
    fireEvent.click(screen.getByRole("button", { name: /Show the math/ }));
    expect(explain().textContent).toContain("σ 13.8");
    expect(paths()).toEqual(before);
  });
});
