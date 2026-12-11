// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { bandView, explainer, type Game, gapView, numberView } from "@/lib/game";
import { FUR_CLEM, MICH_NW, PUR_OSU, TEX_OU, UNLV_BSU } from "@/lib/game-fixture";

import { StatusBand } from "./status-band";
import { TheNumber } from "./the-number";

// The Number and the status band (TASK-091 AC-1, AC-3, AC-4) drawn from the fixture's responses.

afterEach(cleanup);

function draw(game: Game, calibrated = game.shell.calibrated) {
  const result = render(
    <TheNumber view={numberView(game)} gap={gapView(game)} explainer={explainer(game)} calibrated={calibrated} />,
  );
  const panel = result.container.querySelector("[data-slot=the-number]") as HTMLElement;
  const cell = (name: string) => panel.querySelector(`[data-cell=${name}]`) as HTMLElement;
  return { ...result, panel, cell };
}

describe("The Number (AC-1): Texas vs Oklahoma", () => {
  it("market with its opener, model, edge with tier A, cover, win split and what was picked", () => {
    const { panel, cell } = draw(TEX_OU);
    expect(cell("market").textContent).toContain("TEX −6.5");
    expect(cell("market").textContent).toContain("Opened TEX −7");
    expect(cell("market").querySelector("svg polyline")).not.toBeNull();
    expect(cell("model").textContent).toContain("TEX −1.3");
    expect(within(cell("edge")).getByText("+5.2 OU").getAttribute("data-slot")).toBe("edge-pill");
    expect(cell("edge").querySelector("[data-slot=edge-tier]")?.textContent).toBe("A");
    expect(cell("cover").querySelector("[data-cover-pct]")?.textContent).toBe("65%");
    expect(cell("win").textContent).toMatch(/TEX\s*54%.*OU\s*46%/);
    expect(panel.querySelector("[data-slot=picked]")?.textContent).toBe("Picked at OU +6.5 · now OU +6.5 · CLV 0.0");
    expect(panel.querySelector("[data-slot=gap-model]")?.textContent).toBe("Model · TEX by 1.3");
    expect(panel.querySelector("[data-slot=gap-market]")?.textContent).toBe("Market · TEX by 6.5");
    expect(panel.querySelector("[data-slot=explainer]")?.textContent).toContain(
      "Backtest check: picks the model rated 62.5% actually won 58.9%.",
    );
  });
});

describe("The Number (AC-4): the UNCALIBRATED label follows the shell's calibrated", () => {
  it("uncalibrated: the badge beside Cover chance and a dotted underline on the cover %", () => {
    const { cell } = draw(TEX_OU, false);
    expect(within(cell("cover")).getByText("UNCALIBRATED")).toBeTruthy();
    const value = cell("cover").querySelector("[data-cover-pct]")!;
    expect(value.getAttribute("data-calibrated")).toBe("false");
    expect(value.className).toContain("decoration-dotted");
  });

  it("calibrated: neither", () => {
    const { cell } = draw(TEX_OU, true);
    expect(within(cell("cover")).queryByText("UNCALIBRATED")).toBeNull();
    const value = cell("cover").querySelector("[data-cover-pct]")!;
    expect(value.getAttribute("data-calibrated")).toBe("true");
    expect(value.className).not.toContain("decoration-dotted");
  });
});

describe("The Number (AC-3): the other states", () => {
  it("live: pregame, frozen at kickoff, the closing line", () => {
    const { panel, cell } = draw(PUR_OSU);
    expect(panel.querySelector("[data-slot=number-sub]")?.textContent).toBe("Pregame · frozen at kickoff · Model v1.0");
    expect(cell("market").textContent).toContain("Closing line · consensus");
    expect(cell("market").textContent).toContain("OSU −27.5");
  });

  it("no line (Furman @ Clemson): No line, the model's line, no edge pill, no tier, cover —", () => {
    const { panel, cell } = draw(FUR_CLEM);
    expect(cell("market").querySelector("[data-slot=market-value]")?.textContent).toBe("No line");
    expect(cell("model").textContent).toContain("CLEM −34.0");
    expect(cell("edge").querySelector("[data-slot=edge-pill]")).toBeNull();
    expect(cell("edge").querySelector("[data-slot=edge-tier]")).toBeNull();
    expect(cell("edge").textContent).toContain("Needs a market line");
    expect(cell("cover").querySelector("[data-cover-pct]")).toBeNull();
    expect(cell("cover").textContent).toContain("—");
    // No number to qualify, so no UNCALIBRATED badge over the dash.
    expect(within(cell("cover")).queryByText("UNCALIBRATED")).toBeNull();
    expect(cell("win").textContent).toContain("CLEM");
    expect(panel.querySelector("[data-slot=gap]")).toBeNull();
    expect(panel.querySelector("[data-slot=picked]")?.textContent).toBe("Not a pick · no line to bet");
  });

  it("not a pick (Michigan @ Northwestern): the edge as plain muted text, no tier", () => {
    const { panel, cell } = draw(MICH_NW);
    const text = cell("edge").querySelector("[data-slot=edge-text]")!;
    expect(text.textContent).toBe("+0.6 NW");
    expect(text.className).toContain("text-muted-foreground");
    expect(cell("edge").querySelector("[data-slot=edge-pill]")).toBeNull();
    expect(cell("edge").querySelector("[data-slot=edge-tier]")).toBeNull();
    expect(panel.querySelector("[data-slot=picked]")?.textContent).toBe("Not a pick · below v1.0's 2.5-pt threshold");
  });
});

describe("StatusBand (AC-3)", () => {
  it("live: the score with the clock, where the pick stands, the close, CLV and the pregame cover", () => {
    const { container } = render(<StatusBand band={bandView(PUR_OSU)!} calibrated={false} />);
    const band = container.querySelector("[data-slot=status-band]")!;
    expect(band.getAttribute("data-kind")).toBe("live");
    expect(band.querySelector("[data-slot=band-tag]")?.textContent).toBe("LIVE · Q3 9:12");
    expect(band.querySelector("[data-slot=band-score]")?.textContent).toBe("PUR 3 · OSU 24");
    expect(band.querySelector("[data-slot=band-result]")?.textContent).toBe("OSU −27.5 · Not covering yet");
    expect(band.querySelector("[data-fact='Closing line']")?.textContent).toBe("OSU −27.5");
    expect(band.querySelector("[data-fact='Pregame cover'] [data-cover-pct]")?.textContent).toBe("61%");
  });

  it("final: the score and who covered", () => {
    const { container } = render(<StatusBand band={bandView(UNLV_BSU)!} calibrated={false} />);
    expect(container.querySelector("[data-slot=band-score]")?.textContent).toBe("UNLV 24 · BSU 31");
    expect(container.querySelector("[data-slot=band-result]")?.textContent).toBe("No pick · UNLV +10 covered");
    expect(screen.getByText("BSU won · model had BSU 74%")).toBeTruthy();
  });

  it("final with a graded pick (C3b): ✓ Covered, the final CLV and units", () => {
    // The fixture's one final has no pick, so the graded case is drawn from it with a won pick.
    const pick = { ...PUR_OSU.pick!, side: "away" as const, line: -10, result: "won" as const, units: 1, clv: 0.5 };
    const { container } = render(<StatusBand band={bandView({ ...UNLV_BSU, pick })!} calibrated={false} />);
    const band = container.querySelector("[data-slot=status-band]")!;
    expect(band.getAttribute("data-kind")).toBe("final");
    expect(band.querySelector("[data-slot=band-glyph]")?.textContent).toBe("✓");
    expect(band.querySelector("[data-slot=band-result]")?.textContent).toBe("UNLV +10 · Covered");
    expect(band.querySelector("[data-fact='Final CLV']")?.textContent).toBe("+0.5 pts");
    expect(band.querySelector("[data-fact='Units']")?.textContent).toBe("+1.0u");
  });
});
