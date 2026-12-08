import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { COLD_PREVIEW_URL, SWITCH_API_URL, SWITCH_WEB_URL } from "./test-env";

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

// One switch server, so these run one at a time in the desktop project only.
test.describe("API switched off and on (AC-5)", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1280, "one switch server: desktop only");

  async function control(request: import("@playwright/test").APIRequestContext, action: "up" | "down") {
    expect((await request.post(`${SWITCH_API_URL}/__e2e/${action}`)).ok()).toBe(true);
  }

  async function apiCalls(request: import("@playwright/test").APIRequestContext): Promise<number> {
    return ((await (await request.get(`${SWITCH_API_URL}/__e2e/count`)).json()) as { count: number }).count;
  }

  test.afterEach(async ({ request }) => {
    await control(request, "up");
  });

  test("a page load makes exactly one server-side API call", async ({ page, request }) => {
    const before = await apiCalls(request);
    await openWeek(page, `${SWITCH_WEB_URL}/picks`);
    await page.waitForLoadState("networkidle");
    expect((await apiCalls(request)) - before).toBe(1);
  });

  test("with the API stopped it shows API unreachable inside the shell and no picks, and Retry loads them", async ({
    page,
    request,
  }) => {
    await control(request, "down");
    await page.goto(`${SWITCH_WEB_URL}/picks`);

    const alert = page.getByRole("alert").filter({ hasText: "Couldn't reach the server" });
    await expect(alert).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Picks" })).toBeVisible();
    // D-096: no saved copies, so no picks and no saved-copy sentence.
    await expect(page.locator(ROW)).toHaveCount(0);
    await expect(page.getByText(/saved copy/i)).toHaveCount(0);
    await expect(page.getByRole("banner")).toContainText("Can't reach the server");

    await control(request, "up");
    await alert.getByRole("button", { name: "Retry" }).click();
    await expect(page.locator(ROW).first()).toBeVisible();
    await expect(alert).toHaveCount(0);
  });
});
