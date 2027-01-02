import type { Locator, Page } from "playwright/test";
import { ENGINE_FRAMEWORKS, expect, openScenario, stateText, test } from "./support";

/**
 * The virtualizer through each framework's binding (useVirtualizer / createVirtualItems),
 * in a real scroller with real row heights: the window, scrollToIndex alignment, re-measure
 * of rows the estimate got wrong, a sticky header, and the chat cases (prepend keeps the
 * reader's place, growth at the bottom follows only a reader who is at the bottom).
 */

const HEADER = 32;

interface RowBox {
  readonly key: string;
  readonly index: number;
  readonly top: number;
  readonly height: number;
}

/** Every rendered row's box, relative to the scroller's content box. */
const rowsOf = (scroller: Locator): Promise<RowBox[]> =>
  scroller.evaluate((el) => {
    const origin = el.getBoundingClientRect().top + el.clientTop;
    return [...el.querySelectorAll<HTMLElement>("[data-key]")].map((row) => {
      const box = row.getBoundingClientRect();
      return { key: row.dataset["key"] ?? "", index: Number(row.dataset["index"] ?? -1), top: box.top - origin, height: box.height };
    });
  });

/** The scroller's offset once two frames in a row report the same one. */
async function restingScrollTop(scroller: Locator): Promise<number> {
  let previous = -1;
  await expect
    .poll(async () => {
      const now = await scroller.evaluate((el) => new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(el.scrollTop)))));
      const still = now === previous;
      previous = now;
      return still;
    })
    .toBe(true);
  return previous;
}

const atBottom = (scroller: Locator): Promise<boolean> => scroller.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop <= 2);

/** Consecutive rendered rows touch: each starts where the one before it ends. */
function expectContiguous(rows: readonly RowBox[]): void {
  const sorted = rows.filter((row) => row.index > 0).sort((a, b) => a.index - b.index);
  for (let at = 1; at < sorted.length; at += 1) {
    const before = sorted[at - 1]!;
    const row = sorted[at]!;
    if (row.index !== before.index + 1) continue;
    expect(Math.abs(row.top - (before.top + before.height)), `${row.key} starts where ${before.key} ends`).toBeLessThanOrEqual(1);
  }
}

async function scrollerOf(page: Page): Promise<Locator> {
  const scroller = page.locator("[data-scroller]");
  await expect(scroller.locator('[data-key="header"]')).toBeVisible();
  // Keyboard input that depends on end geometry must wait for the first render,
  // its refs and their initial ResizeObserver reports.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const frame = (left: number): void => {
          if (left === 0) resolve();
          else requestAnimationFrame(() => frame(left - 1));
        };
        frame(3);
      }),
  );
  return scroller;
}

for (const framework of ENGINE_FRAMEWORKS) {
  test.describe(`virtual list (${framework})`, () => {
    test.beforeEach(async ({ page }) => {
      await openScenario(page, "virtual", framework);
    });

    test("renders a window of 10,001 rows, reaches the last row and comes back", async ({ page }) => {
      const scroller = await scrollerOf(page);
      // The first frame fills the 360px viewport, and only it plus overscan.
      await expect.poll(async () => (await rowsOf(scroller)).length).toBeGreaterThanOrEqual(8);
      expect((await rowsOf(scroller)).length).toBeLessThan(40);
      expect(await scroller.evaluate((el) => el.scrollHeight)).toBeGreaterThan(300_000);

      await scroller.focus();
      const last = scroller.locator('[data-key="row-10000"]');
      await expect(async () => {
        await page.keyboard.press("End");
        await expect(last).toBeInViewport({ ratio: 1, timeout: 1_000 });
      }).toPass();
      expect((await rowsOf(scroller)).length).toBeLessThan(40);
      // The rows the jump rendered report their first sizes a frame after it: the view
      // keeps to the end as they replace the estimate.
      await expect.poll(() => atBottom(scroller)).toBe(true);
      await expect(async () => expectContiguous(await rowsOf(scroller))).toPass({ timeout: 5_000 });

      await expect(async () => {
        await page.keyboard.press("Home");
        await expect(scroller.locator('[data-key="row-1"]')).toBeInViewport({ timeout: 1_000 });
      }).toPass();
      await expect(scroller.locator('[data-key="row-10000"]')).toHaveCount(0);
    });

    test("scrollToIndex aligns the row at the start (clear of the sticky header), center and end", async ({ page }) => {
      const scroller = await scrollerOf(page);
      const geometry = async () => {
        const rows = await rowsOf(scroller);
        const row = rows.find((entry) => entry.key === "row-5000");
        const view = await scroller.evaluate((el) => el.clientHeight);
        return row === undefined ? null : { top: Math.round(row.top), center: Math.round(row.top + row.height / 2), bottom: Math.round(row.top + row.height), view };
      };
      await page.locator('[data-scroll-to="5000"][data-align="start"]').click();
      await expect.poll(async () => (await geometry())?.top).toBe(HEADER);
      await page.locator('[data-scroll-to="5000"][data-align="center"]').click();
      await expect.poll(async () => {
        const g = await geometry();
        // The middle of the part the sticky header does not cover.
        return g === null ? null : Math.abs(g.center - (HEADER + g.view) / 2) <= 1;
      }).toBe(true);
      await page.locator('[data-scroll-to="5000"][data-align="end"]').click();
      await expect.poll(async () => {
        const g = await geometry();
        return g === null ? null : g.bottom - g.view;
      }).toBe(0);
    });

    test("re-measures rows the estimate got wrong and a row that grows", async ({ page }) => {
      const scroller = await scrollerOf(page);
      await expect.poll(async () => (await rowsOf(scroller)).length).toBeGreaterThanOrEqual(8);
      await expect(async () => expectContiguous(await rowsOf(scroller))).toPass({ timeout: 5_000 });
      // Four real heights (28, 40, 56, 72) against an estimate of 40.
      const heights = new Set((await rowsOf(scroller)).filter((row) => row.index > 0).map((row) => Math.round(row.height)));
      expect([...heights].sort((a, b) => a - b)).toEqual([28, 40, 56, 72]);

      await page.locator('[data-action="grow"]').click();
      await expect.poll(async () => {
        const rows = await rowsOf(scroller);
        const two = rows.find((row) => row.key === "row-2");
        const three = rows.find((row) => row.key === "row-3");
        return two === undefined || three === undefined ? null : Math.round(three.top - (two.top + two.height));
      }).toBe(0);
      expect(Math.round((await rowsOf(scroller)).find((row) => row.key === "row-2")?.height ?? 0)).toBe(160);

      await page.locator('[data-scroll-to="5000"][data-align="center"]').click();
      await expect(scroller.locator('[data-key="row-5000"]')).toBeInViewport();
      await restingScrollTop(scroller);
      await expect(async () => expectContiguous(await rowsOf(scroller))).toPass({ timeout: 5_000 });
    });

    test("keeps the sticky header rendered and pinned far from the top", async ({ page }) => {
      const scroller = await scrollerOf(page);
      await page.locator('[data-scroll-to="5000"][data-align="start"]').click();
      await expect(scroller.locator('[data-key="row-5000"]')).toBeInViewport();
      await expect(scroller.locator('[data-key="row-1"]')).toHaveCount(0);
      const header = (await rowsOf(scroller)).find((row) => row.key === "header");
      expect(header?.top).toBe(0);
      await expect(scroller.locator('[data-key="header"]')).toBeInViewport({ ratio: 1 });
    });
  });

  test.describe(`virtual chat (${framework})`, () => {
    test.beforeEach(async ({ page }) => {
      await openScenario(page, "chat", framework);
      await expect(page.locator('[data-scroller] [data-key="m-239"]')).toBeVisible();
    });

    test("starts at the newest message", async ({ page }) => {
      const scroller = page.locator("[data-scroller]");
      await expect.poll(() => atBottom(scroller)).toBe(true);
      await expect(scroller.locator('[data-key="m-239"]')).toBeInViewport({ ratio: 1 });
    });

    test("prepending history keeps the visible message where it was", async ({ page }) => {
      const scroller = page.locator("[data-scroller]");
      await expect.poll(() => atBottom(scroller)).toBe(true);
      const box = await scroller.boundingBox();
      if (box === null) throw new Error("the chat has no box");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, -500);
      await restingScrollTop(scroller);
      const anchor = (await rowsOf(scroller)).filter((row) => row.top >= 0).sort((a, b) => a.top - b.top)[0];
      if (anchor === undefined) throw new Error("no message is in view");

      await page.locator('[data-action="older"]').click();
      await expect(stateText(page)).toHaveText("70");
      await expect.poll(async () => {
        const now = (await rowsOf(scroller)).find((row) => row.key === anchor.key);
        return now === undefined ? null : Math.round(now.top - anchor.top);
      }).toBe(0);
      expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(30 * 40);
    });

    test("growth follows a reader at the bottom and leaves one who scrolled up", async ({ page }) => {
      const scroller = page.locator("[data-scroller]");
      await expect.poll(() => atBottom(scroller)).toBe(true);
      await page.locator('[data-action="grow"]').click();
      await expect.poll(() => atBottom(scroller)).toBe(true);
      await page.locator('[data-action="append"]').click();
      await expect(stateText(page)).toHaveText("41");
      await expect(scroller.locator('[data-key="m-240"]')).toBeInViewport({ ratio: 1 });
      await expect.poll(() => atBottom(scroller)).toBe(true);

      const box = await scroller.boundingBox();
      if (box === null) throw new Error("the chat has no box");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, -300);
      const resting = await restingScrollTop(scroller);
      await page.locator('[data-action="append"]').click();
      await expect(stateText(page)).toHaveText("42");
      await page.locator('[data-action="grow"]').click();
      expect(await restingScrollTop(scroller)).toBe(resting);
      expect(await atBottom(scroller)).toBe(false);
    });
  });
}

test.describe("virtual list below a header (react)", () => {
  test.beforeEach(async ({ page }) => {
    await openScenario(page, "virtual-below-header", "react");
    await expect(page.locator('[data-scroller] [data-key="row-0"]')).toBeVisible();
  });

  for (const at of [0, 60]) {
    test(`a row added on top leaves the header in view at offset ${String(at)}`, async ({ page }) => {
      const scroller = page.locator("[data-scroller]");
      await scroller.evaluate((el, top) => el.scrollTo(0, top), at);
      expect(await restingScrollTop(scroller)).toBe(at);
      await page.locator('[data-action="prepend"]').click();
      await expect(stateText(page)).toHaveText("201");
      await expect(scroller.locator('[data-key="new-200"]')).toBeInViewport({ ratio: 1 });
      expect(await restingScrollTop(scroller)).toBe(at);
      await expect(scroller.locator("[data-page-header]")).toBeInViewport();
    });
  }

  test("a row added on top keeps the visible rows still once the header is scrolled past", async ({ page }) => {
    const scroller = page.locator("[data-scroller]");
    await scroller.evaluate((el) => el.scrollTo(0, 1000));
    expect(await restingScrollTop(scroller)).toBe(1000);
    const topOf = async () => (await rowsOf(scroller)).find((row) => row.key === "row-18")?.top;
    const before = await topOf();
    expect(before).toBeDefined();
    await page.locator('[data-action="prepend"]').click();
    await expect(stateText(page)).toHaveText("201");
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(1054);
    expect(await topOf()).toBe(before);
  });
});
