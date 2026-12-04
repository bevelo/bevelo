import type { Page } from "playwright/test";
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

for (const framework of ENGINE_FRAMEWORKS) {
  test.describe(`presence (${framework})`, () => {
    test("stays mounted through its CSS exit, then unmounts", async ({ page }) => {
      await openScenario(page, "presence", framework);
      const panel = page.locator("[data-panel]");
      await expect(panel).toHaveCount(0);
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveAttribute("data-state", "entering");
      await expect(panel).toHaveAttribute("data-state", "open");
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveAttribute("data-state", "exiting");
      expect(await panel.evaluate((el) => el.getAnimations().length)).toBeGreaterThan(0);
      await expect(panel).toHaveCount(0);
    });

    test("reopening during the exit cancels it and keeps the same element", async ({ page }) => {
      await openScenario(page, "presence", framework);
      const panel = page.locator("[data-panel]");
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveAttribute("data-state", "open");
      await page.locator('[data-action="toggle"]').click();
      await expect(panel).toHaveAttribute("data-state", "exiting");
      const element = await panel.elementHandle();
      await page.locator('[data-action="toggle"]').click();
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
      await page.locator('[data-action="swap"]').click();
      await expect.poll(async () => {
        const members = await membersOf(page);
        const b = members.find((m) => m.key === "b");
        const d = members.find((m) => m.key === "d");
        return b?.state === "exiting" && (d?.state === "entering" || d?.state === "open") && b.position !== "absolute";
      }).toBe(true);
      await expect.poll(async () => (await membersOf(page)).map((m) => m.key + ":" + m.state).join(" ")).toBe("a:open d:open c:open");
    });

    test("group wait: the newcomer is held until the leaver's exit settles", async ({ page }) => {
      await openScenario(page, "presence", framework, "&mode=wait");
      await expect.poll(async () => (await membersOf(page)).length).toBe(3);
      await page.locator('[data-action="swap"]').click();
      await expect.poll(async () => (await membersOf(page)).find((m) => m.key === "b")?.state).toBe("exiting");
      const during = await membersOf(page);
      const held = during.find((m) => m.key === "d");
      expect(held === undefined || held.state === "closed", `d while b exits: ${JSON.stringify(held)}`).toBe(true);
      await expect.poll(async () => (await membersOf(page)).find((m) => m.key === "d")?.state).toBe("entering");
      expect((await membersOf(page)).some((m) => m.key === "b")).toBe(false);
      await expect.poll(async () => (await membersOf(page)).map((m) => m.key + ":" + m.state).join(" ")).toBe("a:open d:open c:open");
    });

    test("group popLayout: the leaver leaves the flow at once so its siblings reflow", async ({ page }) => {
      await openScenario(page, "presence", framework, "&mode=popLayout");
      await expect.poll(async () => (await membersOf(page)).length).toBe(3);
      await page.locator('[data-action="swap"]').click();
      await expect.poll(async () => {
        const members = await membersOf(page);
        const b = members.find((m) => m.key === "b");
        const c = members.find((m) => m.key === "c");
        // a, d and c stack 40px apart with b out of the flow.
        return b?.state === "exiting" && b.position === "absolute" && c?.top === 80;
      }).toBe(true);
      await expect.poll(async () => (await membersOf(page)).map((m) => m.key).join(" ")).toBe("a d c");
    });
  });
}
