import { expect, test } from "playwright/test";

/**
 * The docs site, read the way a reader meets it.
 *
 * apps/docs is the docs site (apps/docs/README.md): TanStack Start + fumadocs,
 * one server-rendered page per route. The sibling docs-app.spec.ts covers the
 * same app's framework tabs, route handlers and theme; this file covers what makes
 * it a documentation site rather than a component gallery - the server-rendered
 * document a reader gets before any JavaScript, the four API reference pages that are
 * generated from source (tokens, the data-attribute contract, the web-elements
 * adapter, and the changelog), the sidebar that points at them, and the search
 * index.
 *
 * Everything asserted here exists only in a browser: the rendered HTML, layout,
 * and a real search request. The unit suites render in jsdom, which has neither.
 */

/** The docs page's own heading, not a heading in the table of contents. */
function pageHeading(page: import("playwright/test").Page) {
  return page.locator("main article h1").first();
}

/** The docs sidebar, not the page's table of contents. */
function sidebar(page: import("playwright/test").Page) {
  return page.locator('nav[aria-label="Docs"]');
}

test.describe("docs: without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a component page is a readable server-rendered document", async ({ page }) => {
    // The shared URL redirects to React's section, the canonical component page.
    const response = await page.goto("/docs/components/button");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/docs\/react\/components\/button$/);

    // The route's own head() and heading come from the server, not from a client
    // render: the document is what a crawler or a reader without JavaScript gets.
    await expect(page).toHaveTitle("Button · Bevelo");
    await expect(pageHeading(page)).toContainText("Button");

    // The page is the component's whole variant list, each variant a figure with
    // its Preview/Code tabs and its example's server-rendered markup. The live
    // mount is the only thing that needs script; the prerendered HTML is what a
    // reader without JavaScript gets.
    const figures = page.locator("main article figure[data-component]");
    expect(await figures.count()).toBe(8);
    await expect(figures.first().locator("[data-example]").first()).toHaveAttribute(
      "data-example",
      "button/basic",
    );
    await expect(figures.first().locator("[data-example-content] button").first()).toContainText("Button");

    // The site chrome is server-rendered too: the sidebar with its links, and the
    // theme button a reader can use as soon as hydration runs.
    await expect(sidebar(page)).toBeVisible();
    // Five frameworks each have a Button page; the sidebar's own entry for this
    // one is the React section's.
    await expect(sidebar(page).locator('a[href="/docs/react/components/button"]')).toBeVisible();
    await expect(page.getByRole("group", { name: "Theme" })).toBeVisible();
  });
});

test.describe("docs: the API reference pages", () => {
  test("tokens: every token file declaration, with both halves of each pair", async ({ page }) => {
    await page.goto("/docs/tokens");
    await expect(page).toHaveTitle("Tokens · Bevelo");
    await expect(pageHeading(page)).toContainText("Tokens");

    // The table is generated from packages/styles/src/tokens.css, so the count
    // is the file's count (80 base tokens) and a swatch is painted for every
    // colour half rather than described in prose.
    const swatches = page.locator(".docs-swatch");
    expect(await swatches.count()).toBeGreaterThan(90);

    // One row per declaration, with the light and dark halves resolved out of
    // light-dark() - the page can only show these by reading the source.
    const ink = page.locator("tr", { hasText: "--ui-color-ink" }).first();
    await expect(ink.locator("code")).toHaveCount(3);
    await expect(ink).toContainText("#171717");
    await expect(ink).toContainText("#dedcd7");
    expect(await ink.locator(".docs-swatch").count()).toBe(2);

    // The families are the page's sections and its jump nav.
    await expect(page.locator(".docs-families a")).toHaveCount(9);
    await expect(page.locator("h2", { hasText: "Motion" })).toBeVisible();
  });

  test("data attributes: families, the generated parts table, and per-component rows", async ({ page }) => {
    await page.goto("/docs/data-attributes");
    await expect(page).toHaveTitle("Data attributes · Bevelo");
    await expect(pageHeading(page)).toContainText("Data attributes");

    // A family section lists the attributes it groups and what each says.
    await expect(page.locator("h2", { hasText: "State" })).toBeVisible();
    await expect(page.locator("tr", { hasText: "data-state" }).first()).toBeVisible();

    // The parts table is derived from the data-part markers in the component
    // sources: a component that names parts appears, one that names none does not.
    const parts = page.locator("#part-names");
    await expect(parts).toBeVisible();
    // Match the component cell, not any cell: "slider" is also a colour-picker part.
    const slider = parts
      .locator("tbody tr")
      .filter({ has: page.locator("td:first-child code", { hasText: /^slider$/ }) });
    for (const part of ["track", "fill", "thumb"]) {
      await expect(slider.locator("code", { hasText: part }).first()).toBeVisible();
    }
    // A component with no data-part marker has no row, rather than an empty one.
    await expect(parts.locator("td:first-child code", { hasText: /^popover$/ })).toHaveCount(0);

    // Every component's attribute list is on the page too, which is the table a
    // stylesheet author searches: dialog's state and modality hooks are its own.
    // (Scoped to the component cell: "dialog" is a substring of alert-dialog too.)
    const dialog = page
      .locator("#per-component tr")
      .filter({ has: page.locator("td:first-child code", { hasText: /^dialog$/ }) });
    await expect(dialog).toContainText("data-state");
    await expect(dialog).toContainText("aria-modal");
  });

  test("web elements: the adapter's contract and a tag per component", async ({ page }) => {
    await page.goto("/docs/web-components/web-elements");
    await expect(page).toHaveTitle("Web elements · Bevelo");
    await expect(pageHeading(page)).toContainText("Web elements");

    // The contract rows are the adapter's own members, not a page's invention.
    await expect(page.locator("tr", { hasText: "defineElement(factory" })).toContainText("tag");
    // Attribute and property are two views of one value: the property-only
    // override is the precedence rule the markup sample below exercises.
    await expect(page.locator("tr", { hasText: "attribute and property" })).toContainText(
      "property-only override",
    );

    // One row per component: its tag, the props an attribute can express (named
    // in kebab case) and the ones that are property-only. The rows come from the
    // same prop schema a component page's API table uses.
    const button = page.locator("tr", { hasText: "<bevelo-button>" }).first();
    await expect(button).toContainText("bevelo-button");
    const dialog = page.locator("tr", { hasText: "<bevelo-dialog>" }).first();
    await expect(dialog).toContainText("bevelo-dialog");
    await expect(dialog).toContainText("onOpenChange");

    // The markup sample is the adapter's usage, from the page's own source.
    await expect(page.locator("pre")).toContainText('defineElement(button, { tag: "bevelo-button" })');
  });

  test("changelog: CHANGELOG.md rendered as a page, not a second copy", async ({ page }) => {
    await page.goto("/docs/changelog");
    await expect(page).toHaveTitle("Changelog · Bevelo");
    await expect(pageHeading(page)).toContainText("Changelog");

    // The file's own milestone headings are the page's headings (the file's h1 is
    // dropped, because the page's title is the h1).
    await expect(
      page.getByRole("heading", {
        name: "Working tree (uncommitted): server rendering, the agent surface, and three gates",
      }),
    ).toBeVisible();
    // Rendered as Markdown means list items and inline code, not the raw file.
    await expect(page.locator("main article li").first()).toContainText("Real SSR");
    await expect(page.locator("main article")).not.toContainText("title: Changelog");
  });
});

test.describe("docs: the sidebar and the search index", () => {
  test("the API reference pages are sidebar entries that navigate", async ({ page }) => {
    // Pages outside every section share the overview sidebar: the shared
    // folders and the top-level reference pages, without the framework trees.
    await page.goto("/docs/tokens");
    const nav = sidebar(page);
    for (const name of ["Tokens", "Data attributes"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await expect(nav.locator('a[href="/docs/changelog"]')).toBeVisible();
    await nav.getByRole("link", { name: "Tokens", exact: true }).click();
    await expect(page).toHaveURL(/\/docs\/tokens$/);
    await expect(pageHeading(page)).toContainText("Tokens");
    await expect(nav.getByRole("link", { name: "Tokens", exact: true })).toHaveAttribute("aria-current", "page");

    // Web elements is a framework page: it lives in the Web Components section's
    // own tree, which the sidebar shows once the reader is inside it.
    await page.goto("/docs/web-components/web-elements");
    await expect(
      sidebar(page).getByRole("link", { name: "Web elements", exact: true }),
    ).toBeVisible();
  });

  test("search finds a component page and a reference page", async ({ request }) => {
    // The index is built from the same source the pages render, so a page is
    // searchable as soon as it exists; this is the route the search dialog calls.
    const slider = await request.get("/api/search?query=slider");
    expect(slider.status()).toBe(200);
    const sliderHits: { url: string; content: string }[] = await slider.json();
    expect(sliderHits.some((hit) => hit.url === "/docs/react/components/slider")).toBe(true);

    const tokens = await request.get("/api/search?query=tokens");
    const tokenHits: { url: string }[] = await tokens.json();
    expect(tokenHits.some((hit) => hit.url === "/docs/tokens")).toBe(true);

    // The API reference pages are indexed from their own prose and descriptions, so
    // they are searchable the day they are added. The page's own name is the
    // query: "attribute" alone is too common a word to rank it in the top hits.
    const attributes = await request.get("/api/search?query=attributes");
    const attributeHits: { url: string }[] = await attributes.json();
    expect(attributeHits.some((hit) => hit.url.startsWith("/docs/data-attributes"))).toBe(true);
  });
});
