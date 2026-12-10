import { test as base, expect } from "playwright/test";
import type { Locator, Page } from "playwright/test";

export { expect };

/** The suite's test: every page error a fixture throws fails the test that saw it. */
export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await use(errors);
      expect(errors, "uncaught errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

/** The adapters with engine hooks (dnd, virtual, presence). The web adapter has none. */
export const ENGINE_FRAMEWORKS = ["react", "vue", "solid", "svelte"] as const;

/** Opens an e2e scenario page and waits for the fixture to mount. */
export async function openScenario(page: Page, scenario: string, framework: string, query = ""): Promise<void> {
  await page.goto(`/?e2e=${scenario}&framework=${framework}${query}`);
  await expect(page.locator("body")).toHaveAttribute("data-mounted", "", { timeout: 15_000 });
  await expect(page.locator("body")).not.toHaveAttribute("data-fixture-error", "");
}

/** Opens a generated example fixture (`?fixture=`) and waits for it to mount. */
export async function openFixture(page: Page, fixture: string, framework: string): Promise<void> {
  await page.goto(`/?fixture=${fixture}&framework=${framework}`);
  await expect(page.locator("body")).toHaveAttribute("data-mounted", "", { timeout: 15_000 });
}

/** The keys of a zone's items, in DOM order. */
export const keysOf = (zone: Locator): Promise<string[]> =>
  zone.locator(":scope > [data-key]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-key") ?? ""));

/** The text the fixture prints for its committed data. */
export const stateText = (page: Page): Locator => page.locator("output[data-state-text]");

/** The dnd live region; a repeated message carries a zero-width space, which this drops. */
export async function expectAnnounced(page: Page, text: string | RegExp): Promise<void> {
  await expect
    .poll(async () => ((await page.locator("[data-dnd-live]").textContent()) ?? "").replace(/​/g, ""))
    .toEqual(typeof text === "string" ? text : expect.stringMatching(text));
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export async function centerOf(locator: Locator): Promise<Point> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("the element has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Presses on `from`, travels to `to` in small real pointer moves, and leaves the button down. */
export async function press(page: Page, from: Locator | Point, to: Point, modifiers: readonly ("Alt" | "Shift")[] = []): Promise<void> {
  const start = "x" in from ? from : await centerOf(from);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const steps = Math.max(8, Math.ceil(Math.hypot(to.x - start.x, to.y - start.y) / 6));
  await page.mouse.move(to.x, to.y, { steps });
}

/** A whole pointer drag: press, travel, release. */
export async function drag(page: Page, from: Locator | Point, to: Point, modifiers: readonly ("Alt" | "Shift")[] = []): Promise<void> {
  await press(page, from, to, modifiers);
  await page.mouse.up();
  for (const key of modifiers) await page.keyboard.up(key);
}

/**
 * Nothing a drag wrote is left once it settles: no drag flags, no preview clone, no hidden
 * source, and no inline transform, translate, visibility or --bevelo-drag-* on any element
 * under `root`.
 */
export async function expectSettled(page: Page, root: Locator, allowed: readonly string[] = []): Promise<void> {
  await expect(page.locator("[data-drag-preview]")).toHaveCount(0);
  await expect(root.locator("[data-dragging], [data-drag-hidden], [data-drop-target], [data-drop-edge], [data-drag-over], [data-drag-operation]")).toHaveCount(0);
  await expect
    .poll(() =>
      root.evaluate((el, keep) =>
        [el, ...el.querySelectorAll<HTMLElement>("*")]
          .filter((node): node is HTMLElement => node instanceof HTMLElement)
          .flatMap((node) => {
            const style = node.style;
            const props = ["transform", "translate", "visibility", "transition", "z-index", "pointer-events"].filter(
              (name) => style.getPropertyValue(name) !== "" && !keep.includes(name + ": " + style.getPropertyValue(name)),
            );
            for (let index = 0; index < style.length; index += 1) {
              const name = style.item(index);
              if (name.startsWith("--bevelo-drag")) props.push(name);
            }
            return props.map((name) => (node.getAttribute("data-key") ?? node.getAttribute("data-id") ?? node.tagName) + " " + name);
          }),
        allowed,
      ),
    )
    .toEqual([]);
}

/** The element that has focus, by its own data-key or its item's. */
export const focusedKey = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.activeElement?.closest("[data-key]")?.getAttribute("data-key") ?? null);
