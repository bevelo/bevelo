import { expect, test } from "playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { docsDevUrl } from "../playwright.config";

/**
 * The one browser property the Vite docs app (apps/docs) still owns.
 *
 * Its pages are no longer the docs site - apps/docs-next is (docs/README.md) -
 * but the app stays as a preview/test surface because it is the only place in the
 * repo with Vite's Fast Refresh over an editable source file. A production build
 * has no HMR runtime, so this runs against the dev server, on its own port.
 *
 * The test proves the difference instead of assuming it: it types into two pieces
 * of state owned by different components, sets a window sentinel, edits a source
 * file so a visible heading changes, and asserts that the heading updated in place
 * while both inputs kept their values and the sentinel survived. A full reload
 * would drop all three.
 *
 * Everything a reader sees is asserted against the fumadocs app in
 * tests/docs.spec.ts and tests/docs-next.spec.ts.
 */

test.describe("docs-vite: fast refresh", () => {
  // A dev server, not a build: a preview has no HMR runtime.
  test.use({ baseURL: docsDevUrl });

  test("editing a component keeps typed state and does not reload", async ({ page }) => {
    const file = fileURLToPath(new URL("../../apps/docs/src/pages/Sink.tsx", import.meta.url));
    const original = readFileSync(file, "utf8");
    const before = "Every family at once";
    const after = "Every family at once, refreshed";
    const edited = original.replace(before, after);
    // If the source drifts, fail before touching the file.
    expect(edited).not.toBe(original);

    const heading = page.locator(".sink-page .hero h1");
    await page.goto("/sink");
    await expect(heading).toHaveText(before);

    // Two pieces of state owned by different components: the docs app's search
    // query, and the sink's own tile filter. Both must survive the edit.
    await page.locator(".search-wrap input.search").fill("slider");
    await page.locator(".sink-filter input[type=search]").fill("checkbox");

    // A full reload would drop this sentinel.
    await page.evaluate(() => {
      (window as unknown as { __noReload?: string }).__noReload = "kept";
    });

    try {
      writeFileSync(file, edited);
      // The visible half of the edit landing: the page re-rendered in place.
      await expect(heading).toHaveText(after, { timeout: 20_000 });
      // The state half: the edit was applied without remounting the app.
      await expect(page.locator(".search-wrap input.search")).toHaveValue("slider");
      await expect(page.locator(".sink-filter input[type=search]")).toHaveValue("checkbox");
      expect(
        await page.evaluate(
          () => (window as unknown as { __noReload?: string }).__noReload,
        ),
      ).toBe("kept");
    } finally {
      // Put the source back, so a failed assertion does not leave the working tree
      // edited and the next run does not start against the marker text.
      writeFileSync(file, original);
    }

    // The restore is itself an update; waiting for it proves the page is in step
    // with the file when the test ends.
    await expect(heading).toHaveText(before, { timeout: 20_000 });
  });
});
