import type { Locator, Page } from "playwright/test";
import { centerOf, drag, expect, expectSettled, openFixture, openScenario, press, stateText, test } from "./support";

/**
 * The components built on the engines, in every adapter that ships them: the Sortable list,
 * the sortable board, the core tree reorder binding, the VirtualList, the dialog, popover
 * and menu presence (exit animation, focus return), and the select's close. React, Vue, Solid and Svelte mount the
 * generated example fixtures (`?fixture=`) or a scenario page; the web column mounts the
 * custom-element examples through a scenario page.
 */

const ADAPTERS = ["react", "vue", "solid", "svelte", "web"] as const;
type Adapter = (typeof ADAPTERS)[number];

/** The translate the sortable components declare for good, reading the drag variables. */
const DRAG_TRANSLATE = "translate: var(--bevelo-drag-x, 0px) var(--bevelo-drag-y, 0px)";

async function openComponent(page: Page, name: string, adapter: Adapter): Promise<void> {
  if (adapter === "web") await openScenario(page, name, "web");
  else await openFixture(page, name, adapter);
}

const idsOf = (list: Locator): Promise<string[]> =>
  list.locator('[role="listitem"]:not([data-drag-preview])').evaluateAll((rows) => rows.map((row) => row.getAttribute("data-id") ?? ""));

/**
 * The order the host committed. The web example only reports it (`order: a, b`) and leaves
 * its element's items as they were; the framework examples commit it and re-render.
 */
async function committedOrder(page: Page, list: Locator, adapter: Adapter): Promise<string[]> {
  if (adapter !== "web") return idsOf(list);
  const log = (await page.locator("[data-log]").textContent()) ?? "";
  return log.startsWith("order: ") ? log.slice("order: ".length).split(", ") : [];
}

for (const adapter of ADAPTERS) {
  test.describe(`Sortable component (${adapter})`, () => {
    test.beforeEach(async ({ page }) => {
      await openComponent(page, "sortable", adapter);
      await expect(page.locator("[data-sortable-list] [role='listitem']").first()).toBeVisible();
    });

    test("reorders by pointer: the first row dropped below the last", async ({ page }) => {
      const list = page.locator("[data-sortable-list]");
      const before = await idsOf(list);
      const rows = list.locator('[role="listitem"]');
      const box = await rows.last().boundingBox();
      if (box === null) throw new Error("the last row has no box");
      await drag(page, rows.first(), { x: box.x + box.width / 2, y: box.y + box.height - 2 });
      const expected = [...before.slice(1), before[0]!];
      await expect.poll(() => committedOrder(page, list, adapter)).toEqual(expected);
      await expect(page.locator("[data-log]")).toContainText(adapter === "web" ? expected.join(", ") : expected.join(" → "));
      // The announcer names a row by its id.
      await expect(list.locator('[data-part="announcer"]')).toHaveText(`${before[0]} dropped, moved position ${before.length} of ${before.length}.`);
      await expect(list).toHaveAttribute("data-state", "idle");
      await expectSettled(page, list, [DRAG_TRANSLATE]);
    });

    test("reorders by keyboard and keeps focus on the moved row; Escape cancels", async ({ page }) => {
      const list = page.locator("[data-sortable-list]");
      const before = await idsOf(list);
      const first = list.locator(`[data-id="${before[0]}"]:not([data-drag-preview])`);
      await first.focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Space");
      const moved = [before[1]!, before[0]!, ...before.slice(2)];
      await expect.poll(() => committedOrder(page, list, adapter)).toEqual(moved);
      await expect(first).toBeFocused();
      await expectSettled(page, list, [DRAG_TRANSLATE]);

      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Escape");
      await expect(list).toHaveAttribute("data-state", "idle");
      expect(await committedOrder(page, list, adapter)).toEqual(moved);
      await expect(first).toBeFocused();
      await expectSettled(page, list, [DRAG_TRANSLATE]);
    });
  });

  test.describe(`sortable board component (${adapter})`, () => {
    const columnIds = (page: Page, id: string): Promise<string[]> =>
      page.locator(`[data-container-id="${id}"] [data-id]:not([data-drag-preview])`).evaluateAll((rows) => rows.map((row) => row.getAttribute("data-id") ?? ""));

    test.beforeEach(async ({ page }) => {
      await openScenario(page, "sortable-board", adapter);
      await expect(page.locator('[data-container-id="todo"] [data-id]')).toHaveCount(3);
    });

    test("moves a card into another column by pointer", async ({ page }) => {
      const done = page.locator('[data-container-id="done"]');
      await drag(page, page.locator('[data-id="c-1"]'), await centerOf(done));
      await expect.poll(() => columnIds(page, "done")).toEqual(["c-1"]);
      expect(await columnIds(page, "todo")).toEqual(["c-2", "c-3"]);
      await expectSettled(page, page.locator(".board"), [DRAG_TRANSLATE]);
    });

    test("moves a card into the next column by keyboard", async ({ page }) => {
      await page.locator('[data-id="c-2"]').focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Space");
      await expect.poll(() => columnIds(page, "doing")).toContain("c-2");
      expect(await columnIds(page, "todo")).toEqual(["c-1", "c-3"]);
      await expect(page.locator('[data-id="c-2"]:not([data-drag-preview])')).toBeFocused();
      await expectSettled(page, page.locator(".board"), [DRAG_TRANSLATE]);
    });
  });

  test.describe(`VirtualList component (${adapter})`, () => {
    test("renders a window and reaches the last row", async ({ page }) => {
      await openComponent(page, "virtual-list", adapter);
      const list = page.locator('[role="list"]').first();
      await expect(list.locator('[role="listitem"]').first()).toBeVisible();
      const size = Number(await list.locator('[role="listitem"]').first().getAttribute("aria-setsize"));
      expect(size).toBeGreaterThanOrEqual(1000);
      expect(await list.locator('[role="listitem"]').count()).toBeLessThan(40);
      const box = await list.boundingBox();
      if (box === null) throw new Error("the list has no box");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const last = list.locator(`[role="listitem"][aria-posinset="${size}"]`);
      await expect(async () => {
        await page.mouse.wheel(0, 200_000);
        await expect(last).toBeInViewport({ ratio: 1, timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      expect(await list.locator('[role="listitem"]').count()).toBeLessThan(40);
      await expect(async () => {
        await page.mouse.wheel(0, -200_000);
        await expect(list.locator('[role="listitem"][aria-posinset="1"]')).toBeInViewport({ timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
    });
  });

  for (const overlay of ["dialog", "popover"] as const) {
    test.describe(`${overlay} presence (${adapter})`, () => {
      const content = (page: Page): Locator => page.locator(`[data-slot="${overlay}-content"]`);
      const trigger = (page: Page): Locator => page.locator("[data-example-content] button").first();

      test("opens, closes on Escape through its exit, and returns focus to the trigger", async ({ page }) => {
        await openScenario(page, overlay, adapter);
        await trigger(page).click();
        await expect(content(page)).toHaveAttribute("data-state", "open");
        await expect(content(page)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(content(page)).toHaveAttribute("data-state", "closed");
        await expect(content(page)).toBeHidden();
        await expect(trigger(page)).toBeFocused();
      });

      test("plays the CSS exit before it hides the content", async ({ page }) => {
        await openScenario(page, overlay, adapter);
        await trigger(page).click();
        await expect(content(page)).toHaveAttribute("data-state", "open");
        await expect(content(page)).toHaveCSS("opacity", "1");
        await page.keyboard.press("Escape");
        // The exit is a 400ms opacity transition: while it runs the closed content is still
        // painted, marked data-ending-style, with the transition running.
        await expect(content(page)).toHaveAttribute("data-ending-style", "");
        expect(await content(page).evaluate((el) => el.getAnimations().length)).toBeGreaterThan(0);
        await expect(content(page)).toBeVisible();
        await expect(content(page)).toBeHidden();
      });

      test("under reduced motion closes without an exit window", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openScenario(page, overlay, adapter);
        await trigger(page).click();
        await expect(content(page)).toHaveAttribute("data-state", "open");
        const started = Date.now();
        await page.keyboard.press("Escape");
        await expect(content(page)).toBeHidden();
        expect(Date.now() - started).toBeLessThan(300);
        await expect(trigger(page)).toBeFocused();
      });
    });
  }

  test.describe(`menu presence (${adapter})`, () => {
    const content = (page: Page): Locator => page.locator('[data-slot="menu-content"]');
    const trigger = (page: Page): Locator => page.locator("[data-example-content] button").first();

    test("closes on Escape and returns focus to the trigger", async ({ page }) => {
      await openScenario(page, "menu", adapter);
      await trigger(page).click();
      await expect(content(page)).toHaveAttribute("data-state", "open");
      await expect(content(page).locator('[role^="menuitem"]').first()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(content(page)).toBeHidden();
      await expect(trigger(page)).toBeFocused();
    });

    test("choosing an item closes the menu and returns focus to the trigger", async ({ page }) => {
      await openScenario(page, "menu", adapter);
      await trigger(page).click();
      await expect(content(page).locator('[role^="menuitem"]').first()).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(content(page)).toBeHidden();
      await expect(trigger(page)).toBeFocused();
    });

    test("a click outside onto a focusable element keeps focus there", async ({ page }) => {
      await openScenario(page, "menu", adapter);
      await page.evaluate(() => {
        const field = document.createElement("input");
        field.setAttribute("data-outside-field", "");
        field.style.cssText = "position:fixed;right:8px;bottom:8px";
        document.body.append(field);
      });
      await trigger(page).click();
      await expect(content(page).locator('[role^="menuitem"]').first()).toBeFocused();
      await page.locator("[data-outside-field]").click();
      await expect(content(page)).toBeHidden();
      await expect(page.locator("[data-outside-field]")).toBeFocused();
    });

    test("plays the CSS exit before it hides the content", async ({ page }) => {
      await openScenario(page, "menu", adapter);
      await trigger(page).click();
      await expect(content(page)).toHaveAttribute("data-state", "open");
      await expect(content(page)).toHaveCSS("opacity", "1");
      await page.keyboard.press("Escape");
      await expect(content(page)).toHaveAttribute("data-ending-style", "");
      expect(await content(page).evaluate((el) => el.getAnimations().length)).toBeGreaterThan(0);
      await expect(content(page)).toBeVisible();
      await expect(content(page)).toBeHidden();
    });

    test("under reduced motion closes without an exit window", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openScenario(page, "menu", adapter);
      await trigger(page).click();
      await expect(content(page)).toHaveAttribute("data-state", "open");
      const started = Date.now();
      await page.keyboard.press("Escape");
      await expect(content(page)).toBeHidden();
      expect(Date.now() - started).toBeLessThan(300);
    });
  });

  test.describe(`select close (${adapter})`, () => {
    const trigger = (page: Page): Locator => page.locator('[data-slot="select-trigger"]');

    // The select has no exit phase: its panel leaves the document as it closes.
    test("closes on Escape and returns focus to the trigger", async ({ page }) => {
      await openScenario(page, "select", adapter);
      await trigger(page).click();
      await expect(page.locator('[data-slot="select-content"]')).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator('[data-slot="select-content"]')).toHaveCount(0);
      await expect(trigger(page)).toBeFocused();
    });
  });
}

test.describe("tree reorder binding (core, no framework)", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "tree-reorder", "web");
    await expect(stateText(page)).toHaveText("a@0,a1@1,b@0,c@0,d@0");
  });

  test("nests a row under its previous sibling by horizontal travel", async ({ page }) => {
    const row = page.locator('[role="treeitem"][data-id="c"]');
    const from = await centerOf(row);
    await press(page, row, { x: from.x + 34, y: from.y });
    await page.mouse.up();
    await expect(stateText(page)).toHaveText("a@0,a1@1,b@0,c@1,d@0");
    await expectSettled(page, page.locator('[role="tree"]'));
  });

  test("moves a row by keyboard and indents it with the cross-axis arrow", async ({ page }) => {
    await page.locator('[role="treeitem"][data-id="d"]').focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Space");
    await expect(stateText(page)).toHaveText("a@0,a1@1,b@0,d@0,c@0");
    await expect(page.locator('[role="treeitem"][data-id="d"]:not([data-drag-preview])')).toBeFocused();

    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await expect(stateText(page)).toHaveText("a@0,a1@1,b@0,d@1,c@0");
    await expectSettled(page, page.locator('[role="tree"]'));
  });
});
