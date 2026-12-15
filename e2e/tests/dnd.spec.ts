import type { Locator, Page } from "playwright/test";
import type { Point } from "./support";
import { centerOf, drag, ENGINE_FRAMEWORKS, expect, expectAnnounced, expectSettled, focusedKey, keysOf, openScenario, press, stateText, test } from "./support";

declare global {
  interface Window {
    __beveloDndTableRenders?: number;
  }
}

/**
 * The drag-and-drop engine through each framework's hooks (useDnd / createDragDrop and
 * friends), driven with real pointer and keyboard input in Chrome. jsdom has no layout, so
 * hit-testing, autoscroll, handle capture order and the settle cleanup are only visible here.
 * Each scenario page renders the same DOM in every adapter (apps/playground/src/e2e).
 */

const LIST_ORDER = Array.from({ length: 20 }, (_, index) => "item-" + String(index + 1));

for (const framework of ENGINE_FRAMEWORKS) {
  test.describe(`dnd list (${framework})`, () => {
    test.beforeEach(async ({ page }) => {
      await openScenario(page, "dnd-list", framework);
      await expect(page.locator('[data-zone="list"] > [data-key]')).toHaveCount(20);
    });

    test("reorders by pointer from the handle", async ({ page }) => {
      const zone = page.locator('[data-zone="list"]');
      const target = await centerOf(zone.locator('[data-key="item-3"]'));
      await drag(page, zone.locator('[data-key="item-1"] [data-handle]'), { x: target.x, y: target.y + 12 });
      await expect(stateText(page)).toHaveText(["item-2", "item-3", "item-1", ...LIST_ORDER.slice(3)].join(","));
      expect(await keysOf(zone)).toEqual(["item-2", "item-3", "item-1", ...LIST_ORDER.slice(3)]);
      await expectAnnounced(page, "item-1 dropped, moved position 3 of 20.");
      await expectSettled(page, zone);
    });

    test("the item body does not start a drag; its handle does", async ({ page }) => {
      const zone = page.locator('[data-zone="list"]');
      const row = zone.locator('[data-key="item-2"]');
      const handle = row.locator("[data-handle]");
      const body = row.locator("span:not([data-handle])");
      const from = await centerOf(body);
      await press(page, body, { x: from.x, y: from.y + 70 });
      await expect(zone.locator("[data-dragging]")).toHaveCount(0);
      await expect(handle).toHaveAttribute("aria-pressed", "false");
      await page.mouse.up();
      await expect(stateText(page)).toHaveText(LIST_ORDER.join(","));

      const grip = await centerOf(handle);
      await press(page, handle, { x: grip.x, y: grip.y + 30 });
      await expect(row).toHaveAttribute("data-dragging", "");
      await expect(handle).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expectAnnounced(page, "Drag cancelled. item-2 returned to its starting position.");
      await expect(stateText(page)).toHaveText(LIST_ORDER.join(","));
      await expectSettled(page, zone);
    });

    test("reorders by keyboard: Space lifts, arrows move, Enter drops, focus stays on the item", async ({ page }) => {
      const zone = page.locator('[data-zone="list"]');
      await zone.locator('[data-key="item-1"] [data-handle]').focus();
      await page.keyboard.press("Space");
      await expectAnnounced(page, "Picked up item-1, position 1 of 20.");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expectAnnounced(page, "item-1, moved position 3 of 20.");
      await page.keyboard.press("Enter");
      await expectAnnounced(page, "item-1 dropped, moved position 3 of 20.");
      await expect(stateText(page)).toHaveText(["item-2", "item-3", "item-1", ...LIST_ORDER.slice(3)].join(","));
      expect(await keysOf(zone)).toEqual(["item-2", "item-3", "item-1", ...LIST_ORDER.slice(3)]);
      await expectSettled(page, zone);
      expect(await focusedKey(page)).toBe("item-1");
      await expect(zone.locator('[data-key="item-1"] [data-handle]')).toBeFocused();
    });

    test("Escape cancels a keyboard drag and returns the item to its origin", async ({ page }) => {
      const zone = page.locator('[data-zone="list"]');
      await zone.locator('[data-key="item-1"] [data-handle]').focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expectAnnounced(page, "item-1, moved position 4 of 20.");
      await page.keyboard.press("Escape");
      await expectAnnounced(page, "Drag cancelled. item-1 returned to its starting position.");
      await expect(stateText(page)).toHaveText(LIST_ORDER.join(","));
      expect(await keysOf(zone)).toEqual(LIST_ORDER);
      await expectSettled(page, zone);
      await expect(zone.locator('[data-key="item-1"] [data-handle]')).toBeFocused();
    });

    test("autoscrolls the list while the pointer rests near its edge", async ({ page }) => {
      const zone = page.locator('[data-zone="list"]');
      const box = await zone.boundingBox();
      if (box === null) throw new Error("the list has no box");
      await press(page, zone.locator('[data-key="item-2"] [data-handle]'), { x: box.x + box.width / 2, y: box.y + box.height - 6 });
      await expect.poll(() => zone.evaluate((el) => el.scrollTop)).toBeGreaterThan(200);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
      await page.mouse.up();
      await expect.poll(async () => ((await stateText(page).textContent()) ?? "").split(",").indexOf("item-2")).toBeGreaterThan(5);
      expect(await keysOf(zone)).toEqual(((await stateText(page).textContent()) ?? "").split(","));
      await expectSettled(page, zone);
    });
  });

  test.describe(`dnd board (${framework})`, () => {
    test.beforeEach(async ({ page }) => {
      await openScenario(page, "dnd-board", framework);
      await expect(page.locator("[data-zone] > [data-key]")).toHaveCount(7);
    });

    test("moves a card across columns by pointer", async ({ page }) => {
      const doing = page.locator('[data-zone="doing"]');
      const last = await centerOf(doing.locator('[data-key="d-2"]'));
      await drag(page, page.locator('[data-key="t-1"] [data-handle]'), { x: last.x, y: last.y + 50 });
      await expect(stateText(page)).toHaveText("todo:t-2,t-3,t-4|doing:d-1,d-2,t-1|done:x-1");
      expect(await keysOf(doing)).toEqual(["d-1", "d-2", "t-1"]);
      await expectAnnounced(page, "t-1 dropped, moved position 3 of 3.");
      await expectSettled(page, page.locator(".e2e"));
    });

    test("moves a card to the next column by keyboard", async ({ page }) => {
      await page.locator('[data-key="t-2"] [data-handle]').focus();
      await page.keyboard.press("Space");
      await expectAnnounced(page, "Picked up t-2, position 2 of 4.");
      await page.keyboard.press("ArrowRight");
      await expectAnnounced(page, /^t-2, moved position \d of 3\.$/);
      await page.keyboard.press("Space");
      await expect(stateText(page)).toContainText("todo:t-1,t-3,t-4|doing:");
      await expect(stateText(page)).toContainText("t-2");
      expect(await keysOf(page.locator('[data-zone="doing"]'))).toContain("t-2");
      await expectSettled(page, page.locator(".e2e"));
      await expect(page.locator('[data-key="t-2"] [data-handle]')).toBeFocused();
    });

    test("copies with Alt through the operations plugin", async ({ page }) => {
      const done = page.locator('[data-zone="done"]');
      const card = await centerOf(done.locator('[data-key="x-1"]'));
      await press(page, page.locator('[data-key="t-1"] [data-handle]'), { x: card.x, y: card.y + 50 }, ["Alt"]);
      await expect(done).toHaveAttribute("data-operation", "copy");
      await page.mouse.up();
      await page.keyboard.up("Alt");
      await expect(stateText(page)).toHaveText("todo:t-1,t-2,t-3,t-4|doing:d-1,d-2|done:x-1,t-1-copy");
      await expectAnnounced(page, "t-1 dropped, copied position 2 of 2.");
      await expectSettled(page, page.locator(".e2e"));
    });

    test("drags a multi-selection together", async ({ page }) => {
      await page.locator('[data-key="t-1"] span:not([data-handle])').click();
      await page.locator('[data-key="t-3"] span:not([data-handle])').click();
      await expect(page.locator("[data-selected]")).toHaveCount(2);
      const doing = page.locator('[data-zone="doing"]');
      const last = await centerOf(doing.locator('[data-key="d-2"]'));
      await press(page, page.locator('[data-key="t-1"] [data-handle]'), { x: last.x, y: last.y + 50 });
      await expect(page.locator('[data-key="t-3"]')).toHaveAttribute("data-dragging", "");
      await page.mouse.up();
      await expect(stateText(page)).toHaveText("todo:t-2,t-4|doing:d-1,d-2,t-1,t-3|done:x-1");
      // The carried selection counts as one entry among the column's siblings.
      await expectAnnounced(page, "t-1 and 1 more dropped, moved position 3 of 3.");
      await expectSettled(page, page.locator(".e2e"));
    });
  });

  test.describe(`dnd tree (${framework})`, () => {
    test.beforeEach(async ({ page }) => {
      await openScenario(page, "dnd-tree", framework);
      await expect(stateText(page)).toHaveText("a@0,a1@1,b@0,c@0,d@0");
    });

    test("nests a row one level deeper by horizontal travel", async ({ page }) => {
      const row = page.locator('[data-zone="tree"] [data-key="c"]');
      const from = await centerOf(row);
      await press(page, row, { x: from.x + 34, y: from.y });
      await expectAnnounced(page, /^c, moved into b, position 1 of 1, level 2\.$/);
      await page.mouse.up();
      await expect(stateText(page)).toHaveText("a@0,a1@1,b@0,c@1,d@0");
      await expect(page.locator('[data-key="c"]')).toHaveAttribute("data-depth", "1");
      await expectSettled(page, page.locator('[data-zone="tree"]'));
    });

    test("indents a row with the cross-axis arrow", async ({ page }) => {
      await page.locator('[data-zone="tree"] [data-key="d"]').focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowRight");
      await expectAnnounced(page, "d, moved into c, position 1 of 1, level 2.");
      await page.keyboard.press("Space");
      await expect(stateText(page)).toHaveText("a@0,a1@1,b@0,c@0,d@1");
      await expectSettled(page, page.locator('[data-zone="tree"]'));
      await expect(page.locator('[data-key="d"]')).toBeFocused();
    });
  });

  test.describe(`dnd virtual column (${framework})`, () => {
    test.beforeEach(async ({ page }) => {
      await openScenario(page, "dnd-virtual", framework);
      await expect(page.locator('[data-zone="column"] [data-key="v-0"]')).toBeVisible();
    });

    test("keeps the dragged row mounted when it scrolls out of the window", async ({ page }) => {
      const zone = page.locator('[data-zone="column"]');
      const box = await zone.boundingBox();
      if (box === null) throw new Error("the column has no box");
      await press(page, zone.locator('[data-key="v-1"]'), { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      await expect(zone.locator('[data-key="v-1"]')).toHaveAttribute("data-dragging", "");
      await page.mouse.wheel(0, 4000);
      await expect.poll(() => zone.evaluate((el) => el.scrollTop)).toBeGreaterThan(2000);
      await expect(zone.locator('[data-key="v-0"]')).toHaveCount(0);
      await expect(zone.locator('[data-key="v-1"]')).toHaveCount(1);
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expectAnnounced(page, "Drag cancelled. v-1 returned to its starting position.");
      await expect(zone.locator('[data-key="v-1"]')).toHaveCount(0);
      await expect(stateText(page)).toHaveText(Array.from({ length: 20 }, (_, index) => "v-" + String(index)).join(","));
      await expectSettled(page, zone);
    });

    test("a keyboard drag scrolls its target into view and drops past the window", async ({ page }) => {
      const zone = page.locator('[data-zone="column"]');
      await zone.locator('[data-key="v-0"]').focus();
      await page.keyboard.press("Space");
      for (let step = 0; step < 14; step += 1) await page.keyboard.press("ArrowDown");
      await expectAnnounced(page, "v-0, moved position 15 of 1000.");
      await expect.poll(() => zone.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
      await page.keyboard.press("Space");
      await expect(stateText(page)).toHaveText([...Array.from({ length: 14 }, (_, index) => "v-" + String(index + 1)), "v-0", ...Array.from({ length: 5 }, (_, index) => "v-" + String(index + 15))].join(","));
      await expectSettled(page, zone);
      await expect(zone.locator('[data-key="v-0"]')).toBeFocused();
    });
  });
}

test.describe("dnd table-axis overlap projection", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-axis", "react");
    await expect(page.locator('[data-zone="rows"] > [data-key]')).toHaveCount(5);
  });

  test("inserts after a row the dragged band overlaps, before the pointer reaches its midpoint", async ({ page }) => {
    const zone = page.locator('[data-zone="rows"]');
    const target = await centerOf(zone.locator('[data-key="row-4"]'));
    await drag(page, zone.locator('[data-key="row-1"] [data-handle]'), { x: target.x, y: target.y - 10 });
    await expect(stateText(page)).toHaveText("row-2,row-3,row-4,row-1,row-5");
    await expectSettled(page, zone);
  });
});

test.describe("dnd tree virtual composition", () => {
  const zoneOf = (page: Parameters<typeof openScenario>[0]) => page.locator('[data-zone="tree-virtual"]');

  async function scrollUntilVisible(page: Parameters<typeof openScenario>[0], key: string): Promise<void> {
    const zone = zoneOf(page);
    const snapshot = () =>
      zone.evaluate((el, targetKey) => {
        const viewportBox = el.getBoundingClientRect();
        const rows = [...el.querySelectorAll("[data-key]")];
        const target = rows.find((entry) => entry.getAttribute("data-key") === targetKey)?.getBoundingClientRect();
        return target !== undefined && target.top >= viewportBox.top && target.bottom <= viewportBox.bottom;
      }, key);
    const frames = () =>
      page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
      );
    await zone.evaluate((el) => {
      el.scrollTop = 0;
    });
    await frames();
    for (let step = 0; step < 30; step += 1) {
      if (await snapshot()) return;
      await zone.evaluate((el) => {
        el.scrollTop += 240;
      });
      await frames();
    }
    throw new Error(`${key} did not enter the virtual window`);
  }

  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-tree-virtual", "react");
  });

  test("windows a large variable-height expanded tree", async ({ page }) => {
    const zone = zoneOf(page);
    await expect(zone).toHaveAttribute("role", "tree");
    await expect(zone).toHaveAttribute("aria-multiselectable", "true");
    await expect(zone.locator('[data-key="root-0-child-0-grand-0-great-0"]')).toBeVisible();
    expect(await zone.locator("[data-key]").count()).toBeLessThan(30);
    await expect(page.locator('[data-metrics=""]')).toContainText("logical=131");
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveAttribute("aria-level", "2");
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveAttribute("aria-expanded", "true");
  });

  test("disclosure controls expand and collapse without selecting rows", async ({ page }) => {
    const zone = zoneOf(page);
    const root = zone.locator('[data-key="root-0"]');
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveCount(1);
    await root.locator("[data-tree-toggle]").click();
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveCount(0);
    await expect(page.locator('[data-metrics=""]')).toContainText("expanded=3");
    await expect(page.locator('[data-metrics=""]')).toContainText("selected=0");
    await root.locator("[data-tree-toggle]").click();
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveCount(1);
    await expect(page.locator('[data-metrics=""]')).toContainText("expanded=4");
    await expect(page.locator('[data-metrics=""]')).toContainText("selected=0");

    await root.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveCount(0);
    await page.keyboard.press("ArrowRight");
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveCount(1);
  });

  test("reveals keyboard focus across unmounted rows without losing DOM focus", async ({ page }) => {
    const zone = zoneOf(page);
    await zone.locator('[data-key="root-0"]').focus();
    await page.keyboard.press("End");
    const last = zone.locator('[data-key="root-119"]');
    await expect(last).toBeFocused();
    await expect(last).toBeVisible();
    expect(await zone.locator("[data-key]").count()).toBeLessThan(35);
    await page.keyboard.press("Home");
    await expect(zone.locator('[data-key="root-0"]')).toBeFocused();
    for (let step = 0; step < 10; step += 1) await page.keyboard.press("ArrowDown");
    await expect(zone.locator('[data-index="10"]')).toBeFocused();
    expect(await zone.evaluate((el) => el.ownerDocument.activeElement?.tagName)).not.toBe("BODY");
  });

  test("retains the focused row when the user scrolls it outside the window", async ({ page }) => {
    const zone = zoneOf(page);
    const first = zone.locator('[data-key="root-0"]');
    await first.focus();
    await expect(first).toBeFocused();
    await zone.evaluate((el) => {
      el.scrollTop = 5000;
    });
    await expect(first).toBeFocused();
    await expect(first).toHaveCount(1);
    expect(await zone.locator("[data-key]").count()).toBeLessThan(35);
  });

  test("shift selection follows logical order across the virtual window", async ({ page }) => {
    const zone = zoneOf(page);
    await zone.locator('[data-key="root-0"]').click();
    await expect(page.locator('[data-metrics=""]')).toContainText("selected=1");
    await scrollUntilVisible(page, "root-20");
    await zone.locator('[data-key="root-20"]').click({ modifiers: ["Shift"] });
    // Focus reveal and selection rendering are real asynchronous work; do not race them
    // with the manual scroll this test performs next.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    await expect(page.locator('[data-metrics=""]')).toContainText("selected=32");
    await expect(page.locator('[data-selection-text=""]')).toHaveText("root-0…root-20");

    await zone.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(zone.locator('[data-key="root-0"]')).toHaveAttribute("data-selected", "");
    expect(await zone.locator('[data-key="root-19"]').count()).toBe(0);
    await scrollUntilVisible(page, "root-19");
    await expect(zone.locator('[data-key="root-19"]')).toHaveAttribute("data-selected", "");
    await expect(page.locator('[data-metrics=""]')).toContainText("selected=32");

    await zone.evaluate((el) => {
      el.scrollTop = 0;
    });
    await zone.locator('[data-key="root-0"] [data-tree-toggle]').click();
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveCount(0);
    await expect(page.locator('[data-metrics=""]')).toContainText("selected=32");
    await zone.locator('[data-key="root-0"] [data-tree-toggle]').click();
    await expect(zone.locator('[data-key="root-0-child-0"]')).toHaveAttribute("data-selected", "");
  });

  test("hovering a collapsed branch expands it during pointer drag", async ({ page }) => {
    const zone = zoneOf(page);
    await scrollUntilVisible(page, "root-2");
    const source = zone.locator('[data-key="root-1-child-3"] [data-handle]');
    const target = zone.locator('[data-key="root-2"]');
    await expect(source).toBeVisible();
    await expect(target).toHaveAttribute("aria-expanded", "false");
    await press(page, source, await centerOf(target));
    await expect(zone.locator('[data-key="root-2-child-0"]')).toHaveCount(1);
    await expect(target).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator('[data-metrics=""]')).toContainText("expanded=5");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expectSettled(page, zone);
    await expect(page.locator('[data-drop-result=""]')).toHaveText("");
    await expect(page.locator('[data-metrics=""]')).toContainText("selected=0");
  });

  test("commits nested parent, sibling and depth identity", async ({ page }) => {
    const zone = zoneOf(page);
    await zone.locator('[data-key="root-0-child-3"]').click();
    const handle = zone.locator('[data-key="root-0-child-3"] [data-handle]');
    await handle.focus();
    await page.keyboard.press("Space");
    for (let step = 0; step < 3; step += 1) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Space");
    await expect(page.locator('[data-drop-result=""]')).toHaveText("root-0-child-3->root-1#root-1-child-2@1");
    await expectSettled(page, zone);
    await expect(page.locator('[data-node-facts=""]')).toHaveText("root-0-child-3:root-1@1#2");
    await expect(zone.locator('[data-key="root-0-child-3"]')).toBeVisible();
  });

  test("carries noncontiguous selected roots in visual order through a virtual tree", async ({ page }) => {
    const zone = zoneOf(page);
    for (const key of ["root-6", "root-2", "root-4"]) {
      await scrollUntilVisible(page, key);
      await zone.locator(`[data-key="${key}"]`).click({ modifiers: ["ControlOrMeta"] });
    }
    await expect(page.locator('[data-metrics=""]')).toContainText("selected=3");

    const handle = zone.locator('[data-key="root-4"] [data-handle]');
    await handle.focus();
    await page.keyboard.press("Space");
    await expect(zone.locator('[data-key="root-2"]')).toHaveAttribute("data-dragging", "");
    await expect(zone.locator('[data-key="root-4"]')).toHaveAttribute("data-dragging", "");
    await expect(zone.locator('[data-key="root-6"]')).toHaveAttribute("data-dragging", "");
    for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowDown");
    await expect
      .poll(() =>
        zone.evaluate((el) => {
          const frame = el.getBoundingClientRect();
          return [...el.querySelectorAll<HTMLElement>("[data-key]")].filter((row) => {
            const box = row.getBoundingClientRect();
            return box.bottom > frame.top && box.top < frame.bottom;
          }).length;
        }),
      )
      .toBeGreaterThan(0);
    await page.keyboard.press("Space");
    await expect(page.locator('[data-drop-result=""]')).toHaveText("root-2+root-4+root-6->root#root-12@0");
    await expectSettled(page, zone);
    expect(await zone.locator("[data-key]").count()).toBeLessThan(35);
  });
});


test.describe("dnd editor block projection", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-editor-blocks", "react");
    await expect(page.locator('[data-zone="document"] > [data-key]')).toHaveCount(7);
  });

  test("drops before a nested block from its upper band", async ({ page }) => {
    const zone = page.locator('[data-zone="document"]');
    const target = await zone.locator('[data-key="nested"]').boundingBox();
    if (target === null) throw new Error("nested has no box");
    await drag(page, zone.locator('[data-key="payload"] [data-handle]'), { x: target.x + target.width / 2, y: target.y + 5 });
    await expect(page.locator("output[data-drop-result]")).toHaveText("nested:before");
    await expect(stateText(page)).toHaveText("intro@0,callout@0,payload@1,nested@1,sibling@1,empty@0,root-after@0");
    await expectSettled(page, zone);
  });

  test("drops into an interior-only empty container from its top edge", async ({ page }) => {
    const zone = page.locator('[data-zone="document"]');
    const target = await zone.locator('[data-key="empty"]').boundingBox();
    if (target === null) throw new Error("empty has no box");
    await drag(page, zone.locator('[data-key="payload"] [data-handle]'), { x: target.x + target.width / 2, y: target.y + 2 });
    await expect(page.locator("output[data-drop-result]")).toHaveText("empty:into");
    await expect(stateText(page)).toHaveText("intro@0,callout@0,nested@1,sibling@1,empty@0,payload@1,root-after@0");
    await expectSettled(page, zone);
  });

  test("keeps lateral intent even when the fallback tree placement is already correct", async ({ page }) => {
    const zone = page.locator('[data-zone="document"]');
    const target = await zone.locator('[data-key="root-after"]').boundingBox();
    if (target === null) throw new Error("root-after has no box");
    await press(page, zone.locator('[data-key="payload"] [data-handle]'), { x: target.x + target.width * 0.85, y: target.y + target.height / 2 });
    await expect(zone.locator('[data-key="root-after"]')).toHaveAttribute("data-drop-edge", "beside-end");
    await page.mouse.up();
    await expect(page.locator("output[data-drop-result]")).toHaveText("root-after:beside-end");
    await expect(stateText(page)).toHaveText("intro@0,callout@0,nested@1,sibling@1,empty@0,root-after@0,payload@0");
    await expectSettled(page, zone);
  });
});

test.describe("dnd cross-surface entity priority", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-cross-surface", "react");
    await expect(page.locator('[data-zone="document"] > [data-key]')).toHaveCount(6);
    await expect(page.locator('[data-zone="todo"] > [data-key]')).toHaveCount(2);
    await expect(page.locator('[data-zone="doing"] > [data-key]')).toHaveCount(1);
    await expect(page.locator('[data-zone="done"] > [data-key]')).toHaveCount(0);
  });

  test("drops a document block before a kanban card in the target column", async ({ page }) => {
    const doing = page.locator('[data-zone="doing"]');
    const card = await doing.locator('[data-key="card-3"]').boundingBox();
    if (card === null) throw new Error("card-3 has no box");
    await drag(page, page.locator('[data-key="payload"] [data-handle]'), { x: card.x + card.width / 2, y: card.y + 3 });
    await expect(page.locator("output[data-drop-result]")).toHaveText("block->board-column:doing");
    expect(await keysOf(doing)).toEqual(["payload", "card-3"]);
    expect(await keysOf(page.locator('[data-zone="document"]'))).not.toContain("payload");
    await expect(stateText(page)).toContainText("doing:payload,card-3");
    await expectSettled(page, page.locator(".e2e"));
  });

  test("carries a noncontiguous block selection into an empty kanban column in visual order", async ({ page }) => {
    const documentZone = page.locator('[data-zone="document"]');
    for (const key of ["payload", "intro", "target"]) {
      await documentZone.locator(`[data-key="${key}"] span:not([data-handle])`).click();
    }
    await expect(documentZone.locator("[data-selected]")).toHaveCount(3);
    await expect(documentZone.locator('[data-key="intro"]')).toHaveCSS("background-color", "rgb(219, 234, 254)");

    const done = page.locator('[data-zone="done"]');
    const target = await done.boundingBox();
    if (target === null) throw new Error("the done column has no box");
    await press(page, documentZone.locator('[data-key="intro"] [data-handle]'), { x: target.x + target.width / 2, y: target.y + 70 });
    await expect(documentZone.locator('[data-key="intro"]')).toHaveAttribute("data-dragging", "");
    await expect(documentZone.locator('[data-key="target"]')).toHaveAttribute("data-dragging", "");
    await expect(documentZone.locator('[data-key="payload"]')).toHaveAttribute("data-dragging", "");
    await expect(page.locator("[data-drag-preview]")).toHaveAttribute("data-drag-count", "3");
    await expect(done.locator("[data-drop-placeholder]")).toBeVisible();
    await expect(done.locator("[data-drop-placeholder]")).toHaveCSS("height", "32px");
    await page.mouse.up();

    await expect(page.locator("output[data-drop-result]")).toHaveText("block->board-column:done");
    await expect(stateText(page)).toHaveText("callout@0,nested@1,sibling@1|todo:card-1,card-2|doing:card-3|done:intro,target,payload");
    expect(await keysOf(done)).toEqual(["intro", "target", "payload"]);
    await expect(documentZone.locator("[data-selected]")).toHaveCount(0);
    await expectSettled(page, page.locator(".e2e"));
  });

  test("carries selected blocks into the first kanban column by keyboard after the document end", async ({ page }) => {
    const documentZone = page.locator('[data-zone="document"]');
    for (const key of ["payload", "intro", "target"]) {
      await documentZone.locator(`[data-key="${key}"] span:not([data-handle])`).click();
    }

    await documentZone.locator('[data-key="intro"] [data-handle]').focus();
    await page.keyboard.press("Space");
    await expect(documentZone.locator('[data-key="target"]')).toHaveAttribute("data-dragging", "");
    for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowDown");
    await expect(page.locator('[data-zone="todo"]')).toHaveAttribute("data-over", "");
    await page.keyboard.press("Enter");

    await expect(page.locator("output[data-drop-result]")).toHaveText("block->board-column:todo");
    expect(await keysOf(page.locator('[data-zone="todo"]'))).toEqual(["card-1", "card-2", "intro", "target", "payload"]);
    await expect(stateText(page)).toHaveText("callout@0,nested@1,sibling@1|todo:card-1,card-2,intro,target,payload|doing:card-3|done:");
    await expectSettled(page, page.locator(".e2e"));
  });

  test("drops a board card into the document with editor target facts and entity metadata", async ({ page }) => {
    const documentZone = page.locator('[data-zone="document"]');
    const target = await documentZone.locator('[data-key="target"]').boundingBox();
    if (target === null) throw new Error("target has no box");
    await drag(page, page.locator('[data-key="card-1"] [data-handle]'), { x: target.x + target.width / 2, y: target.y + 5 });
    await expect(page.locator("output[data-drop-result]")).toHaveText("board-card->document:document target:before");
    await expect(stateText(page)).toContainText("target@0");
    expect(await keysOf(documentZone)).toContain("card-1");
    expect(await keysOf(page.locator('[data-zone="todo"]'))).not.toContain("card-1");
    await expectSettled(page, page.locator(".e2e"));
  });

  test("moves a board card across kanban columns in the same session", async ({ page }) => {
    const doing = page.locator('[data-zone="doing"]');
    const card = await doing.locator('[data-key="card-3"]').boundingBox();
    if (card === null) throw new Error("card-3 has no box");
    await drag(page, page.locator('[data-key="card-1"] [data-handle]'), { x: card.x + card.width / 2, y: card.y + card.height * 1.5 });
    await expect(page.locator("output[data-drop-result]")).toHaveText("board-card->board-column:doing");
    expect(await keysOf(page.locator('[data-zone="todo"]'))).toEqual(["card-2"]);
    expect(await keysOf(doing)).toEqual(["card-3", "card-1"]);
    await expect(stateText(page)).toContainText("payload@0|todo:card-2|doing:card-3,card-1|done:");
    await expectSettled(page, page.locator(".e2e"));
  });

  test("keeps the better-ranked kanban column through sticky hysteresis just outside its edge", async ({ page }) => {
    const todo = page.locator('[data-zone="todo"]');
    const documentZone = page.locator('[data-zone="document"]');
    const boardBox = await todo.boundingBox();
    if (boardBox === null) throw new Error("the todo column has no box");
    const y = boardBox.y + 40;
    await press(page, page.locator('[data-key="payload"] [data-handle]'), { x: boardBox.x + 80, y });
    await expect(todo).toHaveAttribute("data-over", "");
    await page.mouse.move(boardBox.x - 1, y, { steps: 3 });
    await expect(todo).toHaveAttribute("data-over", "");
    await expect(documentZone).not.toHaveAttribute("data-over", "");
    await page.mouse.move(boardBox.x - 9, y, { steps: 3 });
    await expect(documentZone).toHaveAttribute("data-over", "");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(stateText(page)).toContainText("payload@0|todo:card-1,card-2");
    await expectSettled(page, page.locator(".e2e"));
  });
});

test.describe("dnd cross-surface virtual kanban", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-cross-surface", "react", "&lane=virtual");
    await expect(page.locator('[data-zone="document"] > [data-key]')).toHaveCount(6);
    await expect(page.locator('[data-zone="todo"] [data-key="card-v-0"]')).toBeVisible();
    expect(await page.locator('[data-zone="todo"] [data-key]').count()).toBeLessThan(30);
  });

  test("inserts before a virtual card without mounting the lane", async ({ page }) => {
    const todo = page.locator('[data-zone="todo"]');
    await todo.evaluate((el) => {
      el.scrollTop = 1500;
    });
    const targetRow = todo.locator('[data-key="card-v-40"]');
    await expect(targetRow).toBeVisible();
    const target = await targetRow.boundingBox();
    if (target === null) throw new Error("card-v-40 has no box");

    await press(page, page.locator('[data-key="payload"] [data-handle]'), { x: target.x + target.width / 2, y: target.y + 3 });
    const placeholder = todo.locator("[data-drop-placeholder]");
    await expect(placeholder).toBeVisible();
    await expect(placeholder).toHaveCSS("height", "32px");
    expect(await todo.locator("[data-key]").count()).toBeLessThan(30);
    const ghost = await placeholder.boundingBox();
    if (ghost === null) throw new Error("the virtual insertion ghost has no box");
    expect(Math.abs(ghost.y - target.y)).toBeLessThan(2);
    await page.mouse.up();

    await expect(page.locator("output[data-drop-result]")).toHaveText("block->board-column:todo");
    await expect(stateText(page)).toContainText("card-v-39,payload,card-v-40");
    expect(await todo.locator("[data-key]").count()).toBeLessThan(30);
    expect(await keysOf(page.locator('[data-zone="document"]'))).not.toContain("payload");
    await expectSettled(page, page.locator(".e2e"));
  });

  test("autoscrolls a virtual lane while keeping the mounted rows bounded", async ({ page }) => {
    const todo = page.locator('[data-zone="todo"]');
    const box = await todo.boundingBox();
    if (box === null) throw new Error("the todo lane has no box");
    await press(page, page.locator('[data-key="payload"] [data-handle]'), { x: box.x + box.width / 2, y: box.y + box.height - 6 });
    await expect.poll(() => todo.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await expect(todo.locator("[data-drop-placeholder]")).toBeVisible();
    expect(await todo.locator("[data-key]").count()).toBeLessThan(30);

    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await keysOf(page.locator('[data-zone="document"]'))).toContain("payload");
    await expect(todo.locator("[data-drop-placeholder]")).toHaveCount(0);
    await expectSettled(page, page.locator(".e2e"));
  });

  test("keyboard transfer enters the virtual lane and reveals rows beyond the window", async ({ page }) => {
    const documentZone = page.locator('[data-zone="document"]');
    const todo = page.locator('[data-zone="todo"]');
    await documentZone.locator('[data-key="payload"] [data-handle]').focus();
    await page.keyboard.press("Space");
    for (let step = 0; step < 10; step += 1) {
      await page.keyboard.press("ArrowDown");
      if ((await todo.getAttribute("data-over")) !== null) break;
    }
    await expect(todo).toHaveAttribute("data-over", "");
    for (let step = 0; step < 16; step += 1) await page.keyboard.press("ArrowDown");
    await expect.poll(() => todo.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(todo.locator("[data-drop-placeholder]")).toBeVisible();
    await page.keyboard.press("Enter");

    await expect(page.locator("output[data-drop-result]")).toHaveText("block->board-column:todo");
    await expect(stateText(page)).toContainText("card-v-15,payload,card-v-16");
    expect(await todo.locator("[data-key]").count()).toBeLessThan(30);
    await expectSettled(page, page.locator(".e2e"));
  });

  test("moves a virtual lane card into another kanban column", async ({ page }) => {
    const doing = page.locator('[data-zone="doing"]');
    const target = await doing.locator('[data-key="card-3"]').boundingBox();
    if (target === null) throw new Error("card-3 has no box");
    await drag(page, page.locator('[data-key="card-v-0"] [data-handle]'), { x: target.x + target.width / 2, y: target.y + target.height * 1.5 });

    await expect(page.locator("output[data-drop-result]")).toHaveText("board-card->board-column:doing");
    expect(await keysOf(doing)).toEqual(["card-3", "card-v-0"]);
    await expect(stateText(page)).toContainText("todo:card-v-1,card-v-2");
    await expectSettled(page, page.locator(".e2e"));
  });
});

test.describe("dnd collection table rows and columns", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-table", "react");
    await expect(page.locator('[data-zone="columns"] > [data-key]')).toHaveCount(5);
    expect(await page.locator('[data-zone="rows"] [data-key]').count()).toBeLessThan(20);
  });

  test("reorders a row by overlap before the pointer reaches the target midpoint", async ({ page }) => {
    const zone = page.locator('[data-zone="rows"]');
    const target = await centerOf(zone.locator('[data-key="row-7"]'));
    await drag(page, zone.locator('[data-key="row-5"] [data-handle]'), { x: target.x, y: target.y - 10 });
    await expect(stateText(page)).toHaveText(
      "row-0,row-1,row-2,row-3,row-4,row-6,row-7,row-5,row-8,row-9,row-10,row-11|row0at:0|cols:col-1,col-2,col-3,col-4,col-5",
    );
    await expectSettled(page, page.locator(".e2e-table"));
  });

  test("carries selected rows together through the virtual row zone", async ({ page }) => {
    const zone = page.locator('[data-zone="rows"]');
    const target = await centerOf(zone.locator('[data-key="row-5"]'));
    await drag(page, zone.locator('[data-key="row-1"] [data-handle]'), { x: target.x, y: target.y - 10 });
    await expect(stateText(page)).toHaveText(
      "row-0,row-3,row-4,row-5,row-1,row-2,row-6,row-7,row-8,row-9,row-10,row-11|row0at:0|cols:col-1,col-2,col-3,col-4,col-5",
    );
    await expectSettled(page, page.locator(".e2e-table"));
  });

  test("reorders a column by horizontal overlap before the pointer reaches the target midpoint", async ({ page }) => {
    const zone = page.locator('[data-zone="columns"]');
    const target = await centerOf(zone.locator('[data-key="col-4"]'));
    await drag(page, zone.locator('[data-key="col-2"] [data-handle]'), { x: target.x - 10, y: target.y });
    await expect(stateText(page)).toHaveText(
      "row-0,row-1,row-2,row-3,row-4,row-5,row-6,row-7,row-8,row-9,row-10,row-11|row0at:0|cols:col-1,col-3,col-4,col-2,col-5",
    );
    await expectSettled(page, page.locator(".e2e-table"));
  });

  test("does not drop rows into the column axis or columns into the row axis", async ({ page }) => {
    const rows = page.locator('[data-zone="rows"]');
    const columns = page.locator('[data-zone="columns"]');
    const columnTarget = await centerOf(columns.locator('[data-key="col-3"]'));
    await drag(page, rows.locator('[data-key="row-4"] [data-handle]'), columnTarget);
    const rowTarget = await centerOf(rows.locator('[data-key="row-5"]'));
    await drag(page, columns.locator('[data-key="col-2"] [data-handle]'), rowTarget);
    await expect(stateText(page)).toHaveText(
      "row-0,row-1,row-2,row-3,row-4,row-5,row-6,row-7,row-8,row-9,row-10,row-11|row0at:0|cols:col-1,col-2,col-3,col-4,col-5",
    );
    await expectSettled(page, page.locator(".e2e-table"));
  });

  test("keeps row drags virtualized during a keyboard drop past the rendered window", async ({ page }) => {
    const zone = page.locator('[data-zone="rows"]');
    await zone.locator('[data-key="row-0"] [data-handle]').focus();
    await page.keyboard.press("Space");
    for (let step = 0; step < 14; step += 1) await page.keyboard.press("ArrowDown");
    await expect.poll(() => zone.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    expect(await zone.locator("[data-key]").count()).toBeLessThan(35);
    await page.keyboard.press("Space");
    await expect(stateText(page)).toContainText("|row0at:14|cols:col-1,col-2,col-3,col-4,col-5");
    expect(await zone.locator("[data-key]").count()).toBeLessThan(35);
    await expectSettled(page, page.locator(".e2e-table"));
  });
});

test.describe("dnd collection table interactive selection", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-table", "react", "&select=1&overlay=1");
    await expect(page.locator('[data-zone="columns"] > [data-key]')).toHaveCount(5);
  });

  test("extends a shift range across rows the virtualizer never mounted", async ({ page }) => {
    const zone = page.locator('[data-zone="rows"]');
    await zone.locator('[data-key="row-2"]').click({ position: { x: 90, y: 18 } });
    await expect(page.locator("output[data-selection-text]")).toHaveText("selcount:1|anchor:row-2|first:row-2|last:row-2");

    await zone.evaluate((el) => {
      el.scrollTop = 1800;
    });
    await expect(zone.locator('[data-key="row-50"]')).toBeVisible();
    expect(await zone.locator("[data-key]").count()).toBeLessThan(35);
    await zone.locator('[data-key="row-50"]').click({ position: { x: 90, y: 18 }, modifiers: ["Shift"] });
    await expect(page.locator("output[data-selection-text]")).toHaveText("selcount:49|anchor:row-2|first:row-2|last:row-50");
    expect(await zone.locator("[data-key]").count()).toBeLessThan(35);

    await zone.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(zone.locator('[data-key="row-2"]')).toHaveAttribute("data-selected", "");
    await expect(zone.locator('[data-key="row-3"]')).toHaveAttribute("aria-selected", "true");
    await expect(zone.locator('[data-key="row-3"]')).toHaveAttribute("data-selected", "");
  });

  test("carries noncontiguous rows in visual order after a later row", async ({ page }) => {
    const zone = page.locator('[data-zone="rows"]');
    await zone.locator('[data-key="row-5"]').click({ position: { x: 90, y: 18 } });
    await zone.locator('[data-key="row-1"]').click({ position: { x: 90, y: 18 }, modifiers: ["Meta"] });
    await zone.locator('[data-key="row-3"]').click({ position: { x: 90, y: 18 }, modifiers: ["Meta"] });
    await expect(page.locator("output[data-selection-text]")).toHaveText("selcount:3|anchor:row-3|first:row-5|last:row-3");

    const zoneBox = await zone.boundingBox();
    if (zoneBox === null) throw new Error("the row zone has no box");
    await press(page, zone.locator('[data-key="row-1"] [data-handle]'), { x: zoneBox.x + zoneBox.width / 2, y: zoneBox.y + zoneBox.height - 6 });
    await expect.poll(() => zone.evaluate((el) => el.scrollTop)).toBeGreaterThan(240);
    await page.mouse.move(zoneBox.x + zoneBox.width / 2, zoneBox.y + zoneBox.height / 2, { steps: 2 });
    await zone.evaluate(async (el) => {
      el.scrollTop = 247;
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      });
    });
    await expect(zone.locator('[data-key="row-10"]')).toBeVisible();
    const scrollTop = await zone.evaluate((el) => el.scrollTop);
    const logicalRow10Y = zoneBox.y + (10 * 36 + 18 - scrollTop);
    await page.mouse.move(zoneBox.x + zoneBox.width / 2, logicalRow10Y + 10, { steps: 4 });
    const overlay = page.locator(".e2e-table-overlay");
    await expect(overlay).toHaveAttribute("data-overlay-kind", "row");
    await expect(overlay).toHaveText("3 rows");
    await page.mouse.up();
    await expect(overlay).not.toHaveAttribute("data-active");
    await expect(stateText(page)).toHaveText(
      "row-0,row-2,row-4,row-6,row-7,row-8,row-9,row-10,row-1,row-3,row-5,row-11|row0at:0|cols:col-1,col-2,col-3,col-4,col-5",
    );
    await expect(page.locator("output[data-selection-text]")).toHaveText("selcount:3|anchor:row-3|first:row-5|last:row-3");
    await expectSettled(page, page.locator(".e2e-table"));
  });

  test("carries rows selected interactively through the virtual row zone", async ({ page }) => {
    const zone = page.locator('[data-zone="rows"]');
    await zone.locator('[data-key="row-1"]').click({ position: { x: 90, y: 18 } });
    await zone.locator('[data-key="row-2"]').click({ position: { x: 90, y: 18 }, modifiers: ["Meta"] });
    await expect(page.locator("output[data-selection-text]")).toHaveText("selcount:2|anchor:row-2|first:row-1|last:row-2");

    const target = await centerOf(zone.locator('[data-key="row-5"]'));
    await press(page, zone.locator('[data-key="row-1"] [data-handle]'), { x: target.x, y: target.y - 10 });
    const overlay = page.locator(".e2e-table-overlay");
    await expect(overlay).toHaveAttribute("data-overlay-kind", "row");
    await expect(overlay).toHaveText("2 rows");
    await page.mouse.up();
    await expect(overlay).not.toHaveAttribute("data-active");
    await expect(stateText(page)).toHaveText(
      "row-0,row-3,row-4,row-5,row-1,row-2,row-6,row-7,row-8,row-9,row-10,row-11|row0at:0|cols:col-1,col-2,col-3,col-4,col-5",
    );
    await expect(page.locator("output[data-selection-text]")).toHaveText("selcount:2|anchor:row-2|first:row-1|last:row-2");
    await expectSettled(page, page.locator(".e2e-table"));
  });
});

test.describe("dnd collection table constrained overlays", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-table", "react", "&overlay=1");
    await expect(page.locator('[data-zone="columns"] > [data-key]')).toHaveCount(5);
  });

  test("keeps a row overlay inside the row body while the pointer leaves it", async ({ page }) => {
    const rows = page.locator('[data-zone="rows"]');
    const bodyBox = await rows.boundingBox();
    if (bodyBox === null) throw new Error("the row body has no box");
    const rowBox = await rows.locator('[data-key="row-4"]').boundingBox();
    const handleCenter = await centerOf(rows.locator('[data-key="row-4"] [data-handle]'));
    if (rowBox === null) throw new Error("the dragged row has no box");
    const grabY = handleCenter.y - rowBox.y;
    const outside = { x: bodyBox.x + bodyBox.width + 100, y: bodyBox.y + bodyBox.height + 120 };
    await press(page, rows.locator('[data-key="row-4"] [data-handle]'), outside);

    const overlay = page.locator(".e2e-table-overlay");
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute("aria-hidden", "true");
    await expect(overlay).toHaveAttribute("data-overlay-kind", "row");
    await expect(overlay).toHaveAttribute("data-entity", "table-row");
    await expect(overlay).toHaveText("row-4");
    const overlayBox = await overlay.boundingBox();
    expect(overlayBox).not.toBeNull();
    expect(Math.abs(overlayBox!.x - bodyBox.x)).toBeLessThan(1);
    expect(Math.abs(overlayBox!.width - bodyBox.width)).toBeLessThan(1);
    expect(overlayBox!.y + overlayBox!.height).toBeLessThanOrEqual(bodyBox.y + bodyBox.height + 1);

    const inside = { x: bodyBox.x + bodyBox.width / 2, y: bodyBox.y + 100 };
    await page.mouse.move(inside.x, inside.y, { steps: 4 });
    const followedBox = await overlay.boundingBox();
    expect(followedBox).not.toBeNull();
    expect(Math.abs(followedBox!.y - (inside.y - grabY))).toBeLessThan(1.5);

    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const rendersBeforeMove = await page.evaluate(() => window.__beveloDndTableRenders ?? 0);
    expect(rendersBeforeMove).toBeGreaterThan(0);
    const secondInside = { x: inside.x, y: inside.y + 20 };
    await page.mouse.move(secondInside.x, secondInside.y, { steps: 3 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await page.evaluate(() => window.__beveloDndTableRenders ?? 0)).toBe(rendersBeforeMove);
    const secondBox = await overlay.boundingBox();
    expect(secondBox).not.toBeNull();
    expect(Math.abs(secondBox!.y - (secondInside.y - grabY))).toBeLessThan(1.5);

    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(stateText(page)).toHaveText(
      "row-0,row-1,row-2,row-3,row-4,row-5,row-6,row-7,row-8,row-9,row-10,row-11|row0at:0|cols:col-1,col-2,col-3,col-4,col-5",
    );
    await expect(overlay).toBeHidden();
    await expectSettled(page, page.locator(".e2e-table"));
  });

  test("keeps a column overlay inside the header track and on its axis", async ({ page }) => {
    const columns = page.locator('[data-zone="columns"]');
    const headerBox = await columns.boundingBox();
    if (headerBox === null) throw new Error("the header track has no box");
    const columnBox = await columns.locator('[data-key="col-2"]').boundingBox();
    const handleCenter = await centerOf(columns.locator('[data-key="col-2"] [data-handle]'));
    if (columnBox === null) throw new Error("the dragged column has no box");
    const grabX = handleCenter.x - columnBox.x;
    const outside = { x: headerBox.x + headerBox.width + 160, y: headerBox.y + 170 };
    await press(page, columns.locator('[data-key="col-2"] [data-handle]'), outside);

    const overlay = page.locator(".e2e-table-overlay");
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute("aria-hidden", "true");
    await expect(overlay).toHaveAttribute("data-overlay-kind", "column");
    await expect(overlay).toHaveAttribute("data-entity", "table-column");
    await expect(overlay).toHaveText("col-2");
    const overlayBox = await overlay.boundingBox();
    expect(overlayBox).not.toBeNull();
    expect(overlayBox!.x + overlayBox!.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
    expect(Math.abs(overlayBox!.y - headerBox.y)).toBeLessThan(1);

    const target = await centerOf(columns.locator('[data-key="col-4"]'));
    await page.mouse.move(target.x - 10, target.y, { steps: 4 });
    const followedBox = await overlay.boundingBox();
    expect(followedBox).not.toBeNull();
    expect(Math.abs(followedBox!.x - (target.x - 10 - grabX))).toBeLessThan(1.5);
    await page.mouse.up();
    await expect(stateText(page)).toHaveText(
      "row-0,row-1,row-2,row-3,row-4,row-5,row-6,row-7,row-8,row-9,row-10,row-11|row0at:0|cols:col-1,col-3,col-4,col-2,col-5",
    );
    await expect(overlay).toBeHidden();
    await expectSettled(page, page.locator(".e2e-table"));
  });
});

test.describe("dnd grouped collection rows", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-collection-groups", "react");
    await expect(page.locator('[data-zone="todo"] > [data-key]')).toHaveCount(2);
    await expect(page.locator('[data-zone="doing"] > [data-key]')).toHaveCount(2);
    await expect(page.locator('[data-zone="done"] > [data-key]')).toHaveCount(1);
  });

  test("moves a row into another group by pointer", async ({ page }) => {
    const target = await centerOf(page.locator('[data-key="task-4"]'));
    await drag(page, page.locator('[data-key="task-1"] [data-handle]'), { x: target.x, y: target.y - 10 });
    await expect(stateText(page)).toHaveText("todo:task-2|doing:task-3,task-1,task-4|done:task-5");
    await expectSettled(page, page.locator(".e2e-collection-groups"));
  });

  test("carries selected rows across source groups into one target group", async ({ page }) => {
    const target = await centerOf(page.locator('[data-key="task-5"]'));
    await drag(page, page.locator('[data-key="task-2"] [data-handle]'), { x: target.x, y: target.y + 40 });
    await expect(stateText(page)).toHaveText("todo:task-1|doing:task-4|done:task-5,task-2,task-3");
    await expectSettled(page, page.locator(".e2e-collection-groups"));
  });

  test("continues from the end of one vertical group into the next by keyboard", async ({ page }) => {
    await page.locator('[data-key="task-1"] [data-handle]').focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Space");
    await expect(stateText(page)).toHaveText("todo:task-2|doing:task-1,task-3,task-4|done:task-5");
    await expectSettled(page, page.locator(".e2e-collection-groups"));
  });
});

test.describe("dnd virtual grouped collection rows", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-collection-groups-virtual", "react");
    await expect(page.locator('[data-zone="todo"] [data-key]').first()).toBeVisible();
    await expect.poll(() => page.locator('[data-scroller] [data-key]').count()).toBeLessThan(25);
  });

  test("retains selected rows mounted across virtual groups during a drag", async ({ page }) => {
    await expect(page.locator('[data-key="doing-1"]')).toHaveCount(0);
    await page.locator('[data-key="todo-2"] [data-handle]').focus();
    await page.keyboard.press("Space");
    await expect(page.locator('[data-key="doing-1"]')).toHaveCount(1);
    expect(await page.locator('[data-scroller] [data-key]').count()).toBeLessThan(35);
    await page.keyboard.press("Escape");
    await expectSettled(page, page.locator(".e2e-collection-virtual"));
  });

  test("keeps the mounted window bounded with many groups", async ({ page }) => {
    await openScenario(page, "dnd-collection-groups-virtual", "react", "&groups=50");
    await expect(page.locator('[data-zone="todo"] [data-key]').first()).toBeVisible();
    await expect.poll(() => page.locator('[data-scroller] [data-key]').count()).toBeLessThan(25);
  });

  test("reveals unmounted rows while crossing from one virtual group into the next by keyboard", async ({ page }) => {
    const scroller = page.locator(".e2e-collection-virtual");
    await page.locator('[data-key="todo-1"] [data-handle]').focus();
    await page.keyboard.press("Space");
    for (let step = 0; step < 30; step += 1) await page.keyboard.press("ArrowDown");
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await page.keyboard.press("Space");
    await expect(stateText(page)).toHaveText(
      "todo:29:todo-2,todo-3,todo-4,todo-5|doing:31:todo-1,doing-1,doing-2,doing-3|done:30:done-1,done-2,done-3,done-4",
    );
    expect(await page.locator('[data-scroller] [data-key]').count()).toBeLessThan(30);
    await expectSettled(page, scroller);
  });
});

test.describe("dnd nested target resolution", () => {
  test("drops into the smaller overlapping zone instead of the surface behind it", async ({ page }) => {
    await openScenario(page, "dnd-nested", "react");
    const inner = page.locator('[data-zone="inner"]');
    const handle = page.locator('[data-key="outer-1"] [data-handle]');
    const target = await centerOf(inner.locator('[data-key="inner-1"]'));
    const rowBox = await page.locator('[data-key="outer-1"]').boundingBox();
    const handleBox = await handle.boundingBox();
    if (rowBox === null || handleBox === null) throw new Error("the nested drag rows have no boxes");
    const start = { x: handleBox.x + handleBox.width / 2, y: handleBox.y + handleBox.height / 2 };
    const centre = { x: target.x, y: target.y + 35 };
    const pointer = {
      // Zone ownership follows the true pointer, while the preview centre still projects the vertical slot.
      x: target.x,
      y: centre.y - rowBox.height / 2 + (start.y - rowBox.y),
    };
    await drag(page, handle, pointer);
    await expect(stateText(page)).toHaveText("outer:|inner:inner-1,outer-1");
    expect(await keysOf(inner)).toEqual(["inner-1", "outer-1"]);
    await expectSettled(page, page.locator(".e2e"));
  });
});

test.describe("dnd document seam", () => {
  const documentRows = (page: Page) => page.locator('[data-zone="document-root"] > .e2e-document-spacer > [data-key]');
  const dropResult = (page: Page) => page.locator("output[data-drop-result]");
  const liveIntent = (page: Page) => page.locator("output[data-live-intent]");

  async function pointIn(locator: Locator, xFraction: number, yFraction: number): Promise<Point> {
    const box = await locator.boundingBox();
    if (box === null) throw new Error("the target has no box");
    return { x: box.x + box.width * xFraction, y: box.y + box.height * yFraction };
  }

  async function showBlockHandle(page: Page, id: string, position: Point = { x: 20, y: 8 }): Promise<Point> {
    await page.locator(`[data-key="${id}"]`).hover({ position });
    const handle = page.locator("[data-floating-handle]");
    await expect(handle).toHaveAttribute("data-for-block", id);
    const box = await handle.boundingBox();
    if (box === null) throw new Error("the floating handle has no box");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  async function dragBlock(page: Page, id: string, target: Locator, xFraction: number, yFraction: number, position?: Point): Promise<void> {
    const from = await showBlockHandle(page, id, position);
    const to = await pointIn(target, xFraction, yFraction);
    await drag(page, from, to);
  }

  async function pressBlock(page: Page, id: string, target: Locator, xFraction: number, yFraction: number, position?: Point): Promise<void> {
    const from = await showBlockHandle(page, id, position);
    const to = await pointIn(target, xFraction, yFraction);
    await press(page, from, to);
  }

  test.beforeEach(async ({ page }) => {
    await openScenario(page, "dnd-document-seam", "react");
    await expect(documentRows(page).first()).toBeVisible();
    await expect(page.locator("output[data-metrics]")).toContainText("root=61");
  });

  test("projects a nested scope interior target instead of the root row behind it", async ({ page }) => {
    await dragBlock(page, "payload", page.locator('[data-key="toggle"]'), 0.5, 0.5);
    await expect(dropResult(page)).toHaveText("payload@scope-callout:toggle:into");
    await expect(stateText(page)).toContainText("scope-callout:note,toggle,toggle-child,payload|");
  });

  test("keeps an empty scoped lane as an append target", async ({ page }) => {
    await dragBlock(page, "payload", page.locator('[data-zone="scope-lane-b"]'), 0.5, 0.5);
    await expect(liveIntent(page)).toHaveText("idle");
    await expect(dropResult(page)).toHaveText("payload@scope-lane-b:lane-b:into");
    await expect(stateText(page)).toContainText("scope-lane-b:payload|");
  });

  test("rejects a scope whose owner is inside the carried subtree", async ({ page }) => {
    const before = (await stateText(page).textContent()) ?? "";
    await pressBlock(page, "callout", page.locator('[data-key="note"]'), 0.5, 0.5, { x: 10, y: 3 });
    await expect(liveIntent(page)).toHaveText("none");
    await page.mouse.up();
    await expect(dropResult(page)).toHaveText("");
    expect((await stateText(page).textContent()) ?? "").toBe(before);
  });

  test("carries a multi-block selection in document order across surfaces", async ({ page }) => {
    for (const id of ["after", "intro", "columns"]) await page.locator(`[data-key="${id}"] > [data-block-select]`).click();
    await dragBlock(page, "after", page.locator('[data-zone="board-inbox"]'), 0.5, 0.5, { x: 20, y: 10 });
    await expect(dropResult(page)).toHaveText("intro+columns+after@board-inbox:board-inbox:into");
    await expect(stateText(page)).toContainText("board-inbox:card-1,card-2,intro,columns,after");
    await expect(stateText(page)).toContainText("scope-lane-a:|scope-lane-b:|");
  });

  test("transfers a board card into a document scope through the same coordinator", async ({ page }) => {
    const target = await pointIn(page.locator('[data-zone="scope-lane-b"]'), 0.5, 0.5);
    await drag(page, page.locator('[data-key="card-1"] [data-handle]'), target);
    await expect(dropResult(page)).toHaveText("card-1@scope-lane-b:lane-b:into");
    await expect(stateText(page)).toContainText("scope-lane-b:card-1|board-inbox:card-2");
  });

  test("re-registers a scoped surface after its virtual owner remounts", async ({ page }) => {
    const root = page.locator('[data-zone="document-root"]');
    await root.evaluate((el) => {
      el.scrollTop = 1_000;
    });
    await expect(page.locator('[data-zone="scope-lane-b"]')).toHaveCount(0);
    await root.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(page.locator('[data-zone="scope-lane-b"]')).toBeVisible();
    await dragBlock(page, "filler-0", page.locator('[data-zone="scope-lane-b"]'), 0.5, 0.5);
    await expect(dropResult(page)).toHaveText("filler-0@scope-lane-b:lane-b:into");
    await expect(stateText(page)).toContainText("scope-lane-b:filler-0|");
  });

  test("classifies beside-start intent on exact virtual root geometry", async ({ page }) => {
    await page.locator('[data-zone="document-root"]').evaluate((el) => {
      el.scrollTop = 430;
    });
    await expect(page.locator('[data-key="filler-6"]')).toBeVisible();
    await pressBlock(page, "filler-6", page.locator('[data-key="filler-3"]'), 0.1, 0.5);
    await expect(liveIntent(page)).toHaveText("filler-3:beside-start");
    await page.mouse.up();
    await expect(dropResult(page)).toHaveText("filler-6@document-root:filler-3:beside-start");
  });

  test("classifies beside-end intent on exact virtual root geometry", async ({ page }) => {
    await page.locator('[data-zone="document-root"]').evaluate((el) => {
      el.scrollTop = 430;
    });
    await expect(page.locator('[data-key="filler-6"]')).toBeVisible();
    await pressBlock(page, "filler-6", page.locator('[data-key="filler-3"]'), 0.9, 0.5);
    await expect(liveIntent(page)).toHaveText("filler-3:beside-end");
    await page.mouse.up();
    await expect(dropResult(page)).toHaveText("filler-6@document-root:filler-3:beside-end");
  });

  test("autoscrolls the virtual root while keeping the mounted window bounded", async ({ page }) => {
    expect(await documentRows(page).count()).toBeLessThan(15);
    const zone = page.locator('[data-zone="document-root"]');
    const zoneBox = await zone.boundingBox();
    if (zoneBox === null) throw new Error("the document viewport has no box");
    const from = await showBlockHandle(page, "payload");
    await press(page, from, { x: zoneBox.x + zoneBox.width / 2, y: zoneBox.y + zoneBox.height - 5 });
    await expect.poll(() => zone.evaluate((el) => el.scrollTop), { timeout: 5_000 }).toBeGreaterThan(1_000);
    expect(await documentRows(page).count()).toBeLessThan(25);
    await expect(liveIntent(page)).toHaveText(/^filler-\d+:(before|after|beside-start|beside-end)$/);
    await page.mouse.up();
    await expect(dropResult(page)).toHaveText(/^payload@document-root:filler-\d+:(before|after|beside-start|beside-end)$/);
    expect(await documentRows(page).count()).toBeLessThan(25);
  });

  test("lifts and drops through the dynamic floating handle by keyboard", async ({ page }) => {
    await showBlockHandle(page, "payload");
    const handle = page.locator("[data-floating-handle]");
    await handle.focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowUp");
    await expect(liveIntent(page)).toHaveText("columns:before");
    await page.keyboard.press("Space");
    await expect(dropResult(page)).toHaveText("payload@document-root:columns:before");
    await expect(handle).toBeFocused();
    await expect(handle).toHaveAttribute("data-for-block", "payload");
  });

  test("Escape cancels a pointer drag without committing", async ({ page }) => {
    const before = (await stateText(page).textContent()) ?? "";
    await pressBlock(page, "payload", page.locator('[data-key="note"]'), 0.5, 0.2);
    await expect(liveIntent(page)).toHaveText("note:before");
    await page.keyboard.press("Escape");
    await expect(liveIntent(page)).toHaveText("idle");
    await page.mouse.up();
    await expect(dropResult(page)).toHaveText("");
    expect((await stateText(page).textContent()) ?? "").toBe(before);
  });
});
