import type { Locator, Page } from "@playwright/test";

import { ROUTES } from "../../scripts/perf/routes.mjs";
import { expect, test } from "./fixtures";
import { COLD_PREVIEW_URL } from "./test-env";

// Game Detail (S-03, TASK-091) on the seeded fixture at the slate's time (Sat 2026-10-10 2:15 PM
// ET, playwright.config.ts), reached the way a person gets there: a game's row on This Week. The
// expected values are the fixture's responses (`GET /api/py/games/{id}`), formatted by format.ts.

const ROW = "a[data-slot=game-row]";

const visible = (locator: Locator) => locator.filter({ visible: true });

/** Open This Week and tap the one game between two schools (exact names). */
async function openGame(page: Page, away: string, home: string) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "This Week" })).toBeVisible();
  const team = (name: string) => page.getByText(name, { exact: true });
  const row = page.locator(ROW).filter({ has: team(away) }).filter({ has: team(home) });
  await expect(row).toHaveCount(1);
  await row.click();
  await expect(page).toHaveURL(/\/games\/\d+$/);
  await expect(page.locator("[data-slot=the-number]")).toBeVisible();
}

const number = (page: Page) => page.locator("[data-slot=the-number]");
const cell = (page: Page, name: string) => number(page).locator(`[data-cell=${name}]`);

async function aboveTheFold(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  expect(box, "has a box").not.toBeNull();
  const height = page.viewportSize()!.height;
  expect(box!.y + box!.height, "bottom edge inside the first screen").toBeLessThanOrEqual(height);
}

test("AC-1: journey 2, This Week → Texas vs Oklahoma, The Number above the fold", async ({ page }) => {
  await openGame(page, "Texas", "Oklahoma");
  await expect(page.getByRole("heading", { level: 1, name: "Texas vs Oklahoma" })).toBeAttached();

  const market = cell(page, "market");
  await expect(market.locator("[data-slot=market-value]")).toHaveText("TEX −6.5");
  await expect(market.locator("[data-slot=market-sub]")).toHaveText("Opened TEX −7");
  await expect(market.locator("[data-slot=market-spark]")).toBeVisible();
  await expect(cell(page, "model").locator("[data-slot=model-value]")).toHaveText("TEX −1.3");
  await expect(cell(page, "edge").locator("[data-slot=edge-pill]")).toHaveText("+5.2 OU");
  await expect(cell(page, "edge").locator("[data-slot=edge-tier]")).toHaveText("A");
  // The response's cover % (64.7%), not the design's 63%.
  await expect(cell(page, "cover").locator("[data-cover-pct]")).toHaveText("65%");
  await expect(cell(page, "win").locator("[data-slot=win-value]")).toHaveText(/TEX\s*54%\s*OU\s*46%/);
  await expect(number(page).locator("[data-slot=picked]")).toHaveText("Picked at OU +6.5 · now OU +6.5 · CLV 0.0");

  for (const slot of ["market-value", "model-value", "edge-pill", "cover-value", "win-value", "picked"]) {
    await aboveTheFold(page, number(page).locator(`[data-slot=${slot}]`));
  }
});

test("AC-1: the header names both teams with rank and record, kickoff and venue", async ({ page }) => {
  await openGame(page, "Texas", "Oklahoma");
  const header = page.locator("header[data-slot=game-header]");
  await expect(header).toContainText("#2");
  await expect(header).toContainText("Texas");
  await expect(header).toContainText("Oklahoma");
  await expect(header.locator("[data-slot=game-when]")).toContainText("Sat 10/10 · 7:30 PM ET");
  await expect(header.locator("[data-slot=game-when]")).toContainText("Cotton Bowl, Dallas · neutral site");
});

test("TASK-094 AC-2, AC-3: ATS beside W-L in the header, and Recent form vs the spread", async ({ page }) => {
  await openGame(page, "Furman", "Clemson");
  const records = page.locator("header[data-slot=game-header] [data-slot=team-record]");
  await expect(records).toHaveText(["FCS", "4-0 · 3-1 ATS"]);

  const card = page.locator("[data-slot=recent-form]");
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByRole("heading", { name: "Recent form vs the spread" })).toBeVisible();
  const rows = card.locator("[data-slot=form-row]");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("No games against the spread yet");
  const marks = rows.last().getByRole("img");
  await expect(marks).toHaveText(["Wk 2", "Wk 3", "Wk 4", "Wk 5"]);
  await expect(rows.last().locator("[data-slot=form-record]")).toHaveText("3-1 ATS");
  // Below Line movement.
  const line = (await page.locator("[data-slot=line-movement]").boundingBox())!;
  expect((await card.boundingBox())!.y).toBeGreaterThanOrEqual(line.y + line.height);
  // In the one column the Mobile board puts it after Unit matchup.
  if (page.viewportSize()!.width < 1024) {
    const units = (await page.locator("[data-slot=unit-matchup]").boundingBox())!;
    expect((await card.boundingBox())!.y).toBeGreaterThanOrEqual(units.y + units.height);
  }
});

test("TASK-094: Texas vs Oklahoma has no earlier games, and the sparkline names its days", async ({ page }) => {
  await openGame(page, "Texas", "Oklahoma");
  const records = page.locator("header[data-slot=game-header] [data-slot=team-record]");
  await expect(records).toHaveText(["0-0 · 0-0 ATS", "0-0 · 0-0 ATS"]);
  await expect(page.locator("[data-slot=recent-form]").getByText("No games against the spread yet")).toHaveCount(2);
  await expect(cell(page, "market").locator("[data-slot=spark-days] span")).toHaveText([
    "Sun",
    "Mon",
    "Tue",
    "Thu",
    "Sat",
  ]);
});

test("AC-2: Line movement steps through all five pulls with kickoff and the pick marked", async ({ page }) => {
  await openGame(page, "Texas", "Oklahoma");
  const card = page.locator("[data-slot=line-movement]");
  await card.scrollIntoViewIfNeeded();
  await expect(card.locator("[data-point]")).toHaveCount(5);
  await expect(card.locator("[data-slot=line-caption]")).toHaveText(
    "Texas spread at each line snapshot · opened −7, now −6.5",
  );
  await expect(card.locator(".recharts-reference-line")).toHaveCount(1);
  await expect(card.locator(".recharts-reference-dot")).toHaveCount(1);
});

test("TASK-092 AC-1: the drivers waterfall lands on the model margin, +1.3 TEX", async ({ page }) => {
  await openGame(page, "Texas", "Oklahoma");
  const card = page.locator("[data-slot=drivers]");
  await card.scrollIntoViewIfNeeded();
  // One neutral bar per driver: Home field and three stats, each side.
  await expect(card.locator("[data-slot=driver-bar]")).toHaveCount(7);
  await expect(card.locator("[data-slot=driver-row]").first().locator("[data-slot=driver-label]")).toHaveText(
    "Texas pass offense vs Oklahoma pass defense",
  );
  await expect(card.locator("[data-slot=driver-row]").first().locator("[data-slot=driver-points]")).toHaveText("+3.8");
  await expect(card.locator("[data-slot=driver-row]").last().locator("[data-slot=driver-running]")).toHaveText("= +1.3");
  for (const name of ["Matchup", "Side", "Pts", "Running"]) {
    await expect(card.locator("[data-slot=drivers-header]").getByText(name, { exact: true })).toBeVisible();
  }
  const total = card.locator("[data-slot=driver-total]");
  await expect(total.locator("[data-slot=driver-total-value]")).toHaveText("+1.3");
  await expect(total).toContainText("Model margin");
  await expect(total).toContainText("= model line TEX −1.3");
  // The bars hold still while the explanation switches.
  const bars = card.locator("[data-slot=driver-bar]");
  const before = await bars.evaluateAll((els) => els.map((el) => el.getAttribute("style")));
  await page.getByRole("button", { name: /Show the math/ }).click();
  await expect(card.locator("[data-slot=explain]")).toContainText("Positive helps Texas, negative helps Oklahoma: 3.8 − 2.4 − 1.6 + 0.9 + 0.4 + 0.2 + 0.0 = +1.3");
  expect(await bars.evaluateAll((els) => els.map((el) => el.getAttribute("style")))).toEqual(before);
});

test("TASK-092 AC-2, AC-3, AC-4: the curve, the outcome split, the unit bars and the disabled adjustment", async ({
  page,
}) => {
  await openGame(page, "Texas", "Oklahoma");
  const curve = page.locator("[data-slot=margin-distribution]");
  await curve.scrollIntoViewIfNeeded();
  await expect(curve.locator("[data-slot=distribution-subtitle]")).toHaveText(
    "Where the final score could land · centred on TEX by 1.3 · σ 13.8",
  );
  await expect(curve.locator("[data-slot=distribution-chart]")).toContainText("Market TEX −6.5");
  // The caption's % is The Number's cover % (65%, not the design's 63%).
  await expect(curve.locator("[data-slot=distribution-caption]")).toHaveText("Oklahoma covers in 65% of outcomes.");
  await expect(curve.locator("[data-slot=split-part]")).toHaveText(["46%", "19%", "35%"]);

  // The axis labels stay inside the card and never touch each other, even at 390 px (Review R2).
  const axis = curve.locator("[data-slot=distribution-chart] svg text", { hasText: /^(Even|\w+ by \d+)$/ });
  await expect(axis.first()).toBeVisible();
  const boxes = await axis.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right };
    }),
  );
  const card = (await curve.boundingBox())!;
  expect(boxes.length).toBeGreaterThanOrEqual(3);
  for (const [i, box] of boxes.entries()) {
    expect(box.left).toBeGreaterThanOrEqual(card.x);
    expect(box.right).toBeLessThanOrEqual(card.x + card.width);
    if (i > 0) expect(box.left).toBeGreaterThan(boxes[i - 1].right);
  }

  // TASK-096 AC-1: both sides' cover % and the axis title, inside the card and clear of each other.
  const sides = curve.locator("[data-slot=side-label]");
  await expect(sides).toHaveText([/OU covers\s*65%/, /TEX covers\s*35%/]);
  const title = curve.locator("[data-slot=axis-title]");
  await expect(title).toHaveText("Final margin · Oklahoma wins ← → Texas wins");
  const [ou, tex] = [(await sides.first().boundingBox())!, (await sides.last().boundingBox())!];
  const caption = (await title.boundingBox())!;
  const frame = (await curve.boundingBox())!;
  for (const box of [ou, tex, caption]) {
    expect(box.x).toBeGreaterThanOrEqual(frame.x);
    expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
  }
  expect(ou.x + ou.width).toBeLessThan(tex.x);
  // Neither the model's line nor the market's runs through a label.
  for (const line of await curve.locator(".recharts-reference-line-line").all()) {
    const x = (await line.boundingBox())!.x;
    for (const box of [ou, tex]) expect(x < box.x || x > box.x + box.width).toBe(true);
  }
  for (let i = 0; i < (await axis.count()); i++) {
    const tick = (await axis.nth(i).boundingBox())!;
    expect(tick.y).toBeGreaterThanOrEqual(Math.max(ou.y + ou.height, tex.y + tex.height));
    expect(tick.y + tick.height).toBeLessThanOrEqual(caption.y + 1);
  }

  const units = page.locator("[data-slot=unit-matchup]");
  await units.scrollIntoViewIfNeeded();
  await expect(units.getByRole("img", { name: "TEX offense 97th" })).toBeVisible();
  await expect(units.getByRole("img", { name: "OU defense 99th" })).toBeVisible();
  await expect(units.locator("[data-slot=unit-group]")).toHaveCount(2);

  const adjust = page.locator("[data-slot=manual-adjustment]");
  await adjust.scrollIntoViewIfNeeded();
  await expect(adjust).toContainText("Coming later");
  await expect(adjust.getByRole("combobox", { name: "Team to adjust" })).toBeDisabled();
  await expect(adjust.getByRole("textbox", { name: "Points to adjust" })).toBeDisabled();
  await expect(adjust.getByRole("textbox", { name: "Reason for adjustment" })).toBeDisabled();
  await expect(adjust.getByRole("button", { name: "Apply" })).toBeDisabled();
  await expect(adjust.getByRole("button", { name: "Apply" })).toHaveAttribute("aria-disabled", "true");
});

test("TASK-092 AC-5: a game with a prediction and no stored drivers still draws the curve and the matchup", async ({
  page,
}) => {
  await openGame(page, "Furman", "Clemson");
  await expect(page.locator("[data-slot=drivers-empty]")).toContainText("This prediction has no driver breakdown.");
  await expect(page.locator("[data-slot=margin-distribution]")).toBeAttached();
  await expect(page.locator("[data-slot=distribution-chart]")).not.toContainText("Market");
  await expect(page.locator("[data-slot=split-part]")).toHaveCount(0);
  await expect(page.locator("[data-slot=unit-matchup]")).toContainText("FUR offense");
  await expect(page.locator("[data-slot=unit-matchup]")).toContainText("Not rated");
});

test.describe("AC-3: live, final, no line and not a pick", () => {
  test("Purdue @ Ohio State: the live band and the pregame Number frozen at kickoff", async ({ page }) => {
    await openGame(page, "Purdue", "Ohio State");
    const band = page.locator("[data-slot=status-band]");
    await expect(band).toHaveAttribute("data-kind", "live");
    await expect(band.locator("[data-slot=band-tag]")).toHaveText("LIVE · Q3 9:12");
    await expect(band.locator("[data-slot=band-score]")).toHaveText("PUR 3 · OSU 24");
    await expect(band.locator("[data-slot=band-result]")).toHaveText("OSU −27.5 · Not covering yet");
    await expect(number(page).locator("[data-slot=number-sub]")).toContainText("Pregame · frozen at kickoff");
    await expect(cell(page, "market")).toContainText("Closing line");
  });

  test("UNLV @ Boise State: the final band, 24–31, and the result against the spread", async ({ page }) => {
    await openGame(page, "UNLV", "Boise State");
    const band = page.locator("[data-slot=status-band]");
    await expect(band).toHaveAttribute("data-kind", "final");
    await expect(band.locator("[data-slot=band-score]")).toHaveText("UNLV 24 · BSU 31");
    // The fixture made no pick on this game: the band says who covered instead.
    await expect(band.locator("[data-slot=band-result]")).toHaveText("No pick · UNLV +10 covered");
    await expect(number(page).locator("[data-slot=number-sub]")).toContainText("Pregame · frozen at kickoff");
  });

  test("Furman @ Clemson: No line yet, the model's line, no edge or tier", async ({ page }) => {
    await openGame(page, "Furman", "Clemson");
    await expect(page.locator("[data-slot=status-band]")).toHaveCount(0);
    await expect(cell(page, "market").locator("[data-slot=market-value]")).toHaveText("No line");
    await expect(cell(page, "model").locator("[data-slot=model-value]")).toHaveText("CLEM −34.0");
    await expect(cell(page, "edge").locator("[data-slot=edge-pill], [data-slot=edge-tier]")).toHaveCount(0);
    await expect(cell(page, "edge")).toContainText("Needs a market line");
    await expect(cell(page, "cover").locator("[data-cover-pct]")).toHaveCount(0);
  });

  test("Michigan @ Northwestern: the edge as plain muted text, no tier", async ({ page }) => {
    await openGame(page, "Michigan", "Northwestern");
    await expect(cell(page, "edge").locator("[data-slot=edge-text]")).toHaveText("+0.6 NW");
    await expect(cell(page, "edge").locator("[data-slot=edge-pill], [data-slot=edge-tier]")).toHaveCount(0);
    await expect(number(page).locator("[data-slot=picked]")).toHaveText("Not a pick · below v1.0's 2.5-pt threshold");
  });
});

test.describe("AC-5: loading, not found", () => {
  test("an unknown game id shows not-found inside the shell, not a 500", async ({ page }) => {
    for (const path of ["/games/999999", "/games/not-a-game"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBeLessThan(500);
      await expect(page.getByRole("heading", { level: 1, name: "Game not found" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Back to This Week" })).toHaveAttribute("href", "/");
      // Inside the shell: its navigation is drawn.
      await expect(visible(page.getByRole("link", { name: "This Week" })).first()).toBeVisible();
    }
  });

  test("a slow API draws the skeleton, then the page", async ({ page }) => {
    await page.goto(`${COLD_PREVIEW_URL}/games/9`, { waitUntil: "commit" });
    await expect(page.getByRole("status", { name: "Loading game" })).toBeVisible();
    await expect(page.locator("[data-slot=the-number]")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("status", { name: "Loading game" })).toHaveCount(0);
  });
});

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

async function noSideScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

test("AC-6: no sideways scroll and 44px targets, at this width and at 768", async ({ page }) => {
  for (const [away, home] of [
    ["Texas", "Oklahoma"],
    ["Purdue", "Ohio State"],
    ["Furman", "Clemson"],
  ]) {
    await openGame(page, away, home);
    await noSideScroll(page);
    await tapTargets(page);
  }
  if ((page.viewportSize()?.width ?? 0) >= 1440) {
    await page.setViewportSize({ width: 768, height: 1024 });
    // Texas vs Oklahoma draws every panel (drivers and all); NC State @ Michigan State is the busy one.
    for (const [away, home] of [
      ["Texas", "Oklahoma"],
      ["NC State", "Michigan State"],
    ]) {
      await openGame(page, away, home);
      await noSideScroll(page);
      await tapTargets(page);
    }
  }
});

// The Lighthouse routes (scripts/perf/routes.mjs) name the fixture's games by id: if the fixture's
// ids ever move, this fails before Lighthouse measures the wrong page.
test("the Game Detail Lighthouse routes land on their games", async ({ page }) => {
  const expected: Record<string, string> = {
    "game-detail": "Texas vs Oklahoma",
    "game-detail-large": "NC State @ Michigan State",
  };
  const routes = ROUTES.filter((r) => r.id in expected);
  expect(routes.map((r) => r.id).sort()).toEqual(Object.keys(expected).sort());
  for (const route of routes) {
    await page.goto(route.path);
    await expect(page.getByRole("heading", { level: 1, name: expected[route.id] })).toBeAttached();
  }
  // The large instance draws its twenty pulls.
  await page.locator("[data-slot=line-movement]").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-slot=line-movement] [data-point]")).toHaveCount(20);
});
