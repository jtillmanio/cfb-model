import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";

// Performance (S-08, TASK-089) on the seeded fixture at the clock the rest of e2e uses (Sat
// 2026-10-10 2:15 PM ET, playwright.config.ts): the season reads 32-24-1 (Tulane @ Memphis won
// Thursday; TASK-088's tests), the backtest is the seeded v1.0 summary. The page lays out by width
// (a phone gets the summary and a second screen, D-087), so elements a width hides stay in the
// document: every check reads visible elements only.

const SUMMARY = "[data-slot=kpi-tiles]";
const DETAIL = "[data-slot=edge-buckets]";

/** Open the page and wait for the screen the URL asks for: a phone's detail view hides the tiles. */
async function openPerformance(page: Page, url = "/performance", ready = SUMMARY) {
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, name: "Performance" })).toBeVisible();
  await expect(page.locator(ready)).toBeVisible();
}

const visible = (locator: Locator) => locator.filter({ visible: true });
const stat = (page: Page, name: string) => page.locator("[data-slot=kpi-tiles]").locator(`[data-stat="${name}"]`);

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

test("AC-1: the KPI tiles read the response's record, win % against break-even, units, ROI and CLV", async ({ page }) => {
  await openPerformance(page);
  await expect(stat(page, "record")).toHaveText("32-24-1");
  await expect(stat(page, "win-pct")).toHaveText("57.1%");
  await expect(page.locator("[data-slot=kpi-win]")).toContainText("Break-even 52.4%");
  await expect(stat(page, "range")).toHaveText(/^95% range \d\d\.\d–\d\d\.\d%$/);
  await expect(stat(page, "units")).toHaveText("+5.6u");
  // 5.6u on 56 graded picks at 1.1u each; the shell's average CLV for the same picks is +0.78.
  await expect(stat(page, "roi")).toHaveText("+9.1%");
  await expect(stat(page, "clv")).toHaveText("+0.8 pts");
  await expect(page.locator("[data-slot=clv]")).toContainText("vs the closing line");
  // The 56 graded and the 9 of week 6 (one final, eight still to play).
  await expect(stat(page, "picks")).toHaveText("65");
  await expect(page.locator("[data-slot=picks]")).toContainText("56 graded · 1 push · 8 pending");
  await expect(page.locator("[data-slot=status-line]")).toContainText("Through Week 5 · Week 6 in progress");
});

test("AC-2: the BACKTEST frame is dashed, apart from the live tiles, and holds the validation and holdout runs", async ({
  page,
}) => {
  await openPerformance(page);
  const frame = page.locator("[data-slot=backtest-frame]");
  await expect(frame).toBeVisible();
  await expect(frame).toContainText("Backtest");
  await expect(frame).toContainText("Not live results. Never added to the numbers above.");
  await expect(frame.getByRole("group", { name: "Validation 2016–2023 · 54.1% · 1,184 picks" })).toBeVisible();
  await expect(frame.getByRole("group", { name: "Holdout 2024–2025 · 53.2% · 263 picks" })).toBeVisible();
  const dashed = await frame.evaluate((el) => getComputedStyle(el).borderTopStyle);
  expect(dashed).toBe("dashed");
  // Apart: the frame sits outside the tiles, and none of the live tiles holds a backtest number.
  await expect(page.locator("[data-slot=kpi-tiles]").locator("[data-slot=backtest-frame]")).toHaveCount(0);
  await expect(page.locator("[data-slot=kpi-tiles]")).not.toContainText("54.1%");
});

test("AC-3: the units chart draws the live line and the backtest pace", async ({ page }) => {
  await openPerformance(page);
  const chart = page.locator("[data-slot=units-chart]");
  await expect(chart).toBeVisible();
  await expect(chart.locator("path.recharts-line-curve")).toHaveCount(2);
  await expect(chart.locator("circle[data-marker=filled]").first()).toBeVisible();
  await expect(chart.locator("circle[data-marker=hollow]").first()).toBeVisible();
  await expect(chart).toContainText("Backtest pace");
});

test("AC-5: a phone opens the detail screen from the link; from 768 the sections are already there", async ({
  page,
  viewport,
}) => {
  await openPerformance(page);
  const detail = page.locator("[data-part=detail]");
  const link = page.getByRole("link", { name: /Edge buckets, calibration & breakdowns/ });
  if ((viewport?.width ?? 0) < 768) {
    await expect(detail).toBeHidden();
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/performance\?view=detail$/);
    await expect(page.locator("[data-slot=kpi-tiles]")).toBeHidden();
    await expect(page.locator("[data-slot=edge-buckets]")).toBeVisible();
    await expect(page.locator("[data-slot=calibration]")).toBeVisible();
    // Tables as cards on a phone (D-087).
    await expect(visible(page.locator("[data-breakdown=tier] [data-card]"))).toHaveCount(3);
    await expect(page.locator("[data-breakdown=tier] table")).toBeHidden();
    await page.locator("main").getByRole("link", { name: "Performance", exact: true }).click();
    await expect(page.locator("[data-slot=kpi-tiles]")).toBeVisible();
  } else {
    await expect(link).toBeHidden();
    await expect(page.locator("[data-slot=edge-buckets]")).toBeVisible();
    await expect(page.locator("[data-slot=calibration]")).toBeVisible();
    await expect(visible(page.locator("[data-breakdown=tier] tbody tr"))).toHaveCount(3);
  }
});

test("AC-3: the calibration table's 65%+ row reads 59.6% and −5.4 on the seeded backtest", async ({ page }) => {
  await openPerformance(page, "/performance?view=detail", DETAIL);
  const row = page.locator("[data-slot=gap-table] [data-bin='65%+']");
  await expect(row.locator("td").nth(0)).toHaveText("59.6%");
  await expect(row.locator("td").nth(1)).toHaveText("−5.4");
});

test("AC-5: the All-time switch changes the scope and keeps the view", async ({ page }) => {
  await openPerformance(page);
  await visible(page.getByRole("link", { name: "All-time" })).click();
  await expect(page).toHaveURL(/\/performance\?scope=all$/);
  await expect(page.getByRole("link", { name: "All-time" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("[data-slot=kpi-tiles]")).toContainText("all-time");
});

test("AC-6: no sideways scroll and 44px tap targets, on the summary and the detail", async ({ page }) => {
  await openPerformance(page);
  await noSideScroll(page);
  await tapTargets(page);
  await openPerformance(page, "/performance?view=detail", DETAIL);
  await noSideScroll(page);
  await tapTargets(page);
});

test("AC-6: at 768 there is no sideways scroll and the targets are 44px", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "sets its own viewport");
  await page.setViewportSize({ width: 768, height: 1024 });
  await openPerformance(page);
  await expect(page.locator("[data-slot=edge-buckets]")).toBeVisible();
  await noSideScroll(page);
  await tapTargets(page);
});

test("TASK-095: the tier table shows each tier's threshold and backtest record", async ({ page, viewport }) => {
  const phone = (viewport?.width ?? 0) < 768;
  await openPerformance(page, phone ? "/performance?view=detail" : "/performance", phone ? DETAIL : SUMMARY);
  const tier = page.locator("[data-breakdown=tier]");
  // The seeded v1.0: thresholds 5 / 3.5 / 2.5, and its published backtest's records by tier.
  const expected = [
    ["A", "edge ≥ 5.0", "56.3% · 241"],
    ["B", "edge ≥ 3.5", "54.3% · 431"],
    ["C", "edge ≥ 2.5", "52.9% · 512"],
  ];
  for (const [key, threshold, record] of expected) {
    const row = visible(tier.locator(phone ? `[data-card=${key}]` : `[data-row=${key}]`));
    await expect(row.locator("[data-cell=threshold]")).toHaveText(threshold);
    await expect(row.locator("[data-cell=backtest]")).toHaveText(phone ? `BACKTEST ${record}` : record);
  }
  await expect(visible(tier.getByText("BACKTEST", { exact: true }))).toHaveCount(phone ? 3 : 1);
  await noSideScroll(page);
});
