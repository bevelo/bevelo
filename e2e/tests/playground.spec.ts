import { expect, test } from "playwright/test";

/**
 * The playground is a fixture harness, against its built app.
 *
 * One page per example per framework, addressed by query string
 * (`/?fixture=button&framework=vue`), and an index that lists every fixture with
 * a link per framework that has one. Both are proved here by their effect on the
 * DOM: the index has to name the fixtures the example tree actually publishes,
 * and a fixture page has to mount the component - not an empty stage with a
 * spinner that never resolves.
 *
 * The suite covers React, Vue, Solid and Svelte, the frameworks the playground
 * has fixtures for; the playground has no web (custom element) column.
 */

/** Five fixtures, so a passing suite is not five mounts of the same component. */
const FIXTURES = ["button", "accordion", "dialog", "slider", "tabs"] as const;
const FRAMEWORKS = ["react", "vue", "solid", "svelte", "web"] as const;

/** A fixture the index lists, and the frameworks it has a link for. */
function fixtureHref(fixture: string, framework: string) {
  return `/?fixture=${fixture}&framework=${framework}`;
}

test.describe("playground: the index", () => {
  test("lists every fixture the example tree publishes", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Bevelo Playground");
    await expect(page.locator(".index h1")).toHaveText("Playground");

    // The index is generated from the example tree, so the assertions read the
    // summary it printed rather than a number a new port would invalidate: every
    // fixture it reports has a row, and every row has at least a React link.
    const summary = page.locator('.index-summary[data-fixture-count]');
    await expect(summary).toBeVisible();
    const fixtures = Number(await summary.getAttribute("data-fixture-count"));
    expect(fixtures).toBeGreaterThan(50);
    expect(await page.locator("tbody tr[data-fixture]").count()).toBe(fixtures);
    await expect(summary).toContainText(fixtures + " fixtures, " + fixtures + " react");

    await expect(page.locator("thead th")).toHaveText(["Fixture", "react", "vue", "solid", "svelte", "web"]);
    // One link per fixture per framework that has an example; React always does.
    const links = await page.locator("tbody a[data-framework]").count();
    expect(links).toBeGreaterThanOrEqual(fixtures);
    await expect(page.locator('tbody a[data-fixture="button"][data-framework="vue"]')).toHaveAttribute(
      "href",
      fixtureHref("button", "vue"),
    );
  });

  test("reports a framework it has no example for, instead of linking to a blank page", async ({
    page,
  }) => {
    await page.goto("/");
    // kbd has only React and web examples: its Vue, Solid and Svelte cells
    // say so, and only its React and web cells are links.
    const row = page.locator('tbody tr[data-fixture="kbd"]');
    await expect(row.locator("a")).toHaveCount(2);
    await expect(row.locator('a[data-framework="react"]')).toBeVisible();
    await expect(row.locator('a[data-framework="web"]')).toBeVisible();
    await expect(row.locator('td[data-framework="vue"][data-missing]')).toHaveText("—");
    await expect(row.locator('td[data-framework="solid"][data-missing]')).toHaveText("—");
    await expect(row.locator('td[data-framework="svelte"][data-missing]')).toHaveText("—");
  });
});

test.describe("playground: fixtures mount", () => {
  for (const fixture of FIXTURES) {
    for (const framework of FRAMEWORKS) {
      test(`${fixture} mounts in ${framework}`, async ({ page }) => {
        // A page error is a framework runtime failing in the fixture, which a
        // screenshot of a blank stage would not tell anyone about.
        const pageErrors: string[] = [];
        page.on("pageerror", (error) => pageErrors.push(error.message));

        await page.goto(fixtureHref(fixture, framework));

        // The harness sets data-mounted only after the fixture's mount() settles.
        await expect(page.locator("body")).toHaveAttribute("data-mounted", "", { timeout: 15_000 });
        await expect(page.locator("body")).not.toHaveAttribute("data-fixture-error", "");
        await expect(page.locator("html")).toHaveAttribute("data-view", "fixture");
        await expect(page.locator("html")).toHaveAttribute("data-fixture", fixture);
        await expect(page.locator("html")).toHaveAttribute("data-framework", framework);

        // The stage is the examples' style scope, and the example rendered into
        // it: a component part from this framework's adapter, not an empty div.
        const stage = page.locator(`.fixture[data-framework="${framework}"]`);
        await expect(stage).toHaveCount(1);
        await expect(stage).toHaveAttribute("data-example", new RegExp(`^${fixture}-`));
        const content = stage.locator("[data-example-content]");
        expect((await content.innerHTML()).length).toBeGreaterThan(20);
        // An element, not just a text node: the example's own root is mounted.
        // (Not every example renders a [data-slot] in its first state - a dialog
        // shows a plain trigger until it opens - so the assertion stays on the
        // one thing all of them have.)
        expect(await content.evaluate((element) => element.children.length)).toBeGreaterThan(0);

        expect(pageErrors).toEqual([]);
      });
    }
  }

  test("a fixture page shows the framework's own component, not a shared one", async ({ page }) => {
    // The part vocabulary is the kit's, so the same button appears in all four;
    // what this checks is that each framework's adapter built it. A page that
    // mounted another framework's bundle would still pass the mount test above.
    for (const framework of FRAMEWORKS) {
      await page.goto(fixtureHref("button", framework));
      await expect(page.locator("body")).toHaveAttribute("data-mounted", "", { timeout: 15_000 });
      const button = page.locator('[data-example-content] button[data-slot="button"]').first();
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute("data-state", "idle");
      await button.click();
      // Every non-React adapter renders its own [data-log] element; React's
      // synced basic example logs through LogContext instead.
      if (framework !== "react") {
        await expect(page.locator("[data-example-content] [data-log]")).toContainText(
          "pressed via",
        );
      }
    }
  });

  test("a framework with no example says which frameworks do have one", async ({ page }) => {
    await page.goto(fixtureHref("button-group", "web"));
    await expect(page.locator("body")).toHaveAttribute("data-missing-fixture", "");
    await expect(page.locator(".fixture-missing h1")).toHaveText("No web fixture for button-group");
    await expect(page.locator(".fixture-missing")).toContainText(
      "button-group has react, vue, solid, svelte",
    );
    await expect(page.locator(".fixture")).toHaveCount(0);
  });

  test("names a fixture that does not exist", async ({ page }) => {
    await page.goto(fixtureHref("not-a-component", "react"));
    await expect(page.locator(".fixture-missing h1")).toHaveText("No fixture named not-a-component");
  });
});

test.describe("playground: server rendering", () => {
  test("a React fixture hydrates the markup the server sent", async ({ page }) => {
    // React is the one framework the kit can server-render: its adapter renders
    // core components as React elements, so a server render describes markup.
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const pageUrl = "http://localhost/?fixture=button&framework=react&ssr";
    const search = new URLSearchParams({ fixture: "button", framework: "react", url: pageUrl });
    const rendered = await page.request.get(`/__ssr?${search}`);
    expect(rendered.status(), await rendered.text()).toBe(200);

    await page.goto("/?fixture=button&framework=react&ssr");
    await expect(page.locator("body")).toHaveAttribute("data-ssr", "");
    await expect(page.locator("body")).toHaveAttribute("data-mounted", "");
    // The same DOM the client-only page shows, over markup that came from Node.
    await expect(page.locator('[data-example-content] button[data-slot="button"]')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("a framework the kit cannot server-render says why, instead of a blank stage", async ({
    page,
  }) => {
    // Vue, Solid and Svelte adapters instantiate core components, and core's
    // renderer creates real DOM, so they cannot render where there is no document.
    await page.goto("/?fixture=button&framework=vue&ssr");
    await expect(page.locator("body")).toHaveAttribute("data-fixture-error", "");
    await expect(page.locator(".fixture-error")).toContainText("No server renderer for vue");
    await expect(page.locator(".fixture-error")).toContainText("needs a document");
  });
});
