import { centerOf, drag, expect, openScenario, press, stateText, test } from "./support";

test.describe("column resize", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "column-resize", "react");
    await expect(page.locator('[data-column="title"]')).toBeVisible();
  });

  test("previews a pointer drag without relayout input, then commits once", async ({ page }) => {
    const handle = page.locator('[data-handle="owner"]');
    const header = page.locator('[data-column="owner"]');
    const renderCount = async (): Promise<number> => Number(await header.getAttribute("data-render-count"));
    const rendersBefore = await renderCount();
    const start = await centerOf(handle);
    await press(page, handle, { x: start.x + 60, y: start.y });
    await expect(page.locator("[data-column-resize-preview]")).toHaveCount(1);
    await expect(handle).toHaveAttribute("aria-valuenow", "240");
    await expect(stateText(page)).toHaveText("title:240,owner:180,status:140|commit:none");
    expect(await renderCount()).toBe(rendersBefore);
    await page.mouse.up();
    await expect(stateText(page)).toHaveText("title:240,owner:240,status:140|commit:owner:240");
    await expect(page.locator("[data-column-resize-preview]")).toHaveCount(0);
    await expect(page.locator("[data-column-resizing]")).toHaveCount(0);
    await expect.poll(renderCount).toBe(rendersBefore + 1);
  });

  test("Escape cancels a pointer drag and restores the transient width", async ({ page }) => {
    const handle = page.locator('[data-handle="owner"]');
    const start = await centerOf(handle);
    await press(page, handle, { x: start.x + 70, y: start.y });
    await expect(handle).toHaveAttribute("aria-valuenow", "250");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(handle).toHaveAttribute("aria-valuenow", "180");
    await expect(stateText(page)).toHaveText("title:240,owner:180,status:140|commit:none");
    await expect(page.locator("[data-column-resize-preview]")).toHaveCount(0);
  });

  test("clamps a drag at the column minimum", async ({ page }) => {
    const handle = page.locator('[data-handle="owner"]');
    const start = await centerOf(handle);
    await drag(page, handle, { x: start.x - 180, y: start.y });
    await expect(stateText(page)).toHaveText("title:240,owner:80,status:140|commit:owner:80");
    await expect(handle).toHaveAttribute("aria-valuenow", "80");
  });

  test("keyboard input applies immediately and commits on keyup", async ({ page }) => {
    const handle = page.locator('[data-handle="status"]');
    await handle.focus();
    await page.keyboard.down("ArrowRight");
    await expect(stateText(page)).toHaveText("title:240,owner:180,status:150|commit:none");
    await expect(handle).toHaveAttribute("aria-valuenow", "150");
    await page.keyboard.up("ArrowRight");
    await expect(stateText(page)).toHaveText("title:240,owner:180,status:150|commit:status:150");

    await page.keyboard.down("Shift");
    await page.keyboard.down("ArrowLeft");
    await expect(stateText(page)).toHaveText("title:240,owner:180,status:100|commit:status:150");
    await page.keyboard.up("ArrowLeft");
    await expect(stateText(page)).toHaveText("title:240,owner:180,status:100|commit:status:100");
    await page.keyboard.up("Shift");
  });

  test("keeps a frozen column preview aligned while horizontally scrolled", async ({ page }) => {
    await openScenario(page, "column-resize", "react", "&frozen=1");
    const root = page.locator("[data-column-resize-root]");
    await root.evaluate((element) => {
      element.scrollLeft = 160;
    });
    await expect(root).toHaveJSProperty("scrollLeft", 160);

    const handle = page.locator('[data-handle="title"]');
    const header = page.locator('[data-column="title"]');
    const ownerHeader = page.locator('[data-column="owner"]');
    const renderCount = async (): Promise<number> => Number(await header.getAttribute("data-render-count"));
    const rendersBefore = await renderCount();
    const start = await centerOf(handle);
    const hitIsHandle = await handle.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === element;
    });
    expect(hitIsHandle).toBe(true);
    await press(page, handle, { x: start.x + 40, y: start.y });

    const headerBox = await header.boundingBox();
    const previewBox = await page.locator("[data-column-resize-preview]").boundingBox();
    expect(headerBox).not.toBeNull();
    expect(previewBox).not.toBeNull();
    expect(Math.abs(previewBox!.x - (headerBox!.x + headerBox!.width + 40))).toBeLessThan(1.5);
    await expect(ownerHeader).toHaveCSS("left", "240px");
    expect(await renderCount()).toBe(rendersBefore);

    await page.mouse.up();
    await expect(stateText(page)).toHaveText("title:280,owner:180,status:140|commit:title:280");
    await expect(ownerHeader).toHaveCSS("left", "280px");
    await expect.poll(renderCount).toBe(rendersBefore + 1);
  });

  test("rtl reverses pointer and keyboard direction at the inline end", async ({ page }) => {
    await openScenario(page, "column-resize", "react", "&dir=rtl");
    const handle = page.locator('[data-handle="owner"]');
    await handle.focus();
    await page.keyboard.down("ArrowLeft");
    await expect(stateText(page)).toHaveText("title:240,owner:190,status:140|commit:none");
    await page.keyboard.up("ArrowLeft");

    const start = await centerOf(handle);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await expect(page.locator("[data-column-resize-preview]")).toHaveCount(1);
    const previewX = async (): Promise<number> =>
      page.locator("[data-column-resize-preview]").evaluate((line) => new DOMMatrixReadOnly(getComputedStyle(line).transform).e);
    const before = await previewX();
    await page.mouse.move(start.x - 40, start.y, { steps: 6 });
    expect(await previewX()).toBeLessThan(before);
    await page.mouse.up();
    await expect(stateText(page)).toHaveText("title:240,owner:230,status:140|commit:owner:230");
  });
});
