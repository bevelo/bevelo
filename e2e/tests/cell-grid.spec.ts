import type { Page } from "playwright/test";
import { centerOf, drag, expect, expectSettled, focusedKey, openScenario, press, test } from "./support";

declare global {
  interface Window {
    __beveloCellGridRenders?: number;
  }
}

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

async function clickRowCheckbox(page: Page, row: number, shift = false): Promise<void> {
  const rowElement = page.locator(`[data-key="row-${row}"]`);
  await rowElement.hover();
  const checkbox = rowElement.locator("[data-row-select-checkbox]");
  if (shift) await checkbox.click({ modifiers: ["Shift"] });
  else await checkbox.click();
}

test.describe("cell grid range selection", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "cell-grid", "react");
    await expect(page.locator('[data-row="0"][data-col="0"]')).toBeVisible();
  });

  test("selects a visible rectangle by logical cell coordinates", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const start = await centerOf(cell(1, 1));
    const end = await centerOf(cell(3, 3));
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const rendersBeforeMove = await page.evaluate(() => window.__beveloCellGridRenders ?? 0);
    expect(rendersBeforeMove).toBeGreaterThan(0);

    await page.mouse.move(end.x, end.y, { steps: 16 });
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("1:1-3:3");
    expect(await page.evaluate(() => window.__beveloCellGridRenders ?? 0)).toBe(rendersBeforeMove);
    await page.mouse.up();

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

  test("copies and pastes logical cells with exact internal text and single-value fill", async ({ page, context }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });

    await cell(0, 0).click();
    await cell(1, 1).click({ modifiers: ["Shift"] });
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("0:0-1:1");
    await page.keyboard.press("ControlOrMeta+c");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("'=danger line\tr0c1\nr1c0\tr1c1");

    await cell(4, 0).click();
    await page.keyboard.press("ControlOrMeta+v");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("4:0");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("4:0-5:1");
    await expect.poll(() => cell(4, 0).evaluate((element) => element.textContent)).toBe("=danger\nline");
    await expect.poll(() => cell(4, 1).evaluate((element) => element.textContent)).toBe("r0c1");
    await expect.poll(() => cell(5, 0).evaluate((element) => element.textContent)).toBe("r1c0");
    await expect.poll(() => cell(5, 1).evaluate((element) => element.textContent)).toBe("r1c1");

    await cell(2, 2).click();
    await page.keyboard.press("ControlOrMeta+c");
    await cell(6, 1).click();
    await cell(7, 2).click({ modifiers: ["Shift"] });
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("6:1-7:2");
    await page.keyboard.press("ControlOrMeta+v");
    await expect.poll(() => cell(6, 1).evaluate((element) => element.textContent)).toBe("r2c2");
    await expect.poll(() => cell(6, 2).evaluate((element) => element.textContent)).toBe("r2c2");
    await expect.poll(() => cell(7, 1).evaluate((element) => element.textContent)).toBe("r2c2");
    await expect.poll(() => cell(7, 2).evaluate((element) => element.textContent)).toBe("r2c2");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("6:1-7:2");
  });

  test("copies and pastes a logical range across unmounted virtual rows", async ({ page, context }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });

    await cell(2, 1).click();
    await page.keyboard.down("Shift");
    await page.keyboard.press("PageDown");
    await page.keyboard.press("PageDown");
    await page.keyboard.press("PageDown");
    await page.keyboard.up("Shift");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-26:1");
    await expect(cell(2, 1)).toHaveCount(0);
    await expect(cell(26, 1)).toBeFocused();
    await page.evaluate(() => navigator.clipboard.writeText("sentinel"));

    await page.keyboard.press("ControlOrMeta+c");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).not.toBe("sentinel");
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const lines = copied.split("\n");
    expect(lines).toHaveLength(25);
    expect(lines[0]).toBe("r2c1");
    expect(lines[24]).toBe("r26c1");

    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("28:1");
    await page.keyboard.press("ControlOrMeta+v");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("28:1-52:1");
    await expect.poll(() => cell(28, 1).evaluate((element) => element.textContent)).toBe("r2c1");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);
  });

  test("deletes a batch range with host eligibility while preserving selection", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);

    await cell(1, 1).click();
    await cell(2, 4).click({ modifiers: ["Shift"] });
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("1:1-2:4");
    await page.keyboard.press("Delete");

    await expect(page.locator("output[data-cell-deletion-text]")).toHaveText("1:1-2:4/6");
    for (const row of [1, 2]) {
      for (const column of [1, 2, 3]) {
        await expect.poll(() => cell(row, column).evaluate((element) => element.textContent)).toBe("");
      }
      await expect.poll(() => cell(row, 4).evaluate((element) => element.textContent)).toBe(["Open", "Done", "Blocked"][row % 3]);
    }
    await expect.poll(() => cell(1, 0).evaluate((element) => element.textContent)).toBe("r1c0");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("1:1-2:4");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");

    await cell(3, 2).click();
    await page.keyboard.press("Backspace");
    await expect(page.locator("output[data-cell-deletion-text]")).toHaveText("3:2-3:2/1");
    await expect.poll(() => cell(3, 2).evaluate((element) => element.textContent)).toBe("");
  });

  test("deletes a logical range across unmounted virtual rows", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const grid = page.locator("[data-cell-grid]");

    await cell(2, 1).click();
    await page.keyboard.down("Shift");
    await page.keyboard.press("PageDown");
    await page.keyboard.press("PageDown");
    await page.keyboard.up("Shift");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-18:1");
    await expect(cell(2, 1)).toHaveCount(0);

    await page.keyboard.press("Delete");
    await expect(page.locator("output[data-cell-deletion-text]")).toHaveText("2:1-18:1/17");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-18:1");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);

    await grid.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(cell(2, 1)).toBeVisible();
    await expect.poll(() => cell(2, 1).evaluate((element) => element.textContent)).toBe("");
    await expect.poll(() => cell(8, 1).evaluate((element) => element.textContent)).toBe("");
    await expect.poll(() => cell(2, 2).evaluate((element) => element.textContent)).toBe("r2c2");

    await grid.evaluate((element) => {
      element.scrollTop = 19 * 36;
    });
    await expect(cell(19, 1)).toBeVisible();
    await expect.poll(() => cell(19, 1).evaluate((element) => element.textContent)).toBe("r19c1");
  });

  test("fills values down and up from the active cell handle", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);

    await cell(1, 1).click();
    const downHandle = cell(1, 1).locator("[data-cell-fill-handle]");
    await expect(downHandle).toBeVisible();
    const rendersBeforeDrag = await page.evaluate(() => window.__beveloCellGridRenders ?? 0);
    expect(rendersBeforeDrag).toBeGreaterThan(0);
    await press(page, downHandle, await centerOf(cell(4, 1)));
    await expect(page.locator("output[data-fill-range-text]")).toHaveText("1:1-4:1");
    await expect(cell(2, 1)).toHaveAttribute("data-in-fill-preview", "");
    expect(await page.evaluate(() => window.__beveloCellGridRenders ?? 0)).toBe(rendersBeforeDrag);
    await page.mouse.up();
    await expect(page.locator("output[data-fill-range-text]")).toHaveText("none");
    await expect.poll(() => cell(2, 1).evaluate((element) => element.textContent)).toBe("r1c1");
    await expect.poll(() => cell(3, 1).evaluate((element) => element.textContent)).toBe("r1c1");
    await expect.poll(() => cell(4, 1).evaluate((element) => element.textContent)).toBe("r1c1");
    await expect.poll(() => cell(4, 2).evaluate((element) => element.textContent)).toBe("r4c2");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");

    await cell(4, 2).click();
    const upHandle = cell(4, 2).locator("[data-cell-fill-handle]");
    await drag(page, upHandle, await centerOf(cell(2, 2)));
    await expect.poll(() => cell(2, 2).evaluate((element) => element.textContent)).toBe("r4c2");
    await expect.poll(() => cell(3, 2).evaluate((element) => element.textContent)).toBe("r4c2");
    await expect.poll(() => cell(4, 2).evaluate((element) => element.textContent)).toBe("r4c2");
    await expect.poll(() => cell(2, 1).evaluate((element) => element.textContent)).toBe("r1c1");
  });

  test("fills through autoscroll while only the active row stays retained", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const grid = page.locator("[data-cell-grid]");
    const gridBox = await grid.boundingBox();
    if (gridBox === null) throw new Error("the cell grid has no box");

    await cell(2, 1).click();
    const initiallyMounted = new Set(await page.locator(".e2e-cell-grid-cell[data-col='1']").evaluateAll((elements) =>
      elements.map((element) => Number(element.getAttribute("data-row"))),
    ));
    const handle = cell(2, 1).locator("[data-cell-fill-handle]");
    const columnX = (await centerOf(cell(2, 1))).x;
    await press(page, handle, { x: columnX, y: gridBox.y + gridBox.height - 6 });
    await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(200);
    await expect.poll(async () => {
      const text = (await page.locator("output[data-fill-range-text]").textContent()) ?? "";
      const match = /^2:1-(\d+):1$/.exec(text);
      return match === null ? 0 : Number(match[1]);
    }).toBeGreaterThan(10);
    const previewText = (await page.locator("output[data-fill-range-text]").textContent()) ?? "";
    const targetRow = Number(/^2:1-(\d+):1$/.exec(previewText)?.[1]);
    expect(targetRow).toBeGreaterThan(10);
    const previewRows = await page.locator("[data-in-fill-preview]").evaluateAll((elements) =>
      elements.map((element) => Number(element.getAttribute("data-row"))),
    );
    expect(previewRows.some((row) => !initiallyMounted.has(row))).toBe(true);

    await page.mouse.up();
    await expect(page.locator("output[data-fill-range-text]")).toHaveText("none");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("2:1");
    await expect(cell(2, 1)).toHaveCount(1);
    await expect(cell(2, 1)).toBeFocused();
    expect(await grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(200);
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);

    await grid.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(cell(3, 1)).toBeVisible();
    await expect.poll(() => cell(3, 1).evaluate((element) => element.textContent)).toBe("r2c1");
    await expect.poll(() => cell(8, 1).evaluate((element) => element.textContent)).toBe("r2c1");
    await expect.poll(() => cell(3, 2).evaluate((element) => element.textContent)).toBe("r3c2");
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
    await expect(cell(2, 1)).toHaveCount(1);
    await expect(cell(2, 1)).toBeFocused();
    await expect(cell(dropped.bottom, 3)).toBeVisible();
    await expect(cell(dropped.bottom, 3)).toHaveAttribute("data-in-range", "");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);

    await cell(dropped.bottom, 4).click({ modifiers: ["Shift"] });
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-" + String(dropped.bottom) + ":4");
    await expect(cell(dropped.bottom, 4)).toHaveAttribute("data-in-range", "");
  });

  test("opens a select picker on the second click and commits a searched option", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const target = cell(1, 4);

    await target.click();
    await expect(page.locator("[data-select-picker]")).toBeHidden();
    await expect(target).toHaveAttribute("data-active-cell", "");

    await target.click();
    const picker = page.locator("[data-select-picker]");
    await expect(picker).toBeVisible();
    const search = page.locator("[data-select-search]");
    await expect(search).toBeFocused();
    const cellBox = await target.boundingBox();
    const pickerBox = await picker.boundingBox();
    if (cellBox === null || pickerBox === null) throw new Error("missing picker geometry");
    expect(Math.abs(pickerBox.x - cellBox.x)).toBeLessThan(8);
    expect(pickerBox.y).toBeGreaterThanOrEqual(cellBox.y + cellBox.height - 2);

    await page.keyboard.type("bl");
    await expect(picker.locator('[role="option"]')).toHaveCount(1);
    await expect(picker.locator('[role="option"]')).toContainText("Blocked");
    await page.keyboard.press("Enter");
    await expect(picker).toBeHidden();
    await expect.poll(() => target.evaluate((element) => element.textContent)).toBe("Blocked");
    await expect(target).toBeFocused();
  });

  test("opens a select picker with Enter and seeds its query from a printable key", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const target = cell(2, 4);

    await target.click();
    await page.keyboard.press("Enter");
    const picker = page.locator("[data-select-picker]");
    await expect(picker).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(target).toBeFocused();
    await expect.poll(() => target.evaluate((element) => element.textContent)).toBe("Blocked");

    await page.keyboard.press("d");
    await expect(picker).toBeVisible();
    await expect(page.locator("[data-select-search]")).toHaveValue("d");
    await expect(picker.locator('[role="option"]').first()).toBeVisible();
    await expect.poll(() => target.evaluate((element) => element.textContent)).toBe("Blocked");
  });

  test("closes a select picker outside without committing and lets the pressed cell win selection", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const target = cell(3, 4);
    const outside = cell(4, 2);

    await target.click();
    await page.keyboard.press("Enter");
    const picker = page.locator("[data-select-picker]");
    await expect(picker).toBeVisible();
    await expect.poll(() => target.evaluate((element) => element.textContent)).toBe("Open");

    await outside.click();
    await expect(picker).toBeHidden();
    await expect.poll(() => target.evaluate((element) => element.textContent)).toBe("Open");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("4:2");
  });

  test("edits a cell from Enter and commits with focus restoration", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);

    await cell(1, 1).click();
    await page.keyboard.press("Enter");
    const editor = cell(1, 1).locator("[data-cell-editor]");
    await expect(editor).toBeFocused();
    await expect(editor).toHaveText("r1c1");
    expect(await editor.evaluate(() => window.getSelection()?.toString())).toBe("r1c1");

    await editor.click();
    await expect(editor).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("changed");
    await page.keyboard.press("Enter");
    await expect(editor).toHaveCount(0);
    await expect.poll(() => cell(1, 1).evaluate((element) => element.textContent)).toBe("changed");
    await expect(cell(1, 1)).toBeFocused();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");
  });

  test("replaces a cell from a printable key and advances after Tab commit", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);

    await cell(2, 1).click();
    await page.keyboard.press("x");
    const editor = cell(2, 1).locator("[data-cell-editor]");
    await expect(editor).toBeFocused();
    await expect(editor).toHaveText("x");
    await page.keyboard.type("y");
    await expect(editor).toHaveText("xy");

    await page.keyboard.press("Tab");
    await expect(editor).toHaveCount(0);
    await expect.poll(() => cell(2, 1).evaluate((element) => element.textContent)).toBe("xy");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("2:2");
    await expect(cell(2, 2)).toBeFocused();
  });


  test("reverts a plaintext draft and navigates from arrow keys", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);

    await cell(5, 1).dblclick();
    const editor = cell(5, 1).locator("[data-cell-editor]");
    await expect(editor).toBeFocused();
    await page.keyboard.type("draft");
    await expect(editor).toHaveText("draft");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editor).toHaveText("r5c1");
    await expect(editor).toBeFocused();

    await page.keyboard.press("Shift+Enter");
    await expect(editor).toBeFocused();
    await expect(editor).toHaveCount(1);
    expect(await editor.evaluate((element) => element.textContent)).toContain("\n");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editor).toHaveText("r5c1");
    await page.keyboard.type("x");
    await expect(editor).toHaveText("r5c1x");
    await page.keyboard.press("ArrowRight");
    await expect(editor).toHaveCount(0);
    await expect.poll(() => cell(5, 1).evaluate((element) => element.textContent)).toBe("r5c1x");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("5:2");
    await expect(cell(5, 2)).toBeFocused();

    await cell(5, 2).dblclick();
    const second = cell(5, 2).locator("[data-cell-editor]");
    await page.keyboard.type("next");
    await page.keyboard.press("ArrowLeft");
    await expect(second).toBeFocused();
    await expect(second).toHaveCount(1);
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowLeft");
    await expect(second).toHaveCount(0);
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("5:1");

    await cell(5, 1).dblclick();
    const third = cell(5, 1).locator("[data-cell-editor]");
    await page.keyboard.press("ArrowDown");
    await expect(third).toHaveCount(0);
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("6:1");
    await expect(cell(6, 1)).toBeFocused();
  });


  test("keeps an editor session alive when its virtual row leaves the window", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const grid = page.locator("[data-cell-grid]");

    await cell(2, 1).click();
    await page.keyboard.press("Enter");
    const editor = cell(2, 1).locator("[data-cell-editor]");
    await expect(editor).toBeFocused();
    await page.keyboard.type("retained draft");
    await grid.evaluate((element) => {
      element.scrollTop = 30 * 36;
    });
    await expect(editor).toHaveCount(1);
    await expect(editor).toBeFocused();
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);

    await page.keyboard.type(" continued");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect.poll(() => cell(2, 1).evaluate((element) => element.textContent)).toBe("retained draft continued");
  });

  test("reorders columns while preserving stable cell identity", async ({ page, context }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const column = (id: string) => page.locator(`[data-zone="columns"] [data-key="${id}"]`);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
    await expect(column("col-1").locator("[data-column-drag-handle]")).toBeVisible();
    const target = await column("col-4").boundingBox();
    if (target === null) throw new Error("col-4 has no box");

    await press(page, column("col-1").locator("[data-column-drag-handle]"), { x: target.x + 30, y: target.y + 16 });
    await expect(page.locator("[data-cell-grid-row-overlay]")).toBeHidden();
    await expect.poll(() => cell(1, 1).evaluate((element) => element.textContent)).toBe("r1c2");
    await expect.poll(() => cell(1, 4).evaluate((element) => element.textContent)).toBe("r1c1");
    const heldShifted = await column("col-2").boundingBox();
    const heldVisualFirst = await cell(1, 1).boundingBox();
    if (heldShifted === null || heldVisualFirst === null) throw new Error("held column boxes are missing");
    expect(Math.abs(heldShifted.x - heldVisualFirst.x)).toBeLessThan(4);
    await page.mouse.up();

    await expect(page.locator("output[data-column-order-text]")).toHaveText("col-0,col-2,col-3,col-4,col-1");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("none");
    await expect(page.locator("[data-in-range]")).toHaveCount(0);
    await expect.poll(() => cell(1, 1).evaluate((element) => element.textContent)).toBe("r1c2");
    await expect.poll(() => cell(1, 3).evaluate((element) => element.textContent)).toBe("Done");
    await expect.poll(() => cell(1, 4).evaluate((element) => element.textContent)).toBe("r1c1");

    await cell(1, 4).click();
    await page.keyboard.press("ControlOrMeta+c");
    await cell(2, 1).click();
    await page.keyboard.press("ControlOrMeta+v");
    await expect.poll(() => cell(2, 1).evaluate((element) => element.textContent)).toBe("r1c1");
    await expect.poll(() => cell(2, 4).evaluate((element) => element.textContent)).toBe("r2c1");

    await cell(1, 2).click();
    await page.keyboard.press("Enter");
    await expect(cell(1, 2).locator("[data-cell-editor]")).toBeFocused();
    await expect(page.locator("[data-select-picker]")).toBeHidden();
    await page.keyboard.press("Escape");
    await cell(1, 3).click();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-select-picker]")).toBeVisible();
    await page.keyboard.press("Escape");

    const row2 = page.locator('[data-key="row-2"]');
    const targetRow = page.locator('[data-key="row-5"]');
    const rowTarget = await targetRow.boundingBox();
    if (rowTarget === null) throw new Error("row-5 has no box");
    await drag(page, row2.locator("[data-row-drag-handle]"), { x: rowTarget.x + 40, y: rowTarget.y + 4 });
    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-1,row-3,row-4,row-5,row-2,row-6,row-7,row-8,row-9,row-10,row-11|row2at:5");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("cancels a projected column reorder without committing", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const column = (id: string) => page.locator(`[data-zone="columns"] [data-key="${id}"]`);
    await cell(1, 1).click();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");
    const target = await column("col-4").boundingBox();
    if (target === null) throw new Error("col-4 has no box");

    await press(page, column("col-1").locator("[data-column-drag-handle]"), { x: target.x + 30, y: target.y + 16 });
    await expect.poll(() => cell(1, 1).evaluate((element) => element.textContent)).toBe("r1c2");
    await expect(column("col-1")).toHaveAttribute("data-dragging", "");

    await page.keyboard.press("Escape");
    await page.mouse.up();

    await expect(page.locator("output[data-column-order-text]")).toHaveText("col-0,col-1,col-2,col-3,col-4");
    await expect.poll(() => cell(1, 1).evaluate((element) => element.textContent)).toBe("r1c1");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");
    await expect(column("col-1")).not.toHaveAttribute("data-dragging", "");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("preserves active column identity through pointer column reorder", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const column = (id: string) => page.locator(`[data-zone="columns"] [data-key="${id}"]`);
    await cell(1, 1).click();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");
    const target = await column("col-4").boundingBox();
    if (target === null) throw new Error("col-4 has no box");

    await drag(page, column("col-1").locator("[data-column-drag-handle]"), { x: target.x + 30, y: target.y + 16 });

    await expect(page.locator("output[data-column-order-text]")).toHaveText("col-0,col-2,col-3,col-4,col-1");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:4");
    await expect(cell(1, 4)).toHaveAttribute("data-active-cell", "");
    await cell(1, 4).evaluate((element) => element.focus());
    await page.keyboard.press("Enter");
    const editor = cell(1, 4).locator("[data-cell-editor]");
    await expect(editor).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:3");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("copies from the preserved active column after reorder", async ({ page, context }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const column = (id: string) => page.locator(`[data-zone="columns"] [data-key="${id}"]`);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
    await cell(1, 1).click();
    const target = await column("col-4").boundingBox();
    if (target === null) throw new Error("col-4 has no box");

    await drag(page, column("col-1").locator("[data-column-drag-handle]"), { x: target.x + 30, y: target.y + 16 });

    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:4");
    await cell(1, 4).evaluate((element) => element.focus());
    await page.keyboard.press("ControlOrMeta+c");
    await cell(2, 1).click();
    await page.keyboard.press("ControlOrMeta+v");
    await expect.poll(() => cell(2, 1).evaluate((element) => element.textContent)).toBe("r1c1");
    await expect.poll(() => cell(2, 4).evaluate((element) => element.textContent)).toBe("r2c1");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("keeps select picker eligibility on the preserved active column", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const column = (id: string) => page.locator(`[data-zone="columns"] [data-key="${id}"]`);
    await cell(1, 4).click();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:4");
    const target = await column("col-4").boundingBox();
    if (target === null) throw new Error("col-4 has no box");

    await drag(page, column("col-1").locator("[data-column-drag-handle]"), { x: target.x + 30, y: target.y + 16 });

    await expect(page.locator("output[data-column-order-text]")).toHaveText("col-0,col-2,col-3,col-4,col-1");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:3");
    await cell(1, 3).evaluate((element) => element.focus());
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-select-picker]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("keeps active column identity while keyboard column drag reorders", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await cell(5, 3).click();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("5:3");
    const column1 = page.locator('[data-zone="columns"] [data-key="col-1"]');
    const handle = column1.locator("[data-column-drag-handle]");
    await handle.focus();
    await page.keyboard.press("Space");
    await expect(column1).toHaveAttribute("data-dragging", "");

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("5:3");
    await page.keyboard.press("Enter");

    await expect(page.locator("output[data-column-order-text]")).toHaveText("col-0,col-2,col-3,col-4,col-1");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("5:2");
    expect(await focusedKey(page)).toBe("col-1");
    await cell(5, 2).evaluate((element) => element.focus());
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("5:3");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("reorders a virtual row by pointer without starting cell selection", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const row2 = page.locator('[data-key="row-2"]');
    const targetRow = page.locator('[data-key="row-5"]');
    await expect(row2.locator("[data-row-drag-handle]")).toBeVisible();
    const target = await targetRow.boundingBox();
    if (target === null) throw new Error("row-5 has no box");

    await drag(page, row2.locator("[data-row-drag-handle]"), { x: target.x + 40, y: target.y + 4 });

    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-1,row-3,row-4,row-5,row-2,row-6,row-7,row-8,row-9,row-10,row-11|row2at:5");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("none");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("none");
    await expect(page.locator("[data-in-range]")).toHaveCount(0);
    await expect.poll(() => cell(2, 0).evaluate((element) => element.textContent)).toBe("r3c0");
    await expect.poll(() => cell(5, 0).evaluate((element) => element.textContent)).toBe("r2c0");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("commits an open editor before dragging its row", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await cell(2, 1).click();
    await page.keyboard.press("Enter");
    const editor = cell(2, 1).locator("[data-cell-editor]");
    await expect(editor).toBeFocused();
    await page.keyboard.type("draft");
    const row2 = page.locator('[data-key="row-2"]');
    const targetRow = page.locator('[data-key="row-5"]');
    const target = await targetRow.boundingBox();
    if (target === null) throw new Error("row-5 has no box");

    await drag(page, row2.locator("[data-row-drag-handle]"), { x: target.x + 40, y: target.y + 4 });

    await expect(editor).toHaveCount(0);
    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-1,row-3,row-4,row-5,row-2,row-6,row-7,row-8,row-9,row-10,row-11|row2at:5");
    await expect.poll(() => cell(5, 1).evaluate((element) => element.textContent)).toBe("draft");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("5:1");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("keeps active row identity while keyboard row drag reorders", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await cell(2, 1).click();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("2:1");
    const row2 = page.locator('[data-key="row-2"]');
    const handle = row2.locator("[data-row-drag-handle]");
    await handle.focus();
    await page.keyboard.press("Space");
    await expect(row2).toHaveAttribute("data-dragging", "");

    await page.keyboard.press("ArrowDown");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("2:1");
    await page.keyboard.press("Enter");

    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-1,row-3,row-2,row-4,row-5,row-6,row-7,row-8,row-9,row-10,row-11|row2at:3");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("3:1");
    await expect.poll(() => focusedKey(page)).toBe("row-2");
    await cell(3, 1).evaluate((element) => element.focus());
    await page.keyboard.press("ArrowUp");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("2:1");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("preserves range endpoint identity through row reorder", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await cell(2, 1).click();
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+ArrowDown");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("4:1");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-4:1");
    const row4 = page.locator('[data-key="row-4"]');
    const targetRow = page.locator('[data-key="row-6"]');
    const target = await targetRow.boundingBox();
    if (target === null) throw new Error("row-6 has no box");

    await drag(page, row4.locator("[data-row-drag-handle]"), { x: target.x + 40, y: target.y + 4 });

    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-1,row-2,row-3,row-5,row-6,row-4,row-7,row-8,row-9,row-10,row-11|row2at:2");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("6:1");
    await expect(page.locator("output[data-cell-range-text]")).toHaveText("2:1-6:1");
    await expect(cell(6, 1)).toHaveAttribute("data-active-cell", "");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("carries non-contiguous selected rows in visual order without moving cell selection state", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const selectionText = page.locator("output[data-row-selection-text]");
    await cell(1, 1).click();
    await clickRowCheckbox(page, 5);
    await clickRowCheckbox(page, 1);
    await clickRowCheckbox(page, 3);
    await expect(selectionText).toHaveText("3|anchor:row-3|rows:row-1,row-3,row-5|last:row-5");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");

    const row1 = page.locator('[data-key="row-1"]');
    const handle = row1.locator("[data-row-drag-handle]");
    await handle.focus();
    await page.keyboard.press("Space");
    await expect(row1).toHaveAttribute("data-dragging", "");
    const overlay = page.locator("[data-cell-grid-row-overlay]");
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveText("3 rows");
    const grid = page.locator("[data-cell-grid]");
    for (let count = 0; count < 27; count += 1) await page.keyboard.press("ArrowDown");
    await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(6 * 36);
    await expect(row1).toHaveAttribute("data-dragging", "");
    await expect(overlay).toHaveText("3 rows");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);
    for (let count = 0; count < 20; count += 1) await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");

    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-2,row-4,row-6,row-7,row-8,row-9,row-10,row-1,row-3,row-5,row-11|row2at:1");
    await expect(selectionText).toHaveText("3|anchor:row-3|rows:row-1,row-3,row-5|last:row-5");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("8:1");
    await expect.poll(() => focusedKey(page)).toBe("row-1");
    await expectSettled(page, page.locator("[data-cell-grid]"));
    await expect(overlay).toBeHidden();
  });

  test("drags an unselected row alone while preserving other selected rows", async ({ page }) => {
    await clickRowCheckbox(page, 2);
    await clickRowCheckbox(page, 4);
    await expect(page.locator("output[data-row-selection-text]")).toHaveText("2|anchor:row-4|rows:row-2,row-4|last:row-4");
    const row1 = page.locator('[data-key="row-1"]');
    const targetRow = page.locator('[data-key="row-5"]');
    const target = await targetRow.boundingBox();
    if (target === null) throw new Error("row-5 has no box");

    await drag(page, row1.locator("[data-row-drag-handle]"), { x: target.x + 80, y: target.y + 4 });

    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-2,row-3,row-4,row-5,row-1,row-6,row-7,row-8,row-9,row-10,row-11|row2at:1");
    await expect(page.locator("output[data-row-selection-text]")).toHaveText("2|anchor:row-4|rows:row-2,row-4|last:row-4");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("unions and subtracts Shift checkbox ranges without dropping outside rows", async ({ page }) => {
    const selectionText = page.locator("output[data-row-selection-text]");
    await clickRowCheckbox(page, 8);
    await clickRowCheckbox(page, 2);
    await clickRowCheckbox(page, 4, true);
    await expect(selectionText).toHaveText("4|anchor:row-4|rows:row-2,row-3,row-4,row-8|last:row-8");

    await clickRowCheckbox(page, 2);
    await clickRowCheckbox(page, 4, true);

    await expect(selectionText).toHaveText("1|anchor:row-4|rows:row-8|last:row-8");
    await expect(page.locator('[data-key="row-8"]')).toHaveAttribute("data-row-selected", "");
    await expect(page.locator('[data-key="row-3"]')).not.toHaveAttribute("data-row-selected", "");
  });

  test("selects and clears all logical rows from the header checkbox", async ({ page }) => {
    const selectAll = page.locator("[data-row-select-all]");
    const selectionText = page.locator("output[data-row-selection-text]");
    await clickRowCheckbox(page, 1);
    await expect(selectionText).toHaveText("1|anchor:row-1|rows:row-1|last:row-1");
    await expect(selectAll).not.toBeChecked();
    expect(await selectAll.evaluate((element: HTMLInputElement) => element.indeterminate)).toBe(true);

    await page.locator(".e2e-cell-grid-frame").hover();
    await selectAll.click();
    await expect(selectionText).toContainText("1000|anchor:row-1|rows:row-0,row-1,row-2");
    await expect(selectionText).toContainText("|last:row-999");
    await expect(selectAll).toBeChecked();
    expect(await selectAll.evaluate((element: HTMLInputElement) => element.indeterminate)).toBe(false);

    await selectAll.click();
    await expect(selectionText).toHaveText("0|anchor:row-1|rows:|last:-");
    await expect(selectAll).not.toBeChecked();

    await clickRowCheckbox(page, 4, true);
    await expect(selectionText).toHaveText("4|anchor:row-4|rows:row-1,row-2,row-3,row-4|last:row-4");
  });

  test("extends checkbox ranges across unmounted virtual rows and restores selected rows", async ({ page }) => {
    const selectionText = page.locator("output[data-row-selection-text]");
    const grid = page.locator("[data-cell-grid]");
    await clickRowCheckbox(page, 1);
    await grid.evaluate((element) => {
      element.scrollTop = 41 * 36;
    });
    await expect(page.locator('[data-key="row-41"]')).toBeVisible();
    await expect(page.locator('[data-key="row-1"]')).toHaveCount(0);

    await clickRowCheckbox(page, 41, true);

    await expect(selectionText).toContainText("41|anchor:row-41|rows:row-1,row-2,row-3");
    await expect(selectionText).toContainText("|last:row-41");
    await expect(page.locator('[data-key="row-41"]')).toHaveAttribute("data-row-selected", "");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);

    await grid.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(page.locator('[data-key="row-1"]')).toBeVisible();
    await expect(page.locator('[data-key="row-1"]')).toHaveAttribute("data-row-selected", "");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);
  });

  test("keeps checkbox keyboard input out of cell selection navigation", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    const checkbox = page.locator('[data-key="row-2"] [data-row-select-checkbox]');
    await cell(1, 1).click();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");
    await checkbox.evaluate((element) => element.focus());
    await expect(checkbox).toBeFocused();

    await page.keyboard.press("Space");
    await expect(page.locator("output[data-row-selection-text]")).toHaveText("1|anchor:row-2|rows:row-2|last:row-2");
    await page.keyboard.press("ArrowDown");

    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");
    await expect(checkbox).toBeFocused();
  });

  test("keeps mounted rows bounded while dragging a large selected range", async ({ page }) => {
    const grid = page.locator("[data-cell-grid]");
    const selectionText = page.locator("output[data-row-selection-text]");
    await clickRowCheckbox(page, 0);
    await grid.evaluate((element) => {
      element.scrollTop = 120 * 36;
    });
    await expect(page.locator('[data-key="row-120"]')).toBeVisible();
    await clickRowCheckbox(page, 120, true);
    await expect(selectionText).toContainText("121|");

    await grid.evaluate((element) => {
      element.scrollTop = 0;
    });
    const row1 = page.locator('[data-key="row-1"]');
    await expect(row1).toBeVisible();
    await clickRowCheckbox(page, 2);
    await expect(selectionText).toContainText("120|");

    const handle = row1.locator("[data-row-drag-handle]");
    await handle.focus();
    await page.keyboard.press("Space");
    await expect(row1).toHaveAttribute("data-dragging", "");
    const overlay = page.locator("[data-cell-grid-row-overlay]");
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveText("120 rows");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);

    for (let count = 0; count < 20; count += 1) await page.keyboard.press("ArrowDown");
    await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(4 * 36);
    await expect(row1).toHaveCount(1);
    await expect(row1).toHaveAttribute("data-dragging", "");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);
    expect(await page.locator(".e2e-cell-grid-row:visible").count()).toBeGreaterThan(3);
    const targetRow = page.locator("[data-drop-target]");
    await expect(targetRow).toHaveCount(1);
    await expect(targetRow).toBeVisible();
    await expect(targetRow).toHaveAttribute("data-drop-edge", /^(before|after)$/);

    const scrollBeforeCancel = await grid.evaluate((element) => element.scrollTop);
    await page.keyboard.press("Escape");
    await expectSettled(page, grid);
    await expect(overlay).toBeHidden();
    await expect(selectionText).toContainText("120|");
    await expect(page.locator("output[data-row-order-text]")).toContainText("row-0,row-1,row-2,row-3");
    await expect.poll(() => focusedKey(page)).toBe("row-1");
    await expect(row1).toBeVisible();
    expect(await grid.evaluate((element) => element.scrollTop)).toBeLessThan(scrollBeforeCancel);
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);
  });

  test("retains a dragged row through autoscroll without mounting the grid", async ({ page }) => {
    const row2 = page.locator('[data-key="row-2"]');
    const grid = page.locator("[data-cell-grid]");
    const box = await grid.boundingBox();
    if (box === null) throw new Error("the cell grid has no box");

    await press(page, row2.locator("[data-row-drag-handle]"), { x: box.x + 80, y: box.y + box.height - 6 });
    await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(200);
    await expect(row2).toHaveCount(1);
    await expect(row2).toHaveAttribute("data-dragging", "");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);

    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(page.locator("output[data-row-order-text]")).toContainText("row-0,row-1,row-2,row-3");
    await expect(page.locator("output[data-row-order-text]")).toContainText("row2at:2");
    await expectSettled(page, page.locator("[data-cell-grid]"));
  });

  test("saves on Escape and focus-out when escape saves drafts", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);

    await cell(3, 1).dblclick();
    const editor = cell(3, 1).locator("[data-cell-editor]");
    await expect(editor).toBeFocused();
    await page.keyboard.type("escape draft");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect.poll(() => cell(3, 1).evaluate((element) => element.textContent)).toBe("escape draft");

    await cell(3, 2).dblclick();
    const second = cell(3, 2).locator("[data-cell-editor]");
    await expect(second).toBeFocused();
    await page.keyboard.type("outside draft");
    await cell(4, 2).click();
    await expect(second).toHaveCount(0);
    await expect.poll(() => cell(3, 2).evaluate((element) => element.textContent)).toBe("outside draft");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("4:2");
  });
});

test.describe("query-backed cell grid", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "cell-grid", "react", "&query");
    await expect(page.locator("output[data-query-text]")).toContainText("all|pages:1|rows:60|total:180|more:true");
    await expect(page.locator('[data-row="0"][data-col="1"]')).toBeVisible();
  });

  test("appends pages without losing row selection across the virtual window", async ({ page }) => {
    const grid = page.locator("[data-cell-grid]");
    const selectionText = page.locator("output[data-row-selection-text]");
    await clickRowCheckbox(page, 2);
    await expect(selectionText).toHaveText("1|anchor:row-2|rows:row-2|last:row-2");
    const editable = page.locator('[data-row="1"][data-col="1"]');
    await editable.dblclick();
    await page.keyboard.type("query edit");
    await page.keyboard.press("Enter");
    await expect(editable).toHaveText("query edit");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);
    await expect(page.locator("output[data-query-write-settled-text]")).toHaveText("1");

    await grid.evaluate((element) => {
      element.scrollTop = 55 * 36;
    });
    await expect(page.locator('[data-key="row-60"]')).toBeVisible();
    await expect(page.locator("output[data-query-text]")).toContainText("all|pages:2|rows:120|total:180|more:true");
    await expect(selectionText).toHaveText("1|anchor:row-2|rows:row-2|last:row-2");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);
    await expect(page.locator('[data-key="row-2"]')).toHaveCount(0);

    await grid.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(page.locator('[data-key="row-2"]')).toBeVisible();
    await expect(page.locator('[data-key="row-2"]')).toHaveAttribute("data-row-selected", "");
    await expect(editable).toHaveText("query edit");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);
  });

  test("selects delivered rows across a page boundary and keeps select-all scoped to delivered rows", async ({ page }) => {
    const grid = page.locator("[data-cell-grid]");
    const selectionText = page.locator("output[data-row-selection-text]");
    const selectAll = page.locator("[data-row-select-all]");
    await grid.evaluate((element) => {
      element.scrollTop = 55 * 36;
    });
    await expect(page.locator('[data-key="row-60"]')).toBeVisible();
    await expect(page.locator("output[data-query-text]")).toContainText("all|pages:2|rows:120|total:180|more:true");

    await clickRowCheckbox(page, 58);
    await clickRowCheckbox(page, 61, true);
    await expect(selectionText).toHaveText("4|anchor:row-61|rows:row-58,row-59,row-60,row-61|last:row-61");

    await clickRowCheckbox(page, 58);
    await clickRowCheckbox(page, 61, true);
    await expect(selectionText).toHaveText("0|anchor:row-61|rows:|last:-");

    await grid.evaluate((element) => {
      element.scrollTop = 0;
    });
    await page.locator(".e2e-cell-grid-frame").hover();
    await selectAll.click();
    await expect(selectionText).toContainText("120|anchor:row-61|rows:row-0,row-1,row-2");
    await expect(selectionText).toContainText("|last:row-119");
    expect(await selectAll.evaluate((element: HTMLInputElement) => element.indeterminate)).toBe(false);
  });

  test("carries selected rows from different query pages in visual order", async ({ page }) => {
    const grid = page.locator("[data-cell-grid]");
    const selectionText = page.locator("output[data-row-selection-text]");
    await clickRowCheckbox(page, 1);
    await clickRowCheckbox(page, 3);
    await grid.evaluate((element) => {
      element.scrollTop = 55 * 36;
    });
    await expect(page.locator('[data-key="row-61"]')).toBeVisible();
    await expect(page.locator("output[data-query-text]")).toContainText("all|pages:2|rows:120|total:180|more:true");
    await clickRowCheckbox(page, 61);
    await expect(selectionText).toHaveText("3|anchor:row-61|rows:row-1,row-3,row-61|last:row-61");

    await grid.evaluate((element) => {
      element.scrollTop = 0;
    });
    const row1 = page.locator('[data-key="row-1"]');
    await expect(row1).toBeVisible();
    const targetRow = page.locator('[data-key="row-5"]');
    const target = await targetRow.boundingBox();
    if (target === null) throw new Error("row-5 has no box");
    await drag(page, row1.locator("[data-row-drag-handle]"), { x: target.x + 80, y: target.y + 4 });

    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-2,row-4,row-5,row-1,row-3,row-61,row-6,row-7,row-8,row-9,row-10|row2at:1");
    await expect(selectionText).toHaveText("3|anchor:row-61|rows:row-1,row-3,row-61|last:row-61");
    await expectSettled(page, grid);

    await grid.evaluate((element) => {
      element.scrollTop = 115 * 36;
    });
    await expect(page.locator('[data-key="row-120"]')).toBeVisible();
    await expect(page.locator("output[data-query-text]")).toContainText("all|pages:3|rows:180|total:180|more:false");
    await expect(page.locator("output[data-row-order-text]")).toHaveText("row-0,row-2,row-4,row-5,row-1,row-3,row-61,row-6,row-7,row-8,row-9,row-10|row2at:1");
    await expect(selectionText).toHaveText("3|anchor:row-61|rows:row-1,row-3,row-61|last:row-61");
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(25);
  });

  test("commits a loaded-frontier row reorder through the order authority", async ({ page }) => {
    const grid = page.locator("[data-cell-grid]");
    const boundary = page.locator("output[data-query-boundary-text]");
    await page.locator("[data-query-pagination-toggle]").click();
    const row1 = page.locator('[data-key="row-1"]');
    const handle = row1.locator("[data-row-drag-handle]");
    await handle.focus();
    await page.keyboard.press("Space");
    await expect(row1).toHaveAttribute("data-dragging", "");

    for (let count = 0; count < 58; count += 1) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");

    await expect(page.locator("output[data-query-text]")).toContainText("all|pages:1|rows:60|total:180|more:true");
    await expect(boundary).toHaveText("row-58:57,row-59:58,row-1:59,row-60:-1,row-61:-1");
    await expect(page.locator("output[data-query-order-overlay-text]")).toHaveText("true");
    await expect.poll(() => focusedKey(page)).toBe("row-1");
    await expectSettled(page, grid);
    await page.locator("[data-query-pagination-toggle]").evaluate((element: HTMLElement) => element.click());

    await grid.evaluate((element) => {
      element.scrollTop = 55 * 36;
    });
    await expect(page.locator('[data-key="row-60"]')).toBeVisible();
    await expect(page.locator("output[data-query-text]")).toContainText("all|pages:2|rows:120|total:180|more:true");
    await expect(boundary).toHaveText("row-58:57,row-59:58,row-1:59,row-60:60,row-61:61");
    await expect.poll(() => focusedKey(page)).toBe("row-1");
    await expect(page.locator("output[data-query-order-overlay-text]")).toHaveText("true");
    await page.locator("[data-query-refresh]").click();
    await expect(page.locator("output[data-query-order-overlay-text]")).toHaveText("false");
    await expect(boundary).toHaveText("row-58:57,row-59:58,row-1:59,row-60:60,row-61:61");
  });

  test("reconciles refreshed server rows with pending local writes", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await cell(1, 1).dblclick();
    await page.keyboard.type("local pending");
    await page.keyboard.press("Enter");
    await expect(cell(1, 1)).toHaveText("local pending");

    await page.locator("[data-query-server-edit]").click();
    await page.locator("[data-query-refresh]").click();
    await expect.poll(() => cell(2, 1).evaluate((element) => element.textContent)).toBe("server remote");
    await expect(cell(1, 1)).toHaveText("local pending");

    await expect(page.locator("output[data-query-write-settled-text]")).toHaveText("1");
    await page.locator("[data-query-server-edit-row1]").click();
    await page.locator("[data-query-refresh]").click();
    await expect.poll(() => cell(1, 1).evaluate((element) => element.textContent)).toBe("server wins");
    await expect(cell(2, 1)).toHaveText("server remote");
  });

  test("resets row and cell selection exactly once when the query scope changes", async ({ page }) => {
    const cell = (row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
    await clickRowCheckbox(page, 1);
    await cell(1, 1).click();
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("1:1");
    await expect(page.locator("output[data-row-selection-text]")).toHaveText("1|anchor:row-1|rows:row-1|last:row-1");

    await page.locator("[data-query-scope-toggle]").click();
    await expect(page.locator("output[data-query-text]")).toContainText("even|pages:1|rows:60|total:90|more:true");
    await expect(page.locator("output[data-row-selection-text]")).toHaveText("0|anchor:-|rows:|last:-");
    await expect(page.locator("output[data-active-cell-text]")).toHaveText("none");
    await expect(page.locator('[data-key="row-1"]')).toHaveCount(0);
    await expect(page.locator('[data-key="row-0"]')).toBeVisible();

    await expect(page.locator("output[data-query-text]")).toContainText("even|pages:1|rows:60|total:90|more:true");
    await expect(page.locator("output[data-row-selection-text]")).toHaveText("0|anchor:-|rows:|last:-");
    await expect(page.locator("output[data-query-reset-text]")).toHaveText("1");

    await page.locator("[data-cell-grid]").evaluate((element) => {
      element.scrollTop = 55 * 36;
    });
    await expect(page.locator("output[data-query-text]")).toContainText("even|pages:2|rows:90|total:90|more:false");
    await expect(page.locator("output[data-row-selection-text]")).toHaveText("0|anchor:-|rows:|last:-");
    await expect(page.locator("output[data-query-reset-text]")).toHaveText("1");
  });
});

test.describe("cell grid area fill", () => {
  const cell = (page: Page, row: number, column: number) => page.locator(`[data-row="${row}"][data-col="${column}"]`);
  const valueOf = (page: Page, row: number, column: number) => cell(page, row, column).evaluate((element) => element.textContent);
  const output = (page: Page, name: string) => page.locator(`output[${name}]`);

  async function selectArea(page: Page, from: [number, number], to: [number, number]): Promise<void> {
    await cell(page, from[0], from[1]).click();
    await cell(page, to[0], to[1]).click({ modifiers: ["Shift"] });
  }

  test.beforeEach(async ({ page }) => {
    await openScenario(page, "cell-grid", "react", "&fill=area");
    await expect(page.locator('[data-row="0"][data-col="0"]')).toBeVisible();
  });

  test("fills a selected area down, repeating its pattern, from the bottom-right handle", async ({ page }) => {
    await selectArea(page, [1, 1], [2, 2]);
    const handle = cell(page, 2, 2).locator("[data-cell-fill-handle]");
    await expect(handle).toBeVisible();

    await press(page, handle, await centerOf(cell(page, 4, 2)));
    await expect(output(page, "data-fill-range-text")).toHaveText("1:1-4:2");
    await expect(output(page, "data-fill-facts-text")).toHaveText("down:plain");
    await expect(cell(page, 3, 1)).toHaveAttribute("data-in-fill-preview", "");
    await page.mouse.up();

    await expect(output(page, "data-fill-range-text")).toHaveText("none");
    await expect(output(page, "data-fill-commit-text")).toHaveText("down 3:1-4:2");
    await expect.poll(() => valueOf(page, 3, 1)).toBe("r1c1");
    await expect.poll(() => valueOf(page, 4, 1)).toBe("r2c1");
    await expect.poll(() => valueOf(page, 3, 2)).toBe("r1c2");
    await expect.poll(() => valueOf(page, 4, 2)).toBe("r2c2");
  });

  test("fills up, right and left from the same rectangle", async ({ page }) => {
    await selectArea(page, [2, 1], [3, 2]);
    const handle = cell(page, 3, 2).locator("[data-cell-fill-handle]");

    await drag(page, handle, await centerOf(cell(page, 0, 2)));
    await expect(output(page, "data-fill-commit-text")).toHaveText("up 0:1-1:2");
    await expect.poll(() => valueOf(page, 1, 1)).toBe("r3c1");
    await expect.poll(() => valueOf(page, 0, 1)).toBe("r2c1");

    await drag(page, handle, await centerOf(cell(page, 3, 3)));
    await expect(output(page, "data-fill-commit-text")).toHaveText("right 2:3-3:3");
    await expect.poll(() => valueOf(page, 2, 3)).toBe("r2c1");
    await expect.poll(() => valueOf(page, 3, 3)).toBe("r3c1");

    await drag(page, handle, await centerOf(cell(page, 3, 0)));
    await expect(output(page, "data-fill-commit-text")).toHaveText("left 2:0-3:0");
    await expect.poll(() => valueOf(page, 2, 0)).toBe("r2c2");
    await expect.poll(() => valueOf(page, 3, 0)).toBe("r3c2");
  });

  test("changes the preview in place when Alt is pressed and released, and Alt at release picks the top-left value", async ({ page }) => {
    await selectArea(page, [1, 1], [2, 2]);
    const handle = cell(page, 2, 2).locator("[data-cell-fill-handle]");

    await press(page, handle, await centerOf(cell(page, 4, 2)));
    await expect(output(page, "data-fill-facts-text")).toHaveText("down:plain");
    await page.keyboard.down("Alt");
    await expect(output(page, "data-fill-facts-text")).toHaveText("down:alt");
    await expect(output(page, "data-fill-range-text")).toHaveText("1:1-4:2");
    await page.keyboard.up("Alt");
    await expect(output(page, "data-fill-facts-text")).toHaveText("down:plain");
    await page.keyboard.down("Alt");
    await page.mouse.up();
    await page.keyboard.up("Alt");

    await expect(output(page, "data-fill-commit-text")).toHaveText("down 3:1-4:2 alt");
    await expect.poll(() => valueOf(page, 3, 1)).toBe("r1c1");
    await expect.poll(() => valueOf(page, 4, 1)).toBe("r1c1");
    await expect.poll(() => valueOf(page, 4, 2)).toBe("r1c1");
  });

  test("shrinking back towards the source reduces the fill and clears nothing", async ({ page }) => {
    await selectArea(page, [1, 1], [2, 2]);
    const handle = cell(page, 2, 2).locator("[data-cell-fill-handle]");

    await press(page, handle, await centerOf(cell(page, 5, 2)));
    await expect(output(page, "data-fill-range-text")).toHaveText("1:1-5:2");
    await page.mouse.move((await centerOf(cell(page, 3, 2))).x, (await centerOf(cell(page, 3, 2))).y, { steps: 4 });
    await expect(output(page, "data-fill-range-text")).toHaveText("1:1-3:2");
    await page.mouse.up();

    await expect(output(page, "data-fill-commit-text")).toHaveText("down 3:1-3:2");
    await expect.poll(() => valueOf(page, 3, 1)).toBe("r1c1");
    await expect.poll(() => valueOf(page, 4, 1)).toBe("r4c1");
    await expect.poll(() => valueOf(page, 5, 1)).toBe("r5c1");
  });

  test("Escape and a press without movement commit nothing", async ({ page }) => {
    await selectArea(page, [1, 1], [2, 2]);
    const handle = cell(page, 2, 2).locator("[data-cell-fill-handle]");

    await press(page, handle, await centerOf(cell(page, 4, 2)));
    await page.keyboard.press("Escape");
    await expect(output(page, "data-fill-range-text")).toHaveText("none");
    await page.mouse.up();
    await expect(output(page, "data-fill-commit-text")).toHaveText("none");
    await expect.poll(() => valueOf(page, 3, 1)).toBe("r3c1");

    await handle.click();
    await expect(output(page, "data-fill-commit-text")).toHaveText("none");
    await expect.poll(() => valueOf(page, 3, 1)).toBe("r3c1");
  });

  test("a double click on the handle extends once with the source rectangle and fills nothing", async ({ page }) => {
    await selectArea(page, [1, 1], [2, 2]);
    const handle = cell(page, 2, 2).locator("[data-cell-fill-handle]");

    await handle.dblclick();
    await expect(output(page, "data-fill-extend-text")).toHaveText("1:1-2:2");
    await expect(output(page, "data-fill-commit-text")).toHaveText("none");
    await expect(output(page, "data-fill-range-text")).toHaveText("none");
    await expect.poll(() => valueOf(page, 3, 1)).toBe("r3c1");
  });

  test("fills an area across virtual rows while the source rows leave the DOM", async ({ page }) => {
    await selectArea(page, [1, 1], [2, 2]);
    const handle = cell(page, 2, 2).locator("[data-cell-fill-handle]");
    const grid = page.locator("[data-cell-grid]");
    await grid.scrollIntoViewIfNeeded();
    const gridBox = await grid.boundingBox();
    if (gridBox === null) throw new Error("the cell grid has no box");

    await press(page, handle, { x: (await centerOf(handle)).x, y: gridBox.y + gridBox.height - 6 });
    await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(200);
    await expect(cell(page, 2, 2)).toHaveCount(0);
    await expect.poll(async () => {
      const text = (await output(page, "data-fill-range-text").textContent()) ?? "";
      const match = /^1:1-(\d+):2$/.exec(text);
      return match === null ? 0 : Number(match[1]);
    }).toBeGreaterThan(10);
    await page.mouse.up();

    const commit = (await output(page, "data-fill-commit-text").textContent()) ?? "";
    const bottom = Number(/^down 3:1-(\d+):2$/.exec(commit)?.[1]);
    expect(bottom).toBeGreaterThan(10);
    expect(await page.locator(".e2e-cell-grid-row").count()).toBeLessThan(20);

    await grid.evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(cell(page, 3, 1)).toBeVisible();
    await expect.poll(() => valueOf(page, 3, 1)).toBe("r1c1");
    await expect.poll(() => valueOf(page, 4, 1)).toBe("r2c1");
    await expect.poll(() => valueOf(page, 3, 2)).toBe("r1c2");
  });
});
