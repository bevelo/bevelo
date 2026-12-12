import type { Page } from "playwright/test";
import { expect, openScenario, test } from "./support";

/** The rich-editor trigger-session pilot through real trusted keyboard input. */

const editor = (page: Page) => page.getByRole("textbox", { name: "Message" });
const listbox = (page: Page) => page.getByRole("listbox", { name: "Message" });
const popup = (page: Page) => page.locator(".e2e-rich-trigger-popup");
const options = (page: Page) => listbox(page).getByRole("option");
const openStatus = (page: Page) => page.getByRole("status", { name: "Open" });
const editorText = (page: Page) => page.getByRole("status", { name: "Editor text" });
const replacements = (page: Page) => page.getByRole("status", { name: "Replacements" });
const commits = (page: Page) => page.getByRole("status", { name: "Commits" });

test.describe("trigger session (rich inline editor)", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "trigger-session-rich", "react", "&slow");
  });

  test("keeps editor focus, anchors at the caret, clears the slash query and inserts a host block once", async ({ page }) => {
    await editor(page).focus();
    await page.keyboard.type("/");
    await expect(options(page)).toHaveText(["Heading 1", "To-do"], { useInnerText: true });
    await expect(openStatus(page)).toHaveText("true:input-change");

    const editorBox = await editor(page).boundingBox();
    const popupBox = await popup(page).boundingBox();
    expect(editorBox).not.toBeNull();
    expect(popupBox).not.toBeNull();
    expect(popupBox!.x).toBeGreaterThanOrEqual(editorBox!.x);
    expect(popupBox!.x).toBeLessThan(editorBox!.x + editorBox!.width);
    expect(popupBox!.y).toBeGreaterThan(editorBox!.y + 10);
    expect(popupBox!.y).toBeLessThan(editorBox!.y + editorBox!.height + 28);

    await page.keyboard.press("ArrowDown");
    await expect(listbox(page).locator("[data-highlighted]")).toHaveText("To-do");
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(listbox(page).locator("[data-highlighted]")).toHaveText("Heading 1");
    await page.keyboard.type("he");
    await expect(options(page)).toHaveText(["Heading 1"], { useInnerText: true });

    await page.keyboard.press("Enter");
    await expect(editorText(page)).toHaveText("");
    await expect(replacements(page)).toHaveText("1");
    await expect(commits(page)).toHaveText("1");
    await expect(page.locator('[data-block="heading"]')).toHaveText("Heading block");
    await expect(editor(page)).toBeFocused();
    await expect(listbox(page)).toBeHidden();
  });

  test("writes a mention as one undoable editor replacement", async ({ page }) => {
    await editor(page).focus();
    await page.keyboard.type("hi @al");
    await expect(options(page)).toHaveText(["Alice Smith"], { useInnerText: true });
    await page.keyboard.press("Enter");
    await expect(editorText(page)).toHaveText("hi @Alice Smith ");
    await expect(replacements(page)).toHaveText("1");
    await expect(editor(page)).toBeFocused();

    await page.keyboard.press("ControlOrMeta+z");
    await expect(editorText(page)).toHaveText("hi @al");
    await expect(editor(page)).toBeFocused();
  });

  test("opens slash commands only at the start of the inline surface", async ({ page }) => {
    await editor(page).focus();
    await page.keyboard.type("note/he");
    await expect(listbox(page)).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("/he");
    await expect(options(page)).toHaveText(["Heading 1"], { useInnerText: true });
  });

  test("loads asynchronous trigger items inside the rich editor", async ({ page }) => {
    await editor(page).focus();
    await page.keyboard.type("#en");
    await expect(popup(page).getByText("Loading…")).toBeVisible();
    await expect(options(page)).toHaveText(["engineering"], { useInnerText: true });
    await page.keyboard.press("Enter");
    await expect(editorText(page)).toHaveText("#engineering ");
    await expect(replacements(page)).toHaveText("1");
  });

  test("input-method composition does not query until committed text is inserted", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Only Chromium can drive an input method.");
    await editor(page).focus();
    await page.keyboard.type("@");
    await expect(options(page)).toHaveCount(6);
    const session = await page.context().newCDPSession(page);
    await session.send("Input.imeSetComposition", { text: "やまだ", selectionStart: 3, selectionEnd: 3 });
    await expect(options(page)).toHaveCount(6);
    await session.send("Input.insertText", { text: "山田" });
    await expect(options(page)).toHaveText(["山田太郎"], { useInnerText: true });
  });

  test("Escape dismisses without removing text and Ctrl+Space reopens the same match", async ({ page }) => {
    await editor(page).focus();
    await page.keyboard.type("@al");
    await expect(listbox(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(listbox(page)).toBeHidden();
    await expect(editorText(page)).toHaveText("@al");
    await page.keyboard.type("x");
    await expect(listbox(page)).toBeHidden();
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Control+Space");
    await expect(listbox(page)).toBeVisible();
    await expect(options(page)).toHaveText(["Alice Smith"], { useInnerText: true });
    await expect(editor(page)).toBeFocused();
  });

  test("pointer selection keeps focus in the editor and outside press closes the popup", async ({ page }) => {
    await editor(page).focus();
    await page.keyboard.type("@al");
    await expect(listbox(page)).toBeVisible();
    await options(page).first().click();
    await expect(editorText(page)).toHaveText("@Alice Smith ");
    await expect(editor(page)).toBeFocused();

    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("@al");
    await expect(listbox(page)).toBeVisible();
    await page.getByRole("button", { name: "After" }).click();
    await expect(listbox(page)).toBeHidden();
    await expect(openStatus(page)).toHaveText("false:outside-press");
  });
});
