import type { Page } from "playwright/test";
import { centerOf, drag, expect, openScenario, press, test } from "./support";

interface Box {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

async function rangeBox(page: Page): Promise<Box> {
  const text = (await page.locator("output[data-cell-range-text]").textContent()) ?? "";
  const match = /^(\d+):(\d+)-(\d+):(\d+)$/.exec(text);
  if (match === null) throw new Error("the cell range output is not a box: " + text);
  return { top: Number(match[1]), left: Number(match[2]), bottom: Number(match[3]), right: Number(match[4]) };
}

test.describe("cell grid range selection", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "cell-grid", "react");
    await expect(page.locator('[data-row="0"][data-col="0"]')).toBeVisible();
  });

  test("selects a visible rectangle by logical cell coordinates", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await drag(page, cell(1, 1), await centerOf(cell(3, 3)));

    await expect(page.locator("output[data-cell-range-text]")).toHaveText("1:1-3:3");
    await expect(page.locator("[data-in-range]")).toHaveCount(9);
    await expect(cell(1, 1)).toHaveAttribute("data-in-range", "");
    await expect(cell(3, 3)).toHaveAttribute("data-in-range", "");
    await expect(cell(3, 4)).not.toHaveAttribute("data-in-range");
    await expect(cell(4, 3)).not.toHaveAttribute("data-in-range");
  });

  test("moves the active cell and Shift range across virtual rows by keyboard", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);

    await cell(2, 1).click();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("2:1");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-2:1");
    await expect(cell(2, 1)).toBeFocused();

    await page.keyboard.down("Shift");
    await page.keyboard.press("PageDown");
    await page.keyboard.press("PageDown");
    await page.keyboard.press("PageDown");
    await page.keyboard.up("Shift");

    await expect(page.locator("output[data-active-cell-text]")).toHaveText("26:1");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-26:1");
    await expect(cell(26, 1)).toBeVisible();
    await expect(cell(26, 1)).toBeFocused();
    await expect(cell(26, 1)).toHaveAttribute("data-active-cell", "");
    await expect(cell(2, 1)).toHaveCount(0);
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);

    await page.keyboard.press("ArrowDown");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("27:1");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("27:1-27:1");
    await expect(cell(27, 1)).toBeFocused();

    await cell(27, 3).click({ modifiers: ["Shift"] });
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("27:1");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("27:1-27:3");
    await expect(cell(27, 3)).toHaveAttribute("data-in-range", "");
    await expect(cell(27, 1)).toBeFocused();
  });

  test("extends the range across virtual rows while autoscroll resamples a stationary pointer", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const grid = page.locator("[data-cell-grid]");
    const gridBox = await grid.boundingBox();
    if (gridBox === null) throw new Error("the cell grid has no box");
    const columnThreeX = (await centerOf(cell(2, 3))).x;

    await press(page, cell(2, 1), { x: columnThreeX, y: gridBox.y + gridBox.height - 6 });
    await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(200);
    await expect.poll(async () => (await rangeBox(page)).bottom).toBeGreaterThan(10);
    const held = await rangeBox(page);
    expect(held).toMatchObject({ top: 2, left: 1, right: 3 });

    await page.mouse.up();
    const dropped = await rangeBox(page);
    expect(dropped).toMatchObject({ top: 2, left: 1, right: 3 });
    expect(dropped.bottom).toBeGreaterThan(10);
    await expect(cell(2, 1)).toHaveCount(0);
    await expect(cell(dropped.bottom, 3)).toBeVisible();
    await expect(cell(dropped.bottom, 3)).toHaveAttribute("data-in-range", "");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);

    await cell(dropped.bottom, 4).click({ modifiers: ["Shift"] });
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-" + String(dropped.bottom) + ":4");
    await expect(cell(dropped.bottom, 4)).toHaveAttribute("data-in-range", "");
  });
});
