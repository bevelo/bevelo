import { expect, test } from "playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { docsDevUrl } from "../playwright.config";

/**
 * What only a browser can answer about the docs site.
 *
 * The unit suites render components in jsdom, which has no layout and no module
 * graph: it cannot tell whether a route's prerendered HTML is readable before
 * JavaScript runs, whether a real click toggles a real checkbox, or whether an
 * edit to a component keeps state. These tests run the built site (a preview
 * server on dist/) and check exactly those things.
 */

test.describe("docs: a component page", () => {
  test("loads with its title and its live examples", async ({ page }) => {
    await page.goto("/components/button");

    // The prerendered document's title, then the page's own heading.
    await expect(page).toHaveTitle("Button · ui-kit docs");
    await expect(page.locator("h1")).toContainText("Button");
    await expect(page.locator(".tag")).toHaveText("button");

    // Every example on the page is mounted for real (main.tsx mounts each one),
    // so a section and the stage inside it exist per example.
    const examples = page.locator(".example");
    expect(await examples.count()).toBeGreaterThanOrEqual(5);
    await expect(page.locator("#button-basic")).toBeVisible();
    await expect(page.locator("#button-basic .stage button").first()).toBeVisible();

    // The page's own controls: the filterable sidebar and the search field.
    await expect(page.locator(".search-wrap input.search")).toBeVisible();
    await expect(page.locator(".theme-toggle")).toBeVisible();
  });

  test("toggles a checkbox example on click", async ({ page }) => {
    await page.goto("/components/checkbox");
    await expect(page.locator("#checkbox-basic")).toBeVisible();

    // The kit's checkbox is a real input inside a label; the example logs the
    // value the component reported, which is the part a static snapshot cannot
    // show and jsdom can only fake.
    const label = page.locator("#checkbox-basic label");
    const input = page.locator("#checkbox-basic input[type=checkbox]");
    const log = page.locator('#checkbox-basic [data-log="true"]');

    await expect(input).toBeChecked();
    await expect(log).toHaveText("Last reported: checked");

    await label.click();

    await expect(input).not.toBeChecked();
    await expect(label).toHaveAttribute("data-state", "unchecked");
    await expect(log).toHaveText("Last reported: unchecked");

    await label.click();

    await expect(input).toBeChecked();
    await expect(log).toHaveText("Last reported: checked");
  });
});

test.describe("docs: search and theme", () => {
  test("search finds Slider and ranks the sidebar to it", async ({ page }) => {
    await page.goto("/");
    const search = page.locator(".search-wrap input.search");
    await search.fill("slider");

    // A hit for the Slider page, with its legacy hash URL. (Clicking a hit is not
    // asserted: that path goes through router.resolve() in main.tsx and lands back
    // on "/" - see the report; the sidebar below is the route that works.)
    const results = page.locator(".search-results .search-hit");
    await expect(results.first()).toBeVisible();
    const hit = results.filter({ hasText: "Slider" }).first();
    await expect(hit).toBeVisible();
    await expect(hit).toHaveAttribute("href", "#slider");

    // The sidebar is ordered by the same ranked results, so the best match is the
    // first entry there too, and a component that does not match is gone.
    const sidebar = page.locator("aside nav");
    await expect(sidebar.getByRole("link", { name: "Slider" })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Button" })).toHaveCount(0);

    await sidebar.getByRole("link", { name: "Slider" }).click();
    await expect(page).toHaveURL(/\/components\/slider$/);
    await expect(page.locator("main h1")).toContainText("Slider");
  });

  test("the theme toggle flips data-theme and remembers it", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    const toggle = page.locator(".theme-toggle");

    // The default is "system": the attribute is present even when following the OS,
    // because the stylesheet treats "no preference" as a real value.
    await expect(html).toHaveAttribute("data-theme", "system");
    await expect(toggle).toHaveAttribute("data-theme-state", "system");

    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("data-theme-state", "light");
    expect(await page.evaluate(() => window.localStorage.getItem("ui-kit-theme"))).toBe("light");

    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => window.localStorage.getItem("ui-kit-theme"))).toBe("dark");

    // The cycle is three states: dark goes back to system, not to light.
    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "system");
  });
});

test.describe("docs: without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a component page is readable static HTML", async ({ page }) => {
    const response = await page.goto("/components/button");
    expect(response?.status()).toBe(200);

    // Same title, heading and examples as with JavaScript: the build prerenders
    // every route (apps/docs/scripts/prerender-pages.mjs), so a reader with no
    // JavaScript gets the content, not an empty #root.
    await expect(page).toHaveTitle("Button · ui-kit docs");
    await expect(page.locator("h1")).toContainText("Button");
    await expect(page.locator(".tag")).toHaveText("button");
    expect(await page.locator(".example").count()).toBeGreaterThanOrEqual(5);
    await expect(page.locator("#button-basic .stage button").first()).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await expect(page.locator(".theme-toggle")).toBeVisible();

    // The checkbox example's control is in the markup too; there is simply nothing
    // listening to it, which is the difference this test is describing.
    await page.goto("/components/checkbox");
    await expect(page.locator("#checkbox-basic input[type=checkbox]")).toBeChecked();
  });
});

test.describe("docs: fast refresh", () => {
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
