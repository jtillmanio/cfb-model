// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CalibrationBanner, CalibrationNote, CoverLabel, CoverPercent } from "./cover-percent";

// The one helper behind every cover % (TASK-087 AC-5): uncalibrated shows the badge and a dotted
// underline, calibrated shows neither, and nothing else in the app prints the label.

afterEach(cleanup);

const BIN = { low: 0.6, high: 0.65, count: 120, predicted: 0.625, hit_rate: 0.589 };

describe("CoverPercent", () => {
  it("underlines the value with a dotted line while uncalibrated", () => {
    render(<CoverPercent text="61%" calibrated={false} />);
    const value = screen.getByText("61%");
    expect(value.className).toContain("decoration-dotted");
    expect(value.className).toContain("underline");
    expect(value.getAttribute("data-calibrated")).toBe("false");
  });

  it("is plain once calibrated", () => {
    render(<CoverPercent text="61%" calibrated />);
    const value = screen.getByText("61%");
    expect(value.className).not.toContain("underline");
    expect(value.className).not.toContain("decoration-dotted");
    expect(value.hasAttribute("title")).toBe(false);
  });
});

describe("the badge", () => {
  it("CoverLabel adds UNCALIBRATED beside the label only while uncalibrated", () => {
    const { rerender } = render(<CoverLabel calibrated={false}>Cover %</CoverLabel>);
    expect(screen.getByText("UNCALIBRATED")).toBeTruthy();
    rerender(<CoverLabel calibrated>Cover %</CoverLabel>);
    expect(screen.queryByText("UNCALIBRATED")).toBeNull();
    expect(screen.getByText("Cover %")).toBeTruthy();
  });

  it("CalibrationNote carries the badge while uncalibrated and renders nothing once calibrated", () => {
    const { container, rerender } = render(<CalibrationNote calibrated={false} />);
    expect(screen.getByText("UNCALIBRATED")).toBeTruthy();
    rerender(<CalibrationNote calibrated />);
    expect(container.innerHTML).toBe("");
  });

  it("CalibrationBanner quotes the response's bin, and renders nothing once calibrated", () => {
    const { container, rerender } = render(<CalibrationBanner calibrated={false} bin={BIN} />);
    expect(container.querySelector("[data-slot=calibration-bin]")?.textContent).toBe(
      "In the backtest: 62.5% predicted, 58.9% hit.",
    );
    expect(screen.getByText("UNCALIBRATED")).toBeTruthy();
    rerender(<CalibrationBanner calibrated bin={BIN} />);
    expect(container.innerHTML).toBe("");
  });
});

// A test fails if a cover % renders without the helper (AC-5): every cover cell goes through
// CoverPercent, and the label and the underline are written only in cover-percent.tsx.
describe("one helper", () => {
  const WEB = join(import.meta.dirname, "..");

  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === "node_modules" || name === ".next" ? [] : sources(path);
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
  }
  const files = [...sources(join(WEB, "app")), ...sources(join(WEB, "components"))].map((path) => ({
    name: relative(WEB, path).replaceAll("\\", "/"),
    text: readFileSync(path, "utf8"),
  }));

  it("finds the renderers it checks", () => {
    expect(files.some((f) => f.name === "components/cover-percent.tsx")).toBe(true);
    expect(files.filter((f) => f.text.includes('data-cell="cover"')).length).toBeGreaterThanOrEqual(3);
  });

  it("prints UNCALIBRATED and the dotted underline only in cover-percent.tsx", () => {
    for (const f of files) {
      if (f.name === "components/cover-percent.tsx") continue;
      expect(f.text, `${f.name} prints the label`).not.toMatch(/UNCALIBRATED/);
      expect(f.text, `${f.name} draws the underline`).not.toMatch(/decoration-dotted/);
    }
  });

  it("renders every data-cell=cover element through CoverPercent", () => {
    for (const f of files.filter((f) => f.text.includes('data-cell="cover"'))) {
      expect(f.text, `${f.name} has a cover cell without CoverPercent`).toContain("<CoverPercent");
    }
  });

  // A cover % printed beside the cell (a "was 60%", a cutoff's "next best", a diff's before and
  // after) is raw text unless the file renders it through CoverPercent: any component that reads
  // a formatted cover value must use the helper (a cover cell is not the only place one appears).
  it("renders every formatted cover value, wherever it sits, through CoverPercent", () => {
    const READS = /\brow\.cover\b|cover\.(?:was|now|text)|coverText\(|nextBestText\(|formatCoverPct\(|row\.other\.cover|whyParts/;
    const readers = files.filter((f) => READS.test(f.text) && f.name !== "components/cover-percent.tsx");
    // The seven renderers today; a new one that reads a formatted cover must join this list and the helper.
    expect(readers.map((f) => f.name).sort()).toEqual([
      "app/(this-week)/slate.tsx",
      "app/contest/pick-tray.tsx",
      "app/contest/ranked-slate.tsx",
      "app/contest/repaste-diff.tsx",
      "app/games/[id]/the-number.tsx",
      "app/picks/best-lines.tsx",
      "app/picks/week-picks.tsx",
    ]);
    for (const f of readers) {
      expect(f.text, `${f.name} reads a cover % without CoverPercent`).toContain("<CoverPercent");
    }
  });
});
