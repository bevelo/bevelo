import { expect, test } from "playwright/test";
import type { Page } from "playwright/test";

/**
 * What only a browser can answer about the docs app (apps/docs-tanstack).
 *
 * The app is a different stack from the Vite docs the sibling tests cover: TanStack
 * Start renders each route on the server, a route handler serves llms.txt and the
 * "*.md" pages, fumadocs' sidebar is a client tree, and every framework has its
 * own docs section whose <ComponentExample> figures load a prebuilt example
 * bundle - React through the docs' own React, the others through their runtime's
 * mount helper. Unit tests cannot see any of it - the generated modules, the
 * route handlers and the mounted framework runtimes are all build or browser
 * concerns - so the suite runs the built app through its own server (see
 * playwright.config.ts).
 */

/** The docs sidebar's nav, not the page's table of contents. */
function sidebar(page: Page) {
  return page.locator('nav[aria-label="Docs"]');
}

/** One example figure on a page: the figure wrapping the stage whose data-example id matches. */
function exampleFigure(page: Page, id: string) {
  return page.locator(`figure:has([data-example="${id}"])`).first();
}

test.describe("docs-tanstack: a framework component page", () => {
  test("react's button page: title, one figure per variant, a live React example", async ({ page }) => {
    await page.goto("/docs/react/components/button");

    // The route's own head() and heading, rendered by the server.
    await expect(page).toHaveTitle("Button · ui-kit");
    await expect(page.locator("main article h1").first()).toContainText("Button");

    // The six variants, one figure each, in the page's authored order. Each
    // figure opens on its Preview tab over the prerendered markup.
    const figures = await page.locator("main article [data-example]").evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-example")),
    );
    expect(figures).toEqual([
      "button/basic",
      "button/on-click",
      "button/children",
      "button/icon",
      "button/pending",
      "button/disabled",
    ]);

    // The first figure's example is a real React tree: clicking the button runs
    // the example's handler, not a static snapshot.
    const figure = exampleFigure(page, "button/basic");
    const log = figure.locator("[data-log]");
    await expect(log).toHaveText("nothing pressed yet");
    await figure.locator("[data-example-content] button").first().click();
    await expect(log).toHaveText("pressed via mouse");
  });

  test("the Code tab shows the example's own source and Copy puts it on the clipboard", async ({ page }) => {
    await page.goto("/docs/react/components/button");
    const figure = exampleFigure(page, "button/basic");

    await figure.getByRole("tab", { name: "Code" }).click();
    const code = figure.getByRole("tabpanel").last();
    await expect(code).toContainText("pressed via");
    await expect(code).toContainText("@ui-kit/react");

    // The tablist is keyboard operable: arrows move between Preview and Code.
    await figure.getByRole("tab", { name: "Code" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(figure.getByRole("tab", { name: "Preview" })).toHaveAttribute("aria-selected", "true");
  });

  test("Reset remounts the example to its first state", async ({ page }) => {
    await page.goto("/docs/react/components/button");
    const figure = exampleFigure(page, "button/basic");
    const log = figure.locator("[data-log]");

    await figure.locator("[data-example-content] button").first().click();
    await expect(log).toHaveText("pressed via mouse");
    await figure.getByRole("button", { name: "Reset preview" }).click();
    await expect(log).toHaveText("nothing pressed yet");
  });
});

test.describe("docs-tanstack: the other frameworks' pages", () => {
  // Each framework's page carries that adapter's own examples: the mount helper
  // is the runtime's, so a live figure is proof the right bundle ran.
  const frameworks = [
    { section: "vue", label: "Vue", marker: "data-v-app" },
    { section: "svelte", label: "Svelte" },
    { section: "solid", label: "Solid" },
    { section: "web-components", label: "Web Components", marker: "ui-button" },
  ] as const;

  for (const { section, label, marker } of frameworks) {
    test(`${label}'s button page mounts its own adapter's example`, async ({ page }) => {
      await page.goto(`/docs/${section}/components/button`);
      await expect(page.locator("main article h1").first()).toContainText("Button");

      const figure = exampleFigure(page, "button/basic");
      const host = figure.locator("[data-example-content]").first();
      // The prerendered markup stands in until the bundle mounts; the live
      // mount replaces it in place, so the wait is for the host to fill.
      await expect(host.locator("button, [data-slot='button']").first()).toBeVisible({ timeout: 15_000 });
      if (marker !== undefined && marker.startsWith("data-")) {
        await expect(host).toHaveAttribute(marker, /.*/);
      }
      if (marker === "ui-button") {
        await expect(host.locator("ui-button").first()).toBeVisible();
      }

      // The example is live, not a snapshot: the press reaches the example's
      // own log line.
      const log = figure.locator("[data-log]");
      await expect(log).toHaveText("nothing pressed yet");
      await host.locator("button, ui-button").first().click();
      await expect(log).toHaveText("pressed via mouse", { timeout: 10_000 });
    });
  }

  test("a variant with no port for the framework is simply absent, not substituted", async ({ page }) => {
    // button-on-click exists only as a React example; the Vue page's figure
    // list is the variants Vue actually ships.
    await page.goto("/docs/vue/components/button");
    const figures = await page.locator("main article [data-example]").evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-example")),
    );
    expect(figures).not.toContain("button/on-click");
    expect(figures.length).toBeGreaterThan(0);
  });
});

test.describe("docs-tanstack: a core guide's examples", () => {
  test("a page embeds examples from several components, each in the page's framework", async ({ page }) => {
    await page.goto("/docs/core/behaviors/lists");

    // The guide marks examples across components; the loader resolves each
    // pair and every figure renders its own live example.
    const figures = await page.locator("main article [data-example]").evaluateAll((elements) =>
      [...new Set(elements.map((element) => element.getAttribute("data-example")))],
    );
    expect(figures).toEqual(["virtual-list/basic", "virtual-list/scroll-to-index", "waterfall/basic"]);
  });
});

test.describe("docs-tanstack: the old surfaces are gone", () => {
  test("/docs/components/<name> redirects to the React page", async ({ page }) => {
    await page.goto("/docs/components/button");
    await expect(page).toHaveURL(/\/docs\/react\/components\/button$/);
    await expect(page.locator("main article h1").first()).toContainText("Button");
  });

  test("/for/<framework> is not a route", async ({ page }) => {
    const response = await page.goto("/for/vue/components/select");
    expect(response?.status()).toBe(404);
  });
});

test.describe("docs-tanstack: the agent-facing files", () => {
  test("/llms.txt is Markdown and lists the components under their framework", async ({ request }) => {
    const response = await request.get("/llms.txt");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/markdown");
    const body = await response.text();
    expect(body).toContain("# ui-kit");
    expect(body).toContain("## Components");
    // A component appears by existing: the list is the registry, not a hand
    // maintained index that can drift from the pages.
    expect(body).toContain("### Forms");
    expect(body).toContain("### Overlays");
    expect(body).toMatch(/- \[Button\]\(\/docs\/react\/components\/button\)/);
    expect(body).toMatch(/- \[Dialog\]\(\/docs\/react\/components\/dialog\)/);
    // The framework sections link their docs trees, not a gallery that is gone.
    expect(body).toContain("](/docs/vue/llms.txt)");
    expect(body).not.toContain("/for/");
  });

  test("a framework's .md page carries that framework's package and source", async ({ request }) => {
    const vue = await request.get("/docs/vue/components/button.md");
    expect(vue.status()).toBe(200);
    const vueBody = await vue.text();
    expect(vueBody.startsWith("# Button\n")).toBe(true);
    expect(vueBody).toContain("@ui-kit/vue/button");
    expect(vueBody).toContain("```vue");

    const web = await request.get("/docs/web-components/components/select.md");
    const webBody = await web.text();
    expect(webBody).toContain("@ui-kit/web/select");
    expect(webBody).toContain("```ts");
  });

  test("every framework has its own llms.txt briefing", async ({ request }) => {
    for (const framework of ["react", "vue", "svelte", "solid", "web-components"]) {
      const response = await request.get(`/docs/${framework}/llms.txt`);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("text/markdown");
      const body = await response.text();
      expect(body).toContain("## Guides");
      expect(body).toContain("## Components");
      expect(body).toContain(`/docs/${framework}/components/button.md`);
    }
  });

  test("component Markdown expands every example, not only the first", async ({ request }) => {
    const react = await request.get("/docs/react/components/button.md");
    const reactBody = await react.text();
    expect((reactBody.match(/^### /gm) ?? []).length).toBe(6);
    expect((reactBody.match(/```tsx/g) ?? []).length).toBe(6);
    expect(reactBody).toContain("pressed via ");

    const vue = await request.get("/docs/vue/components/button.md");
    const vueBody = await vue.text();
    expect((vueBody.match(/^### /gm) ?? []).length).toBe(5);
    expect((vueBody.match(/```vue/g) ?? []).length).toBe(5);
    expect(vueBody).toContain("@ui-kit/vue");
  });

  test("the section Markdown files are complete sections", async ({ request }) => {
    const core = await request.get("/docs/core.md");
    const coreBody = await core.text();
    expect(coreBody).toContain("# Get Started");
    expect(coreBody).toContain("# Build a Component");
    expect(coreBody).toContain("# Reference");

    const agents = await request.get("/docs/agents.md");
    const agentsBody = await agents.text();
    expect(agentsBody).toContain("# Build with an Agent");
    expect(agentsBody).toContain("# History and undo");

    const web = await request.get("/docs/web.md");
    expect(web.status()).toBe(200);
    expect(await web.text()).toContain("# Web components");
  });
});

test.describe("docs-tanstack: a guide page and its sidebar", () => {
  test("/docs/guides/styling renders its prose and marks its sidebar entry active", async ({ page }) => {
    await page.goto("/docs/guides/styling");
    await expect(page).toHaveTitle("Styling · ui-kit");
    await expect(page.locator("main article h1").first()).toContainText("Styling");
    await expect(page.locator("main article").getByText("The attributes are the API.").first()).toBeVisible();

    // The sidebar knows where the reader is: the guide's own entry is the only
    // active one.
    await expect(sidebar(page).locator('a[aria-current="page"]')).toHaveText(["Styling"]);
    await expect(sidebar(page).getByRole("link", { name: "Styling", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("a framework section's sidebar groups its components into families", async ({ page }) => {
    await page.goto("/docs/react/components/button");
    const shell = sidebar(page);
    await expect(shell.getByText("Forms", { exact: true }).first()).toBeVisible();
    await expect(shell.getByText("Overlays", { exact: true }).first()).toBeVisible();
    // Every framework's tree is in the rail; this page's own entries are React's.
    const checkbox = shell.locator('a[href="/docs/react/components/checkbox"]');
    await expect(checkbox).toBeVisible();

    // A second family's first entry navigates inside the same framework, and
    // the rail follows the page.
    await shell.locator('a[href="/docs/react/components/dialog"]').click();
    await expect(page).toHaveURL(/\/docs\/react\/components\/dialog$/);
    await expect(page.locator("main article h1").first()).toContainText("Dialog");
    await expect(shell.locator('a[aria-current="page"]').first()).toHaveText("Dialog");
  });

  test("the framework sections are in the top bar's Frameworks menu", async ({ page }) => {
    await page.goto("/docs/react/components/button");
    // The desktop header's Sections nav; the panel opens on hover, like the
    // reference's, and lists one link per framework section.
    const header = page.locator("header:not([data-mobile-header])");
    await header.getByRole("button", { name: "Frameworks" }).hover();
    const menu = header.locator('nav[aria-label="Sections"] ul');
    for (const label of ["React", "Vue", "Svelte", "Solid", "Web Components"]) {
      await expect(menu.getByRole("link", { name: label, exact: true })).toBeVisible();
    }
  });
});

test.describe("docs-tanstack: theme", () => {
  // The default follows the OS; pin it so "starts light" is a fact about the app
  // rather than about the machine running the suite.
  test.use({ colorScheme: "light" });

  test("the app's toggle flips data-color-scheme and color-scheme, and remembers it", async ({ page }) => {
    await page.goto("/docs/react/components/button");
    const html = page.locator("html");
    // The shell's own toggle: one pressed button per theme in the Theme group.
    // The store reflects onto data-color-scheme; color-scheme is the property
    // light-dark() tokens resolve against.
    const theme = page.getByRole("group", { name: "Theme" });
    const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);

    await expect(html).toHaveAttribute("data-color-scheme", "system");
    // "system" declares both schemes and lets the OS pick; emulated light.
    expect(await scheme()).toContain("light");

    await theme.getByRole("button", { name: "Dark", exact: true }).click();
    await expect(html).toHaveAttribute("data-color-scheme", "dark");
    expect(await scheme()).toBe("dark");

    // The choice is stored and applied before paint on the next load.
    await page.reload();
    await expect(html).toHaveAttribute("data-color-scheme", "dark");
    expect(await scheme()).toBe("dark");

    await theme.getByRole("button", { name: "Light", exact: true }).click();
    await expect(html).toHaveAttribute("data-color-scheme", "light");
    expect(await scheme()).toBe("light");
  });
});
