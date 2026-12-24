import type { Page } from "playwright/test";
import { PLAYED_OUT, duringExit, watchExit } from "../motion";
import { ENGINE_FRAMEWORKS, expect, openScenario, test } from "./support";

/**
 * Presence through each framework's binding (usePresence / createPresenceSignal and the
 * group variants), with CSS transitions the engine waits on: an element stays mounted
 * through its exit, a reopen reverses the exit, the group's modes order exits against
 * enters, and reduced motion leaves nothing to wait for.
 */

/** What each group member's element says, read in one go so the states belong to one moment. */
const membersOf = (page: Page): Promise<{ key: string; state: string | null; position: string; top: number }[]> =>
  page.locator("[data-group]").evaluate((list) =>
    [...list.querySelectorAll<HTMLElement>("[data-key]")].map((el) => ({
      key: el.dataset["key"] ?? "",
      state: el.getAttribute("data-state"),
      position: getComputedStyle(el).position,
      top: Math.round(el.getBoundingClientRect().top - list.getBoundingClientRect().top),
    })),
  );

type Moment = { key: string; state: string | null; position: string; top: number }[];

/**
 * Records every state of the group from now on, one entry per DOM change, so a phase as
 * short as an exit is seen however the test's polling is scheduled.
 */
async function recordGroup(page: Page): Promise<() => Promise<Moment[]>> {
  await page.locator("[data-group]").evaluate((list) => {
    const moments: Moment[] = [];
    const snap = (): void => {
      moments.push(
        [...list.querySelectorAll<HTMLElement>("[data-key]")].map((el) => ({
          key: el.dataset["key"] ?? "",
          state: el.getAttribute("data-state"),
          position: getComputedStyle(el).position,
          top: Math.round(el.getBoundingClientRect().top - list.getBoundingClientRect().top),
        })),
      );
    };
    new MutationObserver(snap).observe(list, { subtree: true, childList: true, attributes: true });
    (window as unknown as { __moments: Moment[] }).__moments = moments;
  });
  return () => page.evaluate(() => (window as unknown as { __moments: Moment[] }).__moments);
}

const stateOf = (moment: Moment, key: string): string | null | undefined => moment.find((entry) => entry.key === key)?.state;
const positionOf = (moment: Moment, key: string): string | undefined => moment.find((entry) => entry.key === key)?.position;

for (const framework of ENGINE_FRAMEWORKS) {
  test.describe(`presence (${framework})`, () => {
    test("stays mounted through its CSS exit, then unmounts", async ({ page }) => {
      await openScenario(page, "presence", framework);
      const panel = page.locator("[data-panel]");
      await expect(panel).toHaveCount(0);
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveAttribute("data-state", "entering");
      await expect(panel).toHaveAttribute("data-state", "open");
      await expect(panel).toHaveCSS("opacity", "1");
      const exit = await watchExit(panel, '[data-state="exiting"]');
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveCount(0);
      expect(await exit()).toEqual(PLAYED_OUT);
    });

    test("reopening during the exit cancels it and keeps the same element", async ({ page }) => {
      await openScenario(page, "presence", framework);
      const panel = page.locator("[data-panel]");
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveAttribute("data-state", "open");
      const element = await panel.elementHandle();
      await duringExit(
        panel,
        () => page.locator('[data-action="toggle"]').click(),
        () => document.querySelector<HTMLElement>('[data-action="toggle"]')!.click(),
        '[data-state="exiting"]',
      );
      await expect(panel).toHaveAttribute("data-state", "open");
      expect(await element?.evaluate((el) => el.isConnected)).toBe(true);
      await expect(panel).toHaveCSS("opacity", "1");
      await expect(panel).toHaveCount(1);
    });

    test("under reduced motion the exit has nothing to wait for", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openScenario(page, "presence", framework);
      const panel = page.locator("[data-panel]");
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveAttribute("data-state", "open");
      const started = Date.now();
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveCount(0);
      // The transition it skipped is 600ms long.
      expect(Date.now() - started).toBeLessThan(400);
    });

    test("group sync: the leaver exits in place while the newcomer enters", async ({ page }) => {
      await openScenario(page, "presence", framework);
      await expect.poll(async () => (await membersOf(page)).map((m) => m.key + ":" + m.state).join(" ")).toBe("a:open b:open c:open");
      const moments = await recordGroup(page);
      await page.locator('[data-action="swap"]').click();
      await expect.poll(async () => (await membersOf(page)).map((m) => m.key + ":" + m.state).join(" ")).toBe("a:open d:open c:open");
      const seen = await moments();
      expect(seen.some((m) => stateOf(m, "b") === "exiting" && ["entering", "open"].includes(stateOf(m, "d") ?? "") && positionOf(m, "b") !== "absolute")).toBe(true);
    });

    test("group wait: the newcomer is held until the leaver's exit settles", async ({ page }) => {
      await openScenario(page, "presence", framework, "&mode=wait");
      await expect.poll(async () => (await membersOf(page)).length).toBe(3);
      const moments = await recordGroup(page);
      await page.locator('[data-action="swap"]').click();
      await expect.poll(async () => (await membersOf(page)).map((m) => m.key + ":" + m.state).join(" ")).toBe("a:open d:open c:open");
      const seen = await moments();
      const exiting = seen.filter((m) => stateOf(m, "b") === "exiting");
      expect(exiting.length).toBeGreaterThan(0);
      // While b exits, d is either not rendered or held closed.
      for (const moment of exiting) expect([undefined, "closed"]).toContain(stateOf(moment, "d"));
      expect(seen.some((m) => stateOf(m, "b") === undefined && stateOf(m, "d") === "entering")).toBe(true);
    });

    test("group popLayout: the leaver leaves the flow at once so its siblings reflow", async ({ page }) => {
      await openScenario(page, "presence", framework, "&mode=popLayout");
      await expect.poll(async () => (await membersOf(page)).length).toBe(3);
      const moments = await recordGroup(page);
      await page.locator('[data-action="swap"]').click();
      await expect.poll(async () => (await membersOf(page)).map((m) => m.key).join(" ")).toBe("a d c");
      const seen = await moments();
      // a, d and c stack 40px apart while b, out of the flow, still exits.
      expect(seen.some((m) => stateOf(m, "b") === "exiting" && positionOf(m, "b") === "absolute" && m.find((e) => e.key === "c")?.top === 80)).toBe(true);
    });
  });
}
