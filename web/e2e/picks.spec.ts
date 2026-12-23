import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { COLD_PREVIEW_URL, CONTEST_WEB_URL } from "./test-env";

// Picks (S-07, TASK-086) on the seeded fixture at the Picks clock (Sat 2026-10-10 2:15 PM ET,
// playwright.config.ts): Week 6 has 9 picks (one final, two live, six to play) and weeks 1 to 5
// are graded. The page lays each pick out by width, so elements a width hides stay in the document:
// every check below reads visible elements only.

const ROW = "a[data-slot=pick-row]";

async function openPicks(page: Page, url = "/picks") {
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, name: "Picks" })).toBeVisible();
}

async function openWeek(page: Page, url = "/picks") {
  await openPicks(page, url);
  await expect(page.locator(ROW).first()).toBeVisible();
}

const visible = (locator: Locator) => locator.filter({ visible: true });

/** A width hides the other layouts' elements with display: none, which textContent still reads. */
const INNER = { useInnerText: true } as const;

async function noSideScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

/** Every visible control in the page's content is at least 44px each way (the shell has its own checks). */
async function tapTargets(page: Page) {
  const targets = page.locator("main").locator("button, a, summary").filter({ visible: true });
  const count = await targets.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const target = targets.nth(i);
    const box = await target.boundingBox();
    const what = await target.evaluate((el) => el.outerHTML.slice(0, 120));
    expect(box, what).not.toBeNull();
    expect(box!.height, what).toBeGreaterThanOrEqual(44);
    expect(box!.width, what).toBeGreaterThanOrEqual(44);
  }
}

const olemiss = (page: Page) => page.locator(ROW).filter({ hasText: "Ole Miss @ LSU" });

test.describe("Week (AC-1, AC-2)", () => {
  test("AC-1: opens on Week 6 · 9 with the 9 picks, best tier first", async ({ page }) => {
    await openWeek(page);
    await expect(page.getByRole("link", { name: "Week 6 · 9" })).toHaveAttribute("aria-current", "page");
    await expect(page.locator(ROW)).toHaveCount(9);
    const tiers = await page.locator(ROW).evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.tier));
    // The response's order: tier A, then B, then C.
    expect([...tiers].sort()).toEqual(tiers);
    expect(tiers[0]).toBe("A");
    await expect(page.locator("[data-slot=picks-footer]")).toHaveText(
      /^9 picks · \d+ final · \d+ live · \d+ to play · avg CLV [+−]?\d\.\d$/,
    );
    await expect(page.locator("[data-slot=picks-legend]")).toContainText("Units at −110: win +1.0u, loss −1.1u");
  });

  test("AC-1: the Ole Miss row reads MISS +2.5, picked Sun 6:10 AM, now +3.5 moved, CLV −1.0 so far", async ({
    page,
    viewport,
  }) => {
    await openWeek(page);
    const row = olemiss(page);
    await expect(row).toHaveCount(1);
    await expect(row.locator("[data-cell=bet]")).toHaveText("MISS +2.5");
    // The team chip is only the logo slot (the abbreviation isn't printed twice), and the pick
    // reads in full at every width: nothing is cut off with an ellipsis.
    await expect(row.locator("[data-slot=team-chip]")).toHaveText("");
    const clipped = await row
      .locator("[data-cell=bet]")
      .evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(clipped).toBe(false);
    await expect(row.locator("[data-cell=matchup]")).toHaveText("Ole Miss @ LSU · Sat 3:30 PM");
    await expect(row.locator("[data-cell=picked-line]")).toHaveText("+2.5");
    await expect(row.locator("[data-cell=now-line]")).toContainText("+3.5", INNER);
    await expect(row.locator("[data-cell=clv]")).toHaveText("−1.0");
    // The cover and edge are the model's numbers on the fixture (the design's 62% is sample data).
    await expect(row.locator("[data-cell=cover]")).toHaveText(/^\d+%$/);
    if ((viewport?.width ?? 0) >= 768) {
      // The table's own cells: the time picked, the move, "so far", and each figure beside the one at the pick.
      await expect(row.locator("[data-cell=picked-when]")).toHaveText("Sun 6:10 AM");
      await expect(row.locator("[data-cell=now-label]")).toHaveText("moved");
      await expect(row.locator("[data-cell=clv-label]")).toHaveText("so far");
      await expect(row.locator("[data-cell=edge] [data-variant]")).toHaveText(/^\+\d\.\d MISS$/);
      await expect(row.locator("[data-cell=edge-at-pick]")).toHaveText(/^at pick \+\d\.\d MISS$/);
      await expect(row.locator("[data-cell=cover-was]")).toHaveText(/^was \d+%$/);
    } else {
      await expect(visible(row.locator("[data-cell=edge-card] [data-variant]"))).toHaveText(/^\+\d\.\d MISS$/);
    }
  });

  test("AC-2: the record strip prints the season against break-even and this week's record", async ({ page }) => {
    await openWeek(page);
    const strip = page.locator("[data-slot=picks-record]");
    await expect(strip).toContainText("2026 · season to date");
    await expect(strip.locator("[data-stat='Season record']")).toHaveText(/^\d+-\d+(-\d+)?$/);
    await expect(strip.locator("[data-stat='Win %']")).toHaveText(/^\d+\.\d%$/);
    await expect(strip).toContainText("break-even 52.4%");
    for (const label of ["Units", "ROI", "Avg CLV", "Picks"]) await expect(strip).toContainText(label);
    const week = page.locator("[data-slot=week-record]");
    await expect(week).toContainText("This week");
    await expect(week.locator("[data-stat='Week record']")).toHaveText(/^\d+-\d+(-\d+)?$/);
    await expect(week).toContainText("to play");
  });

  test("AC-2: at 768 the strip's season row and this week's box don't crowd each other", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "sets its own viewport");
    await page.setViewportSize({ width: 768, height: 1024 });
    await openWeek(page);
    const season = (await page.locator("[data-slot=picks-record] > div").first().boundingBox())!;
    const week = (await page.locator("[data-slot=week-record]").boundingBox())!;
    // This week's box sits under the season row until 1440, where it goes beside it.
    expect(week.y).toBeGreaterThanOrEqual(season.y + season.height - 1);
    const clipped = await page
      .locator("[data-slot=picks-record], [data-slot=week-record]")
      .evaluateAll((els) => els.some((el) => el.scrollWidth > el.clientWidth));
    expect(clipped).toBe(false);
  });

  test("AC-2: a live pick shows its score, clock and where it stands, never lost; a final shows its result", async ({
    page,
  }) => {
    await openWeek(page);
    const live = page.locator(ROW).filter({ hasText: "Purdue @ Ohio State" });
    const status = visible(live.locator("[data-cell=status], [data-cell=card-note]")).first();
    await expect(status).toContainText("OSU 24, PUR 3", INNER);
    await expect(status).toContainText(/Not covering/, INNER);
    await expect(live).not.toContainText(/Not covered|Lost/);
    await expect(page.locator(ROW).filter({ hasText: "Tulane @ Memphis" })).toContainText(/Final/);
  });

  test("AC-6: no sideways scroll and 44px targets", async ({ page }, testInfo) => {
    const widths = testInfo.project.name === "desktop" ? [1440, 768] : [390];
    for (const width of widths) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
      await openWeek(page);
      await noSideScroll(page);
      await tapTargets(page);
    }
  });
});

test.describe("Filters (AC-3)", () => {
  test("choosing tier C leaves exactly the tier-C picks", async ({ page, viewport }) => {
    await openWeek(page);
    const tierOf = () => page.locator(ROW).evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.tier));
    const all = await tierOf();
    const expected = all.filter((t) => t === "C").length;
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(all.length);

    if ((viewport?.width ?? 0) < 768) {
      // A phone: the Filters button opens a sheet; its count is on the button.
      const button = page.getByRole("button", { name: "Filters" });
      await expect(button).toBeVisible();
      await button.click();
      const sheet = page.getByRole("dialog", { name: "Filter picks" });
      await expect(sheet).toBeVisible();
      await sheet.getByRole("group", { name: "Tier" }).getByRole("button", { name: "C" }).click();
      await expect(sheet.getByRole("button", { name: `Show ${expected} picks` })).toBeVisible();
      await sheet.getByRole("button", { name: `Show ${expected} picks` }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByRole("button", { name: "Filters, 1 on" })).toContainText("1");
    } else {
      await page.getByRole("group", { name: "Tier" }).filter({ visible: true }).getByRole("button", { name: "C" }).click();
    }
    await expect(page.locator(ROW)).toHaveCount(expected);
    expect(new Set(await tierOf())).toEqual(new Set(["C"]));

    // Clear: every pick comes back.
    if ((viewport?.width ?? 0) >= 768) await page.getByRole("button", { name: "Clear" }).filter({ visible: true }).click();
    else {
      await page.getByRole("button", { name: "Filters, 1 on" }).click();
      await page.getByRole("dialog", { name: "Filter picks" }).getByRole("button", { name: "Clear" }).click();
      await page.getByRole("dialog", { name: "Filter picks" }).getByRole("button", { name: /^Show 9 picks$/ }).click();
    }
    await expect(page.locator(ROW)).toHaveCount(9);
  });
});

test.describe("Past weeks (AC-4)", () => {
  test("lists the earlier weeks newest first, the newest open with its results", async ({ page }) => {
    await openPicks(page, "/picks?tab=past");
    await expect(page.getByRole("link", { name: "Past weeks · 5" })).toHaveAttribute("aria-current", "page");
    const groups = page.locator("details[data-slot=past-week]");
    await expect(groups).toHaveCount(5);
    const labels = await groups.locator("summary").evaluateAll((els) => els.map((el) => el.textContent ?? ""));
    expect(labels.map((l) => l.match(/Week \d/)?.[0])).toEqual(["Week 5", "Week 4", "Week 3", "Week 2", "Week 1"]);

    const week5 = groups.first();
    await expect(week5).toHaveAttribute("open", "");
    await expect(week5.locator("[data-cell=record]")).toHaveText(/^\d+-\d+(-\d+)?$/);
    await expect(week5.locator("[data-cell=units]")).toHaveText(/^[+−]?\d+\.\du$/);
    const rows = week5.locator("a[data-slot=past-row]");
    await expect(rows).toHaveCount(15);
    // A Georgia pick's row carries the picked line, the close, CLV and the final score.
    const georgia = rows.filter({ hasText: "UGA" }).first();
    await expect(georgia.locator("[data-cell=picked-line]")).toBeVisible();
    await expect(georgia.locator("[data-cell=close]")).toBeVisible();
    await expect(georgia.locator("[data-cell=clv]")).toHaveText(/^[+−]?\d\.\d$/);
    await expect(georgia.locator("[data-cell=score]")).toHaveText(/\w+ \d+, \w+ \d+/, INNER);

    // An older week opens from its header.
    const week4 = groups.nth(1);
    await expect(week4).not.toHaveAttribute("open", "");
    await week4.locator("summary").click();
    await expect(week4).toHaveAttribute("open", "");
    await expect(week4.locator("a[data-slot=past-row]").first()).toBeVisible();
  });

  test("asked for week 1, Past weeks shows the empty state and links back to the week's picks", async ({ page }) => {
    await openPicks(page, "/picks?season=2026&week=1&tab=past");
    await expect(page.locator("[data-slot=no-past-weeks]")).toBeVisible();
    await expect(page.getByText("No past weeks yet")).toBeVisible();
    await expect(page.getByText(/It's Week 1\. Past weeks fill in once/)).toBeVisible();
    await expect(page.locator("details[data-slot=past-week]")).toHaveCount(0);
    await page.getByRole("link", { name: "See this week's picks" }).click();
    await expect(page).toHaveURL(/\/picks\?season=2026&week=1$/);
    await expect(page.getByRole("link", { name: /^Week 1 · \d+$/ })).toHaveAttribute("aria-current", "page");
  });

  test("AC-6: no sideways scroll and 44px targets", async ({ page }, testInfo) => {
    const widths = testInfo.project.name === "desktop" ? [1440, 768] : [390];
    for (const width of widths) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
      await openPicks(page, "/picks?tab=past");
      await expect(page.locator("details[data-slot=past-week]").first()).toBeVisible();
      await noSideScroll(page);
      await tapTargets(page);
    }
  });

  test("AC-1: every past pick reads in full at every width (two-digit spreads included)", async ({ page }, testInfo) => {
    const widths = testInfo.project.name === "desktop" ? [1440, 768] : [390];
    for (const width of widths) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
      await openPicks(page, "/picks?tab=past");
      await page.locator("details[data-slot=past-week]").evaluateAll((els) => els.forEach((el) => el.setAttribute("open", "")));
      const bets = page.locator("a[data-slot=past-row] [data-cell=bet]");
      expect(await bets.count()).toBeGreaterThan(40);
      const clipped = await bets.evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => `${el.textContent} (${el.scrollWidth}>${el.clientWidth})`),
      );
      expect(clipped, `at ${width}`).toEqual([]);
    }
  });
});

test.describe("States (AC-5)", () => {
  test("a week with no picks shows the no-picks note, and its past weeks still list", async ({ page }) => {
    await openPicks(page, "/picks?season=2026&week=7");
    await expect(page.locator("[data-slot=no-picks]")).toBeVisible();
    await expect(page.getByText("No picks this week")).toBeVisible();
    await expect(page.getByText(/None of Week 7's lines do\./)).toBeVisible();
    await expect(page.locator(ROW)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Past weeks · 6" })).toBeVisible();
  });

  test("the skeleton is drawn at the loaded size and the pulse stops under reduced motion", async ({
    page,
    viewport,
  }) => {
    // The cold preview's API answers 3 s late (cold-api.mjs), so loading.tsx stays on screen.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${COLD_PREVIEW_URL}/picks`, { waitUntil: "commit" });

    const skeleton = page.getByRole("status", { name: "Loading this week's picks" });
    await expect(skeleton).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Picks" })).toBeVisible();
    const bars = skeleton.locator("[data-slot=skeleton-row]");
    expect(await bars.count()).toBe(9);
    await expect(skeleton.locator(".animate-pulse").first()).toHaveCSS("animation-name", "none");
    const drawnStrip = (await page.locator("[data-slot=skeleton-strip]").boundingBox())!.height;
    const drawnRow = (await bars.first().boundingBox())!.height;

    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15_000 });
    await expect(skeleton).toHaveCount(0);
    const loadedStrip = (await page.locator("[data-slot=picks-record]").boundingBox())!.height;
    expect(Math.abs(loadedStrip - drawnStrip)).toBeLessThanOrEqual(viewport!.width < 768 ? 40 : 24);
    // A loaded row is as tall as the skeleton's (a card on a phone carries a note on live and final picks).
    const loadedRow = (await olemiss(page).boundingBox())!.height;
    expect(Math.abs(loadedRow - drawnRow)).toBeLessThanOrEqual(viewport!.width < 768 ? 30 : 12);
  });
});

// Best lines (journey 5, TASK-087) at the contest servers' clock, Thu 2026-10-08 10:00 PM ET
// (playwright.config.ts): the seeded week-6 slate with its market lines and the Splash contest's.
// Like the Contest journeys it runs against the API that clock is set on, and the page lays each
// game out by width, so every check reads visible elements.

const BEST_ROW = "a[data-slot=best-row]";

test.describe("Best lines (journey 5, TASK-087)", () => {
  // The contest call takes a second or more when the whole suite runs on the test DB.
  const slow = expect.configure({ timeout: 30_000 });
  test.describe.configure({ timeout: 90_000 });
  test.use({ baseURL: CONTEST_WEB_URL });

  const bet = (row: Locator) => visible(row.locator("[data-cell=bet]"));

  async function openBest(page: Page, url = "/picks?tab=best") {
    await page.goto(url);
    await slow(page.locator(BEST_ROW).first()).toBeVisible();
  }

  test("AC-1, AC-2, AC-5: OU +7 first with the Splash tag and the market's line, the threshold line, the banner", async ({
    page,
  }) => {
    await openBest(page);
    await expect(page.getByRole("link", { name: /^Best lines · \d+$/ })).toHaveAttribute("aria-current", "page");

    const first = page.locator(BEST_ROW).first();
    await expect(bet(first)).toHaveText("OU +7");
    await expect(visible(first.locator("[data-slot=source-tag]"))).toHaveText("Splash");
    // The market's line at Thu 10 PM is the Thursday pull, OU +6 (the design's +6.5 is Saturday's).
    await expect(visible(first.locator("[data-cell=other]"))).toHaveText(/^Market OU \+6 · \d+%$/);
    await expect(visible(first.locator("[data-cell=cover]"))).toHaveText(/^\d+%$/);
    await expect(visible(first.locator("[data-cell=edge]"))).toHaveText(/^\+\d\.\d OU$/);

    // Ranked by cover %: the covers read high to low (within the rows above the line, then below it).
    const rows = page.locator(BEST_ROW);
    const count = await rows.count();
    expect(count).toBeGreaterThan(4);
    const covers: number[] = [];
    for (let i = 0; i < count; i++) {
      covers.push(parseInt(await visible(rows.nth(i).locator("[data-cell=cover]")).innerText(), 10));
    }
    const above = await rows.evaluateAll((els) => els.map((el) => (el as HTMLElement).hasAttribute("data-above")));
    const clears = covers.filter((_, i) => above[i]);
    const rest = covers.filter((_, i) => !above[i]);
    expect(clears).toEqual([...clears].sort((a, b) => b - a));
    expect(rest).toEqual([...rest].sort((a, b) => b - a));

    // The dashed line falls between the last row that clears the rules and the first that doesn't.
    const line = page.locator("[data-slot=pick-threshold]");
    await expect(line).toContainText("Pick threshold · edge ≥ 2.5");
    const around = await line.evaluate((el) => ({
      before: (el.previousElementSibling as HTMLElement | null)?.hasAttribute("data-above") ?? null,
      after: (el.nextElementSibling as HTMLElement | null)?.hasAttribute("data-above") ?? null,
    }));
    expect(around).toEqual({ before: true, after: false });

    // The banner quotes the response's bin, and the badge is on screen.
    await expect(page.locator("[data-slot=calibration-bin]")).toHaveText(/^In the backtest: \d+\.\d% predicted, \d+\.\d% hit\.$/);
    await expect(visible(page.locator("[data-slot=uncalibrated-badge]")).first()).toBeVisible();
    await expect(visible(page.locator("[data-cover-pct]")).first()).toHaveCSS("text-decoration-line", "underline");
    await expect(visible(page.locator("[data-cover-pct]")).first()).toHaveCSS("text-decoration-style", "dotted");
  });

  test("AC-3: 'Splash only' leaves the games with a contest line, drops Iowa, Kentucky, Northwestern and Utah, and Ole Miss reads MISS +3", async ({
    page,
  }) => {
    await openBest(page);
    const all = page.locator(BEST_ROW);
    const before = await all.count();
    const hiddenSchools = ["Iowa", "Kentucky", "Northwestern", "Utah"];

    // The games that have a contest line: the row is the contest's, or its other source is.
    const withContest = await all.evaluateAll(
      (els) =>
        els.filter((el) => {
          const other = el.querySelector("[data-cell=other]")?.textContent ?? "";
          return (el as HTMLElement).dataset.source === "contest" || other.startsWith("Splash");
        }).length,
    );
    expect(withContest).toBeGreaterThan(0);
    expect(withContest).toBeLessThan(before);

    // At both lines the market is the better one for Ole Miss, shown at +3.5.
    await expect(bet(all.filter({ hasText: "Ole Miss" }).first())).toHaveText("MISS +3.5");
    for (const school of hiddenSchools) await expect(all.filter({ hasText: school }).first()).toBeAttached();

    await page.getByRole("button", { name: "Splash only" }).click();
    await expect(page.getByRole("button", { name: "Splash only" })).toHaveAttribute("aria-pressed", "true");
    await expect(all).toHaveCount(withContest);
    await expect(bet(all.filter({ hasText: "Ole Miss" }).first())).toHaveText("MISS +3");
    for (const school of hiddenSchools) await expect(all.filter({ hasText: school })).toHaveCount(0);
    const hidden = page.locator("[data-slot=best-hidden]");
    await expect(hidden).toContainText("Not in the contest, so hidden:");
    for (const school of hiddenSchools) await expect(hidden).toContainText(school);
    // Every row left is the contest's, and OU +7 is still first.
    expect(await all.evaluateAll((els) => els.every((el) => (el as HTMLElement).dataset.source === "contest"))).toBe(true);
    await expect(bet(all.first())).toHaveText("OU +7");

    // Back to both: the dropped games return.
    await page.getByRole("button", { name: "Splash + Market" }).click();
    await expect(all).toHaveCount(before);
    await expect(page.locator("[data-slot=best-hidden]")).toHaveCount(0);
  });

  test("AC-4: This Week's Slate / Best lines switch shows the same first row", async ({ page }) => {
    await openBest(page);
    const picksFirst = await bet(page.locator(BEST_ROW).first()).innerText();
    const picksRows = await page.locator(BEST_ROW).count();

    await page.goto("/");
    await slow(page.getByRole("heading", { level: 1, name: "This Week" })).toBeVisible();
    await page.getByRole("link", { name: /^Best lines · \d+$/ }).click();
    await expect(page).toHaveURL(/\/\?view=best$/);
    await slow(page.getByRole("heading", { name: "Best lines to bet now" })).toBeVisible();
    await expect(page.locator(BEST_ROW)).toHaveCount(picksRows);
    await expect(bet(page.locator(BEST_ROW).first())).toHaveText(picksFirst);
    // And back to the slate.
    await page.getByRole("link", { name: "Slate", exact: true }).click();
    await slow(page.locator("a[data-slot=game-row]").first()).toBeVisible();
  });

  test("AC-5: This Week and the Contest slate carry the label too", async ({ page }) => {
    await page.goto("/");
    await slow(page.locator("a[data-slot=game-row]").first()).toBeVisible();
    await expect(visible(page.locator("[data-slot=calibration-note] [data-slot=uncalibrated-badge]"))).toHaveCount(1);
    await expect(visible(page.locator("[data-cover-pct]")).first()).toHaveCSS("text-decoration-style", "dotted");

    await page.goto("/contest");
    await slow(page.locator("[data-slot=contest-game]").first()).toBeVisible();
    await expect(visible(page.locator("[data-slot=calibration-note] [data-slot=uncalibrated-badge]"))).toHaveCount(1);
    await expect(visible(page.locator("[data-slot=contest-game] [data-cover-pct]")).first()).toHaveCSS(
      "text-decoration-style",
      "dotted",
    );
  });

  test("AC-6: no sideways scroll and 44px targets on Picks › Best lines and This Week › Best lines", async (
    { page },
    testInfo,
  ) => {
    const widths = testInfo.project.name === "desktop" ? [1440, 768] : [390];
    for (const width of widths) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
      for (const url of ["/picks?tab=best", "/?view=best"]) {
        await openBest(page, url);
        await noSideScroll(page);
        await tapTargets(page);
      }
    }
  });
});

// The two switch-server tests for Picks (one server-side call; the API-stopped state with Retry)
// live in shell.spec.ts beside the shell's, so the specs sharing the switch server never run at once.

// TASK-093: stepping through weeks, and the filters on Past weeks. The arrows start at 1280, so a
// narrower screen steps through the list the week label opens.

const PICKER = "#shell-week-picker";

async function stepToWeek(page: Page, from: number, to: number) {
  const bar = page.getByRole("banner");
  if ((page.viewportSize()?.width ?? 0) >= 1280) {
    for (let week = from; week > to; week--) {
      await bar.getByRole("link", { name: "Previous week" }).click();
      await expect(bar.getByRole("button", { name: `2026 · Week ${week - 1}` })).toBeVisible();
    }
    return;
  }
  await visible(bar.locator("button[popovertarget=shell-week-picker]")).click();
  const picker = page.locator(PICKER);
  await picker.getByRole("button", { name: `2026 · Week ${to}` }).click();
  if ((page.viewportSize()?.width ?? 0) < 768) await picker.getByRole("link", { name: `Show 2026 · Week ${to}` }).click();
}

/** Picks tier C from the row (768 and up) or the phone's sheet, closing it again. */
async function chooseTierC(page: Page) {
  if ((page.viewportSize()?.width ?? 0) >= 768) {
    await visible(page.getByRole("group", { name: "Tier" })).getByRole("button", { name: "C" }).click();
    return;
  }
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filter picks" });
  await sheet.getByRole("group", { name: "Tier" }).getByRole("button", { name: "C" }).click();
  await sheet.getByRole("button", { name: /^Show \d+ picks?$/ }).click();
  await expect(sheet).toBeHidden();
}

async function expectTierC(page: Page, on: boolean) {
  if ((page.viewportSize()?.width ?? 0) >= 768) {
    const chip = visible(page.getByRole("group", { name: "Tier" })).getByRole("button", { name: "C" });
    await expect(chip).toHaveAttribute("aria-pressed", String(on));
  } else {
    await expect(page.getByRole("button", { name: on ? "Filters, 1 on" : "Filters", exact: true })).toBeVisible();
  }
}

test.describe("Week stepping (TASK-093)", () => {
  test("AC-1: stepping back opens Week 5, with the season to date unchanged", async ({ page }) => {
    await openWeek(page);
    const season = page.locator("[data-slot=picks-record] > div").first();
    const before = await season.innerText();

    await stepToWeek(page, 6, 5);

    await expect(page).toHaveURL(/\/picks\?season=2026&week=5$/);
    await expect(page.getByRole("link", { name: "Week 5 · 15" })).toHaveAttribute("aria-current", "page");
    await expect(page.locator(ROW)).toHaveCount(15);
    expect(await season.innerText()).toBe(before);
    // The week's box is named for the week on screen.
    const box = page.locator("[data-slot=week-record]");
    await expect(box).toContainText("Week 5");
    await expect(box).not.toContainText("This week");
  });

  test("AC-1: stepping on Past weeks keeps the tab", async ({ page }) => {
    await openPicks(page, "/picks?tab=past");
    await stepToWeek(page, 6, 5);
    await expect(page).toHaveURL(/\/picks\?season=2026&week=5&tab=past$/);
    await expect(page.locator("details[data-slot=past-week]")).toHaveCount(4);
  });

  test("AC-2: there is nothing before Week 1 or after the newest week", async ({ page }) => {
    const width = page.viewportSize()?.width ?? 0;
    const bar = page.getByRole("banner");
    if (width >= 1280) {
      await openWeek(page);
      await expect(bar.getByRole("link", { name: "Next week" })).toHaveAttribute("aria-disabled", "true");
      await expect(bar.getByRole("link", { name: "Previous week" })).not.toHaveAttribute("aria-disabled", "true");
      await openWeek(page, "/picks?season=2026&week=1");
      await expect(bar.getByRole("link", { name: "Previous week" })).toHaveAttribute("aria-disabled", "true");
      await expect(bar.getByRole("link", { name: "Next week" })).not.toHaveAttribute("aria-disabled", "true");
    } else {
      // No arrows below 1280: the list offers weeks 1 to 6 and nothing else.
      await openWeek(page);
      await visible(bar.locator("button[popovertarget=shell-week-picker]")).click();
      const weeks = page.locator(PICKER).getByRole("button", { name: /^2026 · / });
      await expect(weeks).toHaveCount(6);
      await expect(weeks.first()).toHaveAccessibleName("2026 · Week 1");
      await expect(weeks.last()).toHaveAccessibleName("2026 · Week 6");
    }
  });
});

test.describe("Filters on Past weeks (TASK-093)", () => {
  test("AC-3: Tier C lists each week's tier-C picks under 'N of M picks match filters'", async ({ page }) => {
    await openPicks(page, "/picks?tab=past");
    const groups = page.locator("details[data-slot=past-week]");
    await expect(groups).toHaveCount(5);
    const tally = () =>
      groups.evaluateAll((els) =>
        els.map((el) => {
          const rows = [...el.querySelectorAll<HTMLElement>("a[data-slot=past-row]")];
          return { all: rows.length, c: rows.filter((r) => r.dataset.tier === "C").length };
        }),
      );
    const before = await tally();
    expect(before.some((g) => g.c > 0 && g.c < g.all)).toBe(true);
    await expect(page.locator("[data-slot=past-footer]")).toHaveCount(0);

    await chooseTierC(page);

    await expect(groups.locator("[data-slot=past-footer]")).toHaveCount(5);
    expect(await tally()).toEqual(before.map((g) => ({ all: g.c, c: g.c })));
    for (const [i, g] of before.entries()) {
      const group = groups.nth(i);
      await expect(group.locator("[data-slot=past-footer]")).toHaveText(`${g.c} of ${g.all} picks match filters`);
      await expect(group.locator("[data-slot=no-match]")).toHaveCount(g.c === 0 ? 1 : 0);
    }
  });

  test("AC-4: a filter set on Week holds on Past weeks and back, and clears on another week", async ({ page }) => {
    await openWeek(page);
    await chooseTierC(page);
    const shown = await page.locator(ROW).count();

    await page.getByRole("link", { name: /^Past weeks · / }).click();
    await expect(page.locator("details[data-slot=past-week]").first()).toBeVisible();
    await expectTierC(page, true);
    await expect(page.locator("[data-slot=past-footer]").first()).toContainText("match filters");

    await page.getByRole("link", { name: /^Week 6 · / }).click();
    await expect(page.locator(ROW).first()).toBeVisible();
    await expectTierC(page, true);
    await expect(page.locator(ROW)).toHaveCount(shown);

    await stepToWeek(page, 6, 5);
    await expect(page.locator(ROW)).toHaveCount(15);
    await expectTierC(page, false);
  });

  test("AC-5: at 390, 768 and 1440 neither control adds sideways scroll or goes under 44px", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "sets its own viewports");
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
      for (const [url, content] of [["/picks", ROW], ["/picks?tab=past", "details[data-slot=past-week]"]]) {
        await openPicks(page, url);
        await expect(page.locator(content).first()).toBeVisible();
        await noSideScroll(page);
        await tapTargets(page);
        const bar = page.getByRole("banner");
        const controls = visible(bar.locator("button[popovertarget=shell-week-picker], [aria-label$=' week']"));
        expect(await controls.count(), `week control at ${width}`).toBe(width >= 1280 ? 3 : 1);
        await atLeast44(controls);

        await visible(bar.locator("button[popovertarget=shell-week-picker]")).click();
        const picker = page.locator(PICKER);
        await expect(picker).toBeVisible();
        await noSideScroll(page);
        await atLeast44(visible(picker.locator("button, a")));
      }
    }
  });
});

async function atLeast44(targets: Locator) {
  for (const target of await targets.all()) {
    const box = (await target.boundingBox())!;
    const what = await target.evaluate((el) => el.outerHTML.slice(0, 120));
    expect(box.height, what).toBeGreaterThanOrEqual(44);
    expect(box.width, what).toBeGreaterThanOrEqual(44);
  }
}
