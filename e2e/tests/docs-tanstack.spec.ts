import { expect, test } from "playwright/test";
import type { Page } from "playwright/test";

/**
 * What only a browser can answer about the docs app (apps/docs-tanstack).
 *
 * The app is a different stack from the Vite docs the sibling tests cover: TanStack
 * Start renders each route on the server, a route handler serves llms.txt and the
 * "*.md" pages, fumadocs' sidebar is a client tree, and a component page's
 * framework tabs mount a real Vue, Solid or Svelte component next to the React one.
 * Unit tests cannot see any of it - the generated modules, the route handlers and
 * the mounted framework runtimes are all build or browser concerns - so the suite
 * runs the built app through its own server (see playwright.config.ts).
 */

const COMPONENT_PAGE = "/docs/components/button";

/**
 * The component page's first example figure: the ported variant's figure, which
 * is the one the rest of the suite drives. Every variant is a figure of its own
 * (the page shows all of a component's variants), so a locator that has to mean
 * one figure must scope itself to this one.
 */
function frameworkFigure(page: Page) {
  return page.locator("figure.docs-framework").first();
}

/** One framework's tab, inside the first figure. */
function frameworkTab(page: Page, framework: string) {
  return frameworkFigure(page).locator(`[data-framework-tab="${framework}"]`).first();
}

/** The panel that figure's selected tab opens. */
function frameworkPanel(page: Page, framework: string) {
  return frameworkFigure(page).locator(`[data-framework-panel="${framework}"]`);
}

/** The docs sidebar, not the page's table of contents. */
function sidebar(page: Page) {
  return page.locator("#nd-sidebar");
}

test.describe("docs-tanstack: a component page", () => {
  test("loads with its title, its live React example and a tab per framework", async ({ page }) => {
    await page.goto(COMPONENT_PAGE);

    // The route's own head() and heading, rendered by the server.
    await expect(page).toHaveTitle("Button · ui-kit");
    await expect(page.locator("#nd-page h1").first()).toContainText("Button");

    const figure = frameworkFigure(page);
    await expect(figure).toHaveAttribute("data-component", "button");
    await expect(figure).toHaveAttribute("data-example", "button-basic");
    await expect(figure).toHaveAttribute("data-variant", "basic");

    // React is the panel the page opens on, and its example is a real React tree:
    // clicking the button runs the example's handler, not a static snapshot.
    await expect(frameworkTab(page, "react")).toHaveAttribute("aria-selected", "true");
    const react = frameworkPanel(page, "react");
    const log = react.locator("p[data-log]");
    await expect(log).toHaveText("nothing pressed yet");
    await react.locator("button").first().click();
    await expect(log).toHaveText("pressed via mouse");

    // Every framework in the kit has a tab, and the tab list follows kit order.
    const frameworks = await frameworkFigure(page)
      .locator("[data-framework-tab]")
      .evaluateAll((elements) => [...new Set(elements.map((element) => element.getAttribute("data-framework-tab")))]);
    expect(frameworks).toEqual(["react", "vue", "solid", "svelte"]);
  });

  test("renders every variant of the component, each with its own framework tabs", async ({ page }) => {
    await page.goto(COMPONENT_PAGE);

    // The registry has six button variants, and the page is the whole list: one
    // figure per variant, in registry order, not one example standing in for the
    // component. The variant is what the tabs are keyed on, so every figure has
    // the four tabs (React runs; only the variant the adapters port mounts a
    // second runtime).
    const figures = await page.locator("figure.docs-framework").evaluateAll((elements) =>
      elements.map((element) => ({
        example: element.getAttribute("data-example"),
        tabs: [...element.querySelectorAll("[data-framework-tab]")].map((tab) => tab.getAttribute("data-framework-tab")),
        selected: [...element.querySelectorAll('[data-framework-tab][aria-selected="true"]')].map((tab) =>
          tab.getAttribute("data-framework-tab"),
        ),
      })),
    );
    expect(figures.map((figure) => figure.example)).toEqual([
      "button-basic",
      "button-disabled",
      "button-pending",
      "button-children",
      "button-on-click",
      "button-icon",
    ]);
    for (const figure of figures) {
      expect(figure.tabs).toEqual(["react", "vue", "solid", "svelte"]);
      expect(figure.selected).toEqual(["react"]);
    }

    // A variant the adapters do not port says so on its framework tab instead of
    // mounting something else or hiding the tab. button-on-click is the one
    // button variant with no Vue, Solid or Svelte file.
    const onClick = page.locator("[data-example='button-on-click']");
    await onClick.locator('[data-framework-tab="vue"]').click();
    await expect(onClick.locator('[role="note"]').first()).toContainText("no Vue example for this variant");
    await expect(onClick.locator("[data-framework-mount]")).toHaveCount(0);
  });

  test("the Vue tab mounts a real Vue component and logs its own press", async ({ page }) => {
    await page.goto(COMPONENT_PAGE);
    await frameworkTab(page, "vue").click();

    // The Vue runtime mounted into the tab's own target: Vue marks the element it
    // owns with data-v-app, and the wrapper reports the mount, so this is a live
    // instance rather than React's markup relabelled.
    const live = page.locator('[data-framework-panel="vue"] [data-live-status="mounted"]');
    await expect(live).toHaveAttribute("data-framework", "vue");
    const mount = page.locator('[data-framework-mount="vue"]');
    await expect(mount).toHaveAttribute("data-v-app", "");
    await expect(mount).toHaveAttribute("data-live-framework", "mounted");

    // Its own log: the Vue example keeps the same "pressed via" line as React's,
    // and the click writes into this tab's document, not the React panel's.
    const log = mount.locator("p[data-log]");
    await expect(log).toHaveText("nothing pressed yet");
    await mount.locator("button").first().click();
    await expect(log).toHaveText("pressed via mouse");

    // The caption names the adapter file the tab is running.
    await expect(frameworkFigure(page).locator("figcaption")).toContainText(
      "examples/components/button/vue/basic.vue",
    );
  });

  // The same mount for the other two adapters; each has its own runtime, so a
  // parameterised test is one assertion per framework.
  const labels = { solid: "Solid", svelte: "Svelte" } as const;
  for (const framework of ["solid", "svelte"] as const) {
    test(`the ${labels[framework]} tab mounts a real ${labels[framework]} component and logs its own press`, async ({ page }) => {
      await page.goto(COMPONENT_PAGE);
      await frameworkTab(page, framework).click();

      const live = page.locator(`[data-framework-panel="${framework}"] [data-live-status="mounted"]`);
      await expect(live).toHaveAttribute("data-framework", framework);
      const mount = page.locator(`[data-framework-mount="${framework}"]`);
      await expect(mount).toHaveAttribute("data-framework", framework);
      await expect(mount).toHaveAttribute("data-live-framework", "mounted");

      const log = mount.locator("p[data-log]");
      await expect(log).toHaveText("nothing pressed yet");
      await mount.locator("button").first().click();
      await expect(log).toHaveText("pressed via mouse");
    });
  }

  test("the tabs are keyboard operable and visited panels stay mounted but hidden", async ({ page }) => {
    await page.goto(COMPONENT_PAGE);
    const reactTab = frameworkTab(page, "react");
    await reactTab.focus();

    // End goes to the last tab, Home back to the first: the tablist handles its
    // own keys and moves focus with the selection.
    await page.keyboard.press("End");
    await expect(frameworkTab(page, "svelte")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-framework-panel="svelte"] [data-live-status="mounted"]')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-framework-tab"))).toBe("svelte");

    await page.keyboard.press("Home");
    await expect(reactTab).toHaveAttribute("aria-selected", "true");

    // A visited panel stays mounted so switching back does not pay a remount,
    // but it is hidden while another tab is open: no framework's DOM is left
    // *visible* behind another tab.
    await frameworkTab(page, "vue").click();
    await expect(page.locator('[data-framework-mount="vue"]')).toBeVisible();
    await frameworkTab(page, "solid").click();
    await expect(frameworkPanel(page, "solid").locator('[data-live-status="mounted"]')).toBeVisible();
    await expect(frameworkPanel(page, "vue")).toBeHidden();
    await expect(frameworkPanel(page, "vue").locator('[data-framework-mount="vue"]')).toHaveCount(1);
  });

  test("the source toggle shows the framework's own adapter file", async ({ page }) => {
    await page.goto(COMPONENT_PAGE);
    await frameworkTab(page, "vue").click();
    const toggle = frameworkFigure(page).locator("button.docs-framework-toggle");
    await expect(toggle).toHaveText("Show source");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const code = frameworkFigure(page).locator("pre");
    await expect(code).toBeVisible();
    await expect(code).toContainText("data-log");
  });
});

test.describe("docs-tanstack: a framework page", () => {
  test("/for/vue/components/select opens on the Vue tab, mounted", async ({ page }) => {
    await page.goto("/for/vue/components/select");
    // The framework page is its own full-width page (routes/for/$framework/
    // components/$name.tsx), not a docs entry inside the fumadocs shell, so its
    // heading is the main one rather than #nd-page's.
    await expect(page.locator("main h1").first()).toContainText("Select for Vue");

    await expect(frameworkTab(page, "vue")).toHaveAttribute("aria-selected", "true");
    const live = frameworkPanel(page, "vue").locator('[data-live-status="mounted"]');
    await expect(live).toHaveAttribute("data-framework", "vue");
    await expect(frameworkFigure(page).locator('[data-framework-mount="vue"]')).toHaveAttribute("data-v-app", "");

    // The Vue select is the real component: its combobox button renders the
    // registry's example value and its log line, both from the Vue adapter.
    const mount = frameworkFigure(page).locator('[data-framework-mount="vue"]');
    await expect(mount.getByRole("combobox", { name: "Size" })).toBeVisible();
    await expect(mount.locator("p[data-log]")).toContainText("medium selected");
  });

  test("/for/vue/components/table lists every variant, framework-first where the port exists", async ({ page }) => {
    await page.goto("/for/vue/components/table");
    await expect(page.locator("main h1").first()).toContainText("Table for Vue");

    // The page is the component's whole variant list, in registry order. The
    // adapters port one variant (table's "sortable"), so exactly that figure
    // opens on Vue and the others fall back to React rather than claiming a
    // port they do not have.
    const figures = await page.locator("figure.docs-framework").evaluateAll((elements) =>
      elements.map((element) => ({
        variant: element.getAttribute("data-variant"),
        selected: [...element.querySelectorAll('[data-framework-tab][aria-selected="true"]')].map((tab) =>
          tab.getAttribute("data-framework-tab"),
        ),
      })),
    );
    expect(figures.map((figure) => figure.variant)).toEqual([
      "sortable",
      "multiple-selection",
      "actions",
      "single-selection",
      "empty",
    ]);
    expect(figures.map((figure) => figure.selected)).toEqual([["vue"], ["react"], ["react"], ["react"], ["react"]]);
    await expect(page.locator('[data-example="table-sortable"] [data-framework-mount="vue"]')).toHaveAttribute(
      "data-v-app",
      "",
    );

    // The page says how much of the component the adapter covers before the
    // reader scrolls, so a React figure is never a surprise.
    await expect(page.locator(".docs-home-section p.docs-muted").first()).toContainText("1 of 5 variants has a Vue example");
  });
});

test.describe("docs-tanstack: the agent-facing files", () => {
  test("/llms.txt is Markdown and lists the components", async ({ request }) => {
    const response = await request.get("/llms.txt");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/markdown");
    const body = await response.text();
    expect(body).toContain("# ui-kit");
    expect(body).toContain("## Components");
    // A component appears by existing: the list is the registry, not a hand
    // maintained index that can drift from the pages. The families are the
    // sidebar's own grouping, so the site map and the sidebar cannot disagree.
    expect(body).toContain("### Forms");
    expect(body).toContain("### Overlays");
    expect(body).toMatch(/- \[Button\]\(\/docs\/components\/button\)/);
    expect(body).toMatch(/- \[Dialog\]\(\/docs\/components\/dialog\)/);
  });

  test("/docs/components/button.md is Markdown with the component's title", async ({ request }) => {
    const response = await request.get("/docs/components/button.md");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/markdown");
    const body = await response.text();
    // src/server.ts rewrites the URL to the /md handler before the router sees it
    // (next.config.mjs's rewrites() did the same); the file starts with the title
    // the page shows.
    expect(body.startsWith("# Button\n")).toBe(true);
    expect(body).toContain("A button with one activation path");
    expect(body).toContain("```tsx");
  });
});

test.describe("docs-tanstack: a guide page and its sidebar", () => {
  test("/docs/guides/styling renders its prose and marks its sidebar entry active", async ({ page }) => {
    await page.goto("/docs/guides/styling");
    await expect(page).toHaveTitle("Styling · ui-kit");
    await expect(page.locator("#nd-page h1").first()).toContainText("Styling");
    await expect(page.locator("#nd-page").getByText("The attributes are the API.").first()).toBeVisible();

    // The sidebar knows where the reader is: the guide's own entry is the only
    // active one.
    await expect(sidebar(page).locator('a[aria-current="page"]')).toHaveText(["Styling"]);
    await expect(sidebar(page).getByRole("link", { name: "Styling", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("the sidebar groups components into families that navigate", async ({ page }) => {
    await page.goto(COMPONENT_PAGE);
    const shell = sidebar(page);
    // The shell's sidebar is the reference's: uppercase family labels over plain
    // links (no disclosures), so a family is a label plus its components.
    await expect(shell.getByText("Forms", { exact: true }).first()).toBeVisible();
    await expect(shell.getByText("Overlays", { exact: true }).first()).toBeVisible();
    await expect(shell.getByRole("link", { name: "Checkbox", exact: true })).toBeVisible();

    // A second family's first entry navigates, and the rail follows the page.
    await shell.getByRole("link", { name: "Dialog", exact: true }).click();
    await expect(page).toHaveURL(/\/docs\/components\/dialog$/);
    await expect(page.locator("#nd-page h1").first()).toContainText("Dialog");
    await expect(shell.locator('a[aria-current="page"]').first()).toHaveText("Dialog");
  });
});

test.describe("docs-tanstack: theme", () => {
  // The default follows the OS; pin it so "starts light" is a fact about the app
  // rather than about the machine running the suite.
  test.use({ colorScheme: "light" });

  test("the app's toggle flips class=dark and color-scheme, and remembers it", async ({ page }) => {
    await page.goto(COMPONENT_PAGE);
    const html = page.locator("html");
    // The shell's own toggle: its accessible name states the next theme.
    const toggle = page.getByRole("button", { name: /Switch to the (light|dark) theme/ });
    const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);

    await expect(html).toHaveClass(/(^|\s)light(\s|$)/);
    await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/);
    expect(await scheme()).toBe("light");

    await toggle.click();
    await expect(html).toHaveClass(/(^|\s)dark(\s|$)/);
    // The kit's tokens resolve light-dark() from color-scheme, so the class alone
    // is not enough: the app has to move the property too.
    expect(await scheme()).toBe("dark");

    // The choice is stored and applied before paint on the next load.
    await page.reload();
    await expect(html).toHaveClass(/(^|\s)dark(\s|$)/);
    expect(await scheme()).toBe("dark");

    await toggle.click();
    await expect(html).toHaveClass(/(^|\s)light(\s|$)/);
    expect(await scheme()).toBe("light");
  });
});
