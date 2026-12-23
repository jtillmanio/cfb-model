// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { formView, type Game } from "@/lib/game";
import { FUR_CLEM, TEX_OU } from "@/lib/game-fixture";

import { RecentForm } from "./recent-form";

// Recent form vs the spread (TASK-094 AC-3).

afterEach(cleanup);

function draw(game: Game) {
  const { container } = render(<RecentForm view={formView(game)} />);
  const card = container.querySelector("[data-slot=recent-form]") as HTMLElement;
  const rows = [...card.querySelectorAll<HTMLElement>("[data-slot=form-row]")];
  return { card, rows };
}

describe("Recent form vs the spread", () => {
  it("one row per team with its marks labelled by week, oldest first, and its ATS record", () => {
    const { card, rows } = draw(FUR_CLEM);
    expect(screen.getByRole("heading", { name: "Recent form vs the spread" })).toBeTruthy();
    expect(rows).toHaveLength(2);
    const clemson = rows[1];
    const marks = within(clemson).getAllByRole("img");
    expect(marks.map((m) => m.getAttribute("aria-label"))).toEqual([
      "Week 2: Covered",
      "Week 3: Covered",
      "Week 4: Covered",
      "Week 5: Missed",
    ]);
    expect(marks.map((m) => m.textContent)).toEqual(["Wk 2", "Wk 3", "Wk 4", "Wk 5"]);
    expect(marks.map((m) => m.getAttribute("data-result"))).toEqual(["covered", "covered", "covered", "missed"]);
    expect(clemson.querySelector("[data-slot=form-record]")?.textContent).toBe("3-1 ATS");
    expect(card.textContent).toContain("Clemson has covered 3 of 4.");
    expect(card.textContent).toContain("closing consensus line");
    expect(card.textContent).toContain("aren't a model input");
  });

  it("a push is its own mark", () => {
    const { rows } = draw({
      ...TEX_OU,
      away: { ...TEX_OU.away, ats_pushes: 1, form: [{ season_type: "regular", week: 4, result: "push" }] },
    });
    const mark = within(rows[0]).getByRole("img");
    expect(mark.getAttribute("aria-label")).toBe("Week 4: Push");
    expect(mark.getAttribute("data-result")).toBe("push");
  });

  it("a team with no graded games says so instead of drawing an empty row", () => {
    const { rows } = draw(FUR_CLEM);
    expect(rows[0].textContent).toContain("No games against the spread yet");
    expect(within(rows[0]).queryAllByRole("img")).toHaveLength(0);
    cleanup();
    const both = draw(TEX_OU);
    for (const row of both.rows) expect(row.textContent).toContain("No games against the spread yet");
  });
});
