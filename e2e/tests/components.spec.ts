import type { Locator, Page } from "playwright/test";
import { PLAYED_OUT, duringExit, watchExit } from "../motion";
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
      const firstLabel = (await rows.first().textContent())?.trim() ?? before[0]!;
      const box = await rows.last().boundingBox();
      if (box === null) throw new Error("the last row has no box");
      await drag(page, rows.first(), { x: box.x + box.width / 2, y: box.y + box.height - 2 });
      const expected = [...before.slice(1), before[0]!];
      await expect.poll(() => committedOrder(page, list, adapter)).toEqual(expected);
      await expect(page.locator("[data-log]")).toContainText(adapter === "web" ? expected.join(", ") : expected.join(" → "));
      const announcedName = adapter === "web" ? before[0]! : firstLabel;
      await expect(list.locator('[data-part="announcer"]')).toHaveText(`${announcedName} dropped, moved position ${before.length} of ${before.length}.`);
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
        // The exit is a 400ms opacity transition: while it runs the closed content is still
        // painted, marked data-ending-style, with the transition running.
        const exit = await watchExit(content(page));
        await page.keyboard.press("Escape");
        await expect(content(page)).toBeHidden();
        expect(await exit()).toEqual(PLAYED_OUT);
      });

      // A busy page starts and paints a motion late: the exit is then over later than its style says.
      test("an exit that runs behind is not cut short", async ({ page }) => {
        await openScenario(page, overlay, adapter);
        await trigger(page).click();
        await expect(content(page)).toHaveAttribute("data-state", "open");
        await expect(content(page)).toHaveCSS("opacity", "1");
        const exit = await watchExit(content(page));
        await duringExit(
          content(page),
          () => page.keyboard.press("Escape"),
          (el) => el.getAnimations().forEach((motion) => motion.updatePlaybackRate(0.5)),
        );
        await expect(content(page)).toBeHidden();
        expect(await exit()).toEqual(PLAYED_OUT);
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

    test("a click outside only closes the menu by default", async ({ page }) => {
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
      await expect(page.locator("[data-outside-field]")).not.toBeFocused();
    });

    test("plays the CSS exit before it hides the content", async ({ page }) => {
      await openScenario(page, "menu", adapter);
      await trigger(page).click();
      await expect(content(page)).toHaveAttribute("data-state", "open");
      await expect(content(page)).toHaveCSS("opacity", "1");
      const exit = await watchExit(content(page));
      await page.keyboard.press("Escape");
      await expect(content(page)).toBeHidden();
      expect(await exit()).toEqual(PLAYED_OUT);
    });

    // A busy page starts and paints a motion late: the exit is then over later than its style says.
    test("an exit that runs behind is not cut short", async ({ page }) => {
      await openScenario(page, "menu", adapter);
      await trigger(page).click();
      await expect(content(page)).toHaveAttribute("data-state", "open");
      await expect(content(page)).toHaveCSS("opacity", "1");
      const exit = await watchExit(content(page));
      await duringExit(
        content(page),
        () => page.keyboard.press("Escape"),
        (el) => el.getAnimations().forEach((motion) => motion.updatePlaybackRate(0.5)),
      );
      await expect(content(page)).toBeHidden();
      expect(await exit()).toEqual(PLAYED_OUT);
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

/** An element's box, failing the test when it has none. */
async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("the element has no box");
  return box;
}

for (const adapter of ["react", "vue", "solid", "svelte"] as const) {
  test(`slider (${adapter}): the thumb sits on the track at the value`, async ({ page }) => {
    await openFixture(page, "slider", adapter);
    const slider = page.getByRole("slider").first();
    const track = page.locator('[data-slot="slider-track"]').first();
    const thumb = page.locator('[data-slot="slider-thumb"]').first();
    const percent = Number(await slider.inputValue());
    const t = await boxOf(track);
    const center = await centerOf(thumb);
    expect(Math.abs(center.x - (t.x + (t.width * percent) / 100))).toBeLessThan(2);
    expect(Math.abs(center.y - (t.y + t.height / 2))).toBeLessThan(2);

    await slider.focus();
    await page.keyboard.press("End");
    await expect.poll(async () => Math.round((await centerOf(thumb)).x)).toBe(Math.round(t.x + t.width));
  });
}

test("otp input (react): the six boxes and the separator sit on one row", async ({ page }) => {
  await openFixture(page, "otp-input", "react");
  const tops = await page.locator('[data-slot="otp-input-slot"]').evaluateAll((cells) =>
    cells.map((cell) => Math.round(cell.getBoundingClientRect().top)),
  );
  expect(tops).toHaveLength(6);
  expect(new Set(tops).size).toBe(1);
  const lefts = await page.locator('[data-slot="otp-input-slot"]').evaluateAll((cells) =>
    cells.map((cell) => cell.getBoundingClientRect().left),
  );
  expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
  await page.locator('[data-slot="otp-input-slot"]').first().click({ force: true });
  await page.keyboard.type("71");
  await expect(page.locator('[data-slot="otp-input-slot"]').nth(0)).toHaveText("7");
  await expect(page.locator('[data-slot="otp-input-slot"]').nth(1)).toHaveText("1");
  await expect(page.getByRole("textbox", { name: "Verification code" })).toHaveValue("71");
});

test("carousel (vue): shows the first slide and pages with Next", async ({ page }) => {
  await openFixture(page, "carousel", "vue");
  const slides = page.locator('[data-slot="carousel-item"]');
  await expect(slides).toHaveCount(4);
  await expect(slides.first()).toBeInViewport();
  const next = page.getByRole("button", { name: "Next slide" });
  await expect(next).toBeEnabled();
  await next.click();
  await expect(page.locator("[data-log]")).toHaveText("slide 2 of 4");
  await expect(slides.nth(1)).toHaveAttribute("data-active", "");
});

for (const adapter of ["react", "vue", "svelte"] as const) {
  test(`calendar (${adapter}): seven day columns under a heading with month buttons`, async ({ page }) => {
    await openFixture(page, "calendar", adapter);
    await expect(page.locator('[data-slot="calendar-heading"]')).toHaveText("October 2026");
    await expect(page.getByRole("button", { name: /previous/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /next/i })).toBeVisible();
    const firstWeek = page.locator('[data-slot="calendar-week"]').first().locator('[data-slot="calendar-day"]');
    const tops = await firstWeek.evaluateAll((days) => days.map((day) => Math.round(day.getBoundingClientRect().top)));
    expect(tops).toHaveLength(7);
    expect(new Set(tops).size).toBe(1);
  });
}

test("radio (svelte): the checked radio draws its dot", async ({ page }) => {
  await openFixture(page, "radio", "svelte");
  const checked = page.locator('[role="radio"][aria-checked="true"]');
  await expect(checked).toHaveCount(1);
  expect(await checked.evaluate((radio) => getComputedStyle(radio).backgroundImage)).toContain("radial-gradient");
  const unchecked = page.locator('[role="radio"][aria-checked="false"]').first();
  expect(await unchecked.evaluate((radio) => getComputedStyle(radio).backgroundImage)).toBe("none");
});

const FIELD_CONTROLS = [
  ["listbox", "listbox", "Email me about"],
  ["number-input", "textbox", "Quantity"],
  ["otp-input", "group", "Verification code"],
  ["radio", "radiogroup", "Shipping speed"],
  ["segmented-control", "radiogroup", "View"],
  ["slider", "slider", "Volume"],
  ["textarea", "textbox", "Message"],
] as const;

for (const adapter of ADAPTERS) {
  test(`field controls (${adapter}): each control inside a Field is named by the field's label`, async ({ page }) => {
    for (const [fixture, groupRole, name] of FIELD_CONTROLS) {
      // React's one-time code is one text field under the slots.
      const role = adapter === "react" && fixture === "otp-input" ? "textbox" : groupRole;
      await openFixture(page, fixture, adapter);
      await expect(page.locator('[data-slot="field"]').getByRole(role, { name, exact: true })).toHaveCount(1);
    }
  });
}

test("number input (vue): the step buttons show a sign and step the value", async ({ page }) => {
  await openFixture(page, "number-input", "vue");
  const increase = page.getByRole("button", { name: "Increase" });
  expect(await increase.evaluate((button) => getComputedStyle(button, "::before").content)).toBe('"+"');
  const box = await boxOf(increase);
  expect(box.width).toBeGreaterThan(0);
  await increase.click();
  await expect(page.getByRole("textbox", { name: "Quantity" })).toHaveValue("2");
});

test("rating (react): the stars up to the value are painted", async ({ page }) => {
  await openFixture(page, "rating", "react");
  const fills = await page.locator('[data-slot="rating-item"]').evaluateAll((stars) =>
    stars.map((star) => getComputedStyle(star).getPropertyValue("--rating-fill").trim()),
  );
  expect(fills).toEqual(["1", "1", "1", "0", "0"]);
  const before = await page
    .locator('[data-slot="rating-item"]')
    .first()
    .evaluate((star) => getComputedStyle(star, "::before").width);
  expect(before).toBe("24px");
});
