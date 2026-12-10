import type { Page } from "playwright/test";
import { expect, openScenario, test } from "./support";

/** The Web trigger-session pilot through real trusted keyboard input. */

const field = (page: Page) => page.getByRole("textbox", { name: "Message" });
const listbox = (page: Page) => page.getByRole("listbox", { name: "Message" });
const options = (page: Page) => listbox(page).getByRole("option");
const openStatus = (page: Page) => page.getByRole("status", { name: "Open" });
const lastAction = (page: Page) => page.getByRole("status", { name: "Last action" });

test.describe("trigger session (web)", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "trigger-session", "web");
  });

  test("types, filters accents, moves the virtual highlight and inserts with the trigger", async ({ page }) => {
    await field(page).focus();
    await page.keyboard.type("hi @jose");
    await expect(options(page)).toHaveText(["José García"], { useInnerText: true });
    await expect(openStatus(page)).toHaveText("true:input-change");

    await page.keyboard.press("ArrowDown");
    await expect(field(page)).toHaveAttribute("aria-activedescendant", /option/);
    await expect(listbox(page).locator("[data-highlighted]")).toHaveText("José García");
    await expect(listbox(page).locator("[data-highlighted]")).toHaveCSS("background-color", "rgb(224, 237, 255)");
    await page.keyboard.press("Enter");
    await expect(field(page)).toHaveValue("hi @José García ");
    await expect(field(page)).toBeFocused();
    await expect(listbox(page)).toBeHidden();
    await expect(lastAction(page)).toHaveText("select:jose:");
  });

  test("keeps a dismissed match closed and Ctrl+Space reopens it", async ({ page }) => {
    await field(page).focus();
    await page.keyboard.type("@al");
    await expect(listbox(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(listbox(page)).toBeHidden();
    await page.keyboard.type("x");
    await expect(listbox(page)).toBeHidden();
    await page.keyboard.press("Backspace");
    await expect(listbox(page)).toBeHidden();
    await page.keyboard.press("Control+Space");
    await expect(listbox(page)).toBeVisible();
    await expect(options(page)).toHaveText(["Alice Smith"], { useInnerText: true });
  });

  test("collects command arguments and reports them with the selection", async ({ page }) => {
    await field(page).focus();
    await page.keyboard.type("/mo");
    await expect(listbox(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(field(page)).toHaveValue("/model ");
    await expect(options(page)).toHaveText(["opus", "sonnet", "haiku"], { useInnerText: true });
    await expect(page.locator(".e2e-trigger-hint")).toHaveText("<model> <effort>");

    await page.keyboard.press("Tab");
    await expect(field(page)).toHaveValue("/model opus ");
    await expect(options(page)).toHaveText(["low", "medium", "high"], { useInnerText: true });
    await page.keyboard.type("hi");
    await page.keyboard.press("Enter");
    await expect(field(page)).toHaveValue("/model opus high ");
    await expect(lastAction(page)).toHaveText("select:model:model=opus,effort=high");
    await expect(listbox(page)).toBeHidden();
  });


  test("keeps textarea ARIA valid and anchors the popup at the caret", async ({ page }) => {
    await expect(field(page)).toHaveAttribute("aria-autocomplete", "list");
    await expect(field(page)).toHaveAttribute("aria-haspopup", "listbox");
    await expect(field(page)).not.toHaveAttribute("aria-expanded", /.*/);
    await field(page).focus();
    await page.keyboard.type("hello @a");
    const fieldBox = await field(page).boundingBox();
    const listBox = await listbox(page).boundingBox();
    expect(fieldBox).not.toBeNull();
    expect(listBox).not.toBeNull();
    const listId = await listbox(page).getAttribute("id");
    await expect(field(page)).toHaveAttribute("aria-controls", listId!);
    expect(listBox!.x).toBeGreaterThanOrEqual(fieldBox!.x);
    expect(listBox!.x).toBeLessThan(fieldBox!.x + fieldBox!.width);
    expect(listBox!.y).toBeGreaterThan(fieldBox!.y + 10);
    expect(listBox!.y).toBeLessThan(fieldBox!.y + fieldBox!.height + 24);
  });

  test("an input is a combobox whose expanded state follows the popup", async ({ page }) => {
    await openScenario(page, "trigger-session", "web", "&input");
    const input = page.getByRole("combobox", { name: "Message" });
    await expect(input).toHaveAttribute("aria-expanded", "false");
    await input.focus();
    await page.keyboard.type("@a");
    await expect(input).toHaveAttribute("aria-expanded", "true");
    const listId = await listbox(page).getAttribute("id");
    await expect(input).toHaveAttribute("aria-controls", listId!);
  });

  test("input-method composition does not query until the text commits", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Only Chromium can drive an input method.");
    await field(page).focus();
    await page.keyboard.type("hi @");
    await expect(options(page)).toHaveCount(6);
    const session = await page.context().newCDPSession(page);
    await session.send("Input.imeSetComposition", { text: "やまだ", selectionStart: 3, selectionEnd: 3 });
    await expect(options(page)).toHaveCount(6);
    await session.send("Input.insertText", { text: "山田" });
    await expect(options(page)).toHaveText(["山田太郎"], { useInnerText: true });
  });


  test("pressing outside closes the list", async ({ page }) => {
    await field(page).focus();
    await page.keyboard.type("@al");
    await expect(listbox(page)).toBeVisible();
    await page.getByRole("button", { name: "After" }).click();
    await expect(listbox(page)).toBeHidden();
    await expect(openStatus(page)).toHaveText("false:outside-press");
  });

  test("undo after choosing restores the query as one edit", async ({ page }) => {
    await field(page).focus();
    await page.keyboard.type("hi @al");
    await expect(listbox(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(field(page)).toHaveValue("hi @Alice Smith ");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(field(page)).toHaveValue("hi @al");
  });

  test("two menus own disjoint ids and controls", async ({ page }) => {
    await openScenario(page, "trigger-session", "web", "&twice");
    const second = page.getByRole("textbox", { name: "Second" });
    await second.focus();
    await page.keyboard.type("@a");
    await page.keyboard.press("ArrowDown");
    const list = page.getByRole("listbox", { name: "Second" });
    await expect(list).toBeVisible();
    const ids = await page.evaluate(() => [...document.querySelectorAll("[id]")].map((element) => element.id));
    expect(new Set(ids).size).toBe(ids.length);
    await expect(second).toHaveAttribute("aria-controls", (await list.getAttribute("id"))!);
    await expect(field(page)).not.toHaveAttribute("aria-controls", /.*/);
  });

  test("loads asynchronous trigger items and inserts one", async ({ page }) => {
    await field(page).focus();
    await page.keyboard.type("#en");
    await expect(options(page)).toHaveText(["engineering"], { useInnerText: true });
    await page.keyboard.press("Enter");
    await expect(field(page)).toHaveValue("#engineering ");
    await expect(lastAction(page)).toHaveText("select:engineering:");
  });
});
