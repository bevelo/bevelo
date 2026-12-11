import { expect, openScenario, test } from "./support";

/** React-only pilot for a hybrid property menu: a host popover owns the shell and an inline menu owns strict rows. */

async function openPropertyMenu(page: Parameters<typeof openScenario>[0]) {
  await openScenario(page, "property-menu", "react");
  await page.locator("[data-property-trigger]").click();
  await expect(page.locator("[data-property-popup]")).toBeVisible();
}

test.describe("property menu pilot", () => {
  test("renders strict menu rows inline inside the host popover", async ({ page }) => {
    await openPropertyMenu(page);
    const popup = page.locator("[data-property-popup]");
    const menu = popup.locator('[role="menu"]').first();
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-value="ai-autofill"]')).toBeVisible();
    await expect(menu.locator('[data-value="visible"]')).toHaveAttribute("role", "menuitemcheckbox");
    expect(await menu.evaluate((element) => getComputedStyle(element).position)).not.toBe("fixed");
  });

  test("lets the rename input keep focus and text keys while menu rows keep keyboard control", async ({ page }) => {
    await openPropertyMenu(page);
    const input = page.locator("[data-rename-input]");
    await input.click();
    await expect(input).toBeFocused();
    await page.keyboard.type(" renamed");
    await expect(input).toHaveValue("Status renamed");

    await page.keyboard.press("ArrowDown");
    await expect(page.locator('[data-value="ai-autofill"]')).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.locator('[data-value="visible"]')).toBeFocused();
    await page.keyboard.press("i");
    await expect(page.locator('[data-value="insert"]')).toBeFocused();
  });

  test("closes a submenu when interacting elsewhere in the same host without closing the host", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator('[data-value="insert"]').click();
    const submenu = page.locator('[role="menu"][data-depth="1"]');
    await expect(submenu).toBeVisible();
    expect(await submenu.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");

    await page.locator("[data-rename-input]").click();
    await expect(page.locator('[data-value="insert"]')).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("[data-property-popup]")).toBeVisible();
    await expect(page.locator("[data-rename-input]")).toBeFocused();
  });

  test("replaces the menu with a searchable picker and returns through selection", async ({ page }) => {
    await openPropertyMenu(page);
    await page.keyboard.press("c");
    await expect(page.locator('[data-value="change-type"]')).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-type-screen]")).toBeVisible();
    await expect(page.locator("[data-type-search]")).toBeFocused();

    await page.keyboard.type("dat");
    await expect(page.locator('[role="option"]')).toHaveCount(1);
    await expect(page.locator('[role="option"]')).toContainText("Date");
    await page.keyboard.press("Enter");

    await expect(page.locator("[data-property-root]")).toBeVisible();
    await expect(page.locator("[data-state-text]")).toContainText("type:Date");
    await expect(page.locator("[data-property-popup]")).toBeVisible();
    await expect(page.locator('[data-value="change-type"]')).toBeFocused();

    await page.locator("[data-item-names-trigger]").click();
    await expect(page.locator("[data-item-names-popup]")).toBeVisible();
    await page.locator("[data-close-item-names]").click();
    await expect(page.locator("[data-item-names-popup]")).toBeHidden();
    await expect(page.locator("[data-property-root]")).toBeVisible();
    await expect(page.locator("[data-type-screen]")).toBeHidden();
  });

  test("replaces the menu with an editor screen and returns with Back", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator('[data-value="edit-property"]').click();
    await expect(page.locator("[data-editor-screen]")).toBeVisible();
    await page.getByLabel("Property description").fill("Only visible in the editor");
    await page.locator("[data-screen-back]").click();
    await expect(page.locator("[data-property-root]")).toBeVisible();
    await expect(page.locator("[data-property-popup]")).toBeVisible();
    await expect(page.locator('[data-value="edit-property"]')).toBeFocused();
  });

  test("opens a searchable picker beside its menu row without closing the parent menu", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator('[data-value="choose-source"]').click();
    await expect(page.locator("[data-source-popup]")).toBeVisible();
    await expect(page.locator("[data-property-root]")).toBeVisible();
    await expect(page.locator("[data-source-search]")).toBeFocused();
    await expect(page.locator("[data-source-search]")).toHaveAttribute("role", "combobox");
    await expect(page.locator("[data-source-popup]").locator('[role="listbox"]')).toBeVisible();

    const rowBox = await page.locator('[data-value="choose-source"]').boundingBox();
    const popupBox = await page.locator("[data-source-popup]").boundingBox();
    expect(rowBox).not.toBeNull();
    expect(popupBox).not.toBeNull();
    expect(popupBox!.x).toBeGreaterThan(rowBox!.x + rowBox!.width - 8);
  });

  test("filters a searchable picker, selects with Enter, and returns focus to its row", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator('[data-value="choose-source"]').click();
    await page.keyboard.type("proj");
    await expect(page.locator("[data-source-popup]").locator('[role="option"]')).toHaveCount(1);
    await expect(page.locator("[data-source-popup]").locator('[role="option"]')).toContainText("Projects");

    await page.keyboard.press("Enter");
    await expect(page.locator("[data-source-popup]")).toBeHidden();
    await expect(page.locator("[data-property-popup]")).toBeVisible();
    await expect(page.locator("[data-state-text]")).toContainText("source:Projects");
    await expect(page.locator('[data-value="choose-source"]')).toBeFocused();
  });

  test("closes a searchable picker before the parent menu", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator('[data-value="choose-source"]').click();
    await expect(page.locator("[data-source-popup]")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.locator("[data-source-popup]")).toBeHidden();
    await expect(page.locator("[data-property-popup]")).toBeVisible();
    await expect(page.locator('[data-value="choose-source"]')).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(page.locator("[data-property-popup]")).toBeHidden();
  });

  test("closes a searchable picker when another menu row is used", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator('[data-value="choose-source"]').click();
    await expect(page.locator("[data-source-popup]")).toBeVisible();

    await page.locator('[data-value="visible"]').click();
    await expect(page.locator("[data-source-popup]")).toBeHidden();
    await expect(page.locator("[data-property-popup]")).toBeVisible();
    await expect(page.locator('[data-value="visible"]')).toHaveAttribute("aria-checked", "true");
  });

  test("layers an independent editor flyout over the host and closes it first", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator("[data-item-names-trigger]").click();
    await expect(page.locator("[data-item-names-popup]")).toBeVisible();

    const singular = page.getByLabel("Singular name");
    await singular.fill("Person edited");
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-item-names-popup]")).toBeHidden();
    await expect(page.locator("[data-property-popup]")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.locator("[data-property-popup]")).toBeHidden();
  });


  test("keeps a non-closing checkbox action inside the host", async ({ page }) => {
    await openPropertyMenu(page);
    const visible = page.locator('[data-value="visible"]');
    await visible.click();
    await expect(visible).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("[data-property-popup]")).toBeVisible();
    await expect(page.locator("[data-state-text]")).toContainText("open:true");
  });

  test("returns keyboard focus to the rows when the host reopens", async ({ page }) => {
    await openPropertyMenu(page);
    await expect(page.locator('[data-value="ai-autofill"]')).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-property-popup]")).toBeHidden();
    await expect(page.locator("[data-property-trigger]")).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(page.locator("[data-property-popup]")).toBeVisible();
    await expect(page.locator('[data-value="ai-autofill"]')).toBeFocused();
  });

  test("closes the host for a real menu action and restores focus to the trigger", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator('[data-value="duplicate"]').click();
    await expect(page.locator("[data-property-popup]")).toBeHidden();
    await expect(page.locator("[data-state-text]")).toContainText("action:duplicate");
    await expect(page.locator("[data-property-trigger]")).toBeFocused();
  });

  test("uses the host popover for outside dismissal", async ({ page }) => {
    await openPropertyMenu(page);
    await page.locator("[data-outside-action]").click();
    await expect(page.locator("[data-property-popup]")).toBeHidden();
    await expect(page.locator("[data-state-text]")).toContainText("open:false");
  });
});
