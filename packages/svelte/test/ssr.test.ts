// @vitest-environment node
// Server-side rendering contract for the Svelte adapter: compiles the real
// `.svelte` components on the server pipeline (`svelte/server`'s `render`)
// and verifies initial markup, ARIA attributes, and overlay SSR safety.

import { svelte } from "@sveltejs/vite-plugin-svelte";
import { createServer, defaultClientConditions, defaultServerConditions, type ViteDevServer } from "vite-plus";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { fileURLToPath } from "node:url";

const svelteRoot = fileURLToPath(new URL("..", import.meta.url));
let server: ViteDevServer;
let renderServer: (component: unknown, options?: { props?: Record<string, unknown> }) => { body: string };

async function ssr(
  componentPath: string,
  props: Record<string, unknown> = {},
): Promise<string> {
  const mod = (await server.ssrLoadModule(componentPath)) as { default: unknown };
  const { body } = renderServer(mod.default, { props });
  return body;
}

describe("svelte SSR", () => {
  beforeAll(async () => {
    server = await createServer({
      root: svelteRoot,
      configFile: false,
      mode: "production",
      logLevel: "silent",
      plugins: [svelte({ compilerOptions: { dev: false } })] as never,
      resolve: { conditions: ["dev", ...defaultClientConditions] },
      ssr: {
        noExternal: ["svelte", /^@bevelo\//],
        resolve: { conditions: ["dev", ...defaultServerConditions], externalConditions: ["dev"] },
      },
      server: { middlewareMode: true, ws: false },
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
    });
    const svelteServer = await server.ssrLoadModule("svelte/server");
    renderServer = svelteServer.render as typeof renderServer;
  }, 90000);

  afterAll(async () => {
    await server?.close();
  });

  it("renders button, checkbox, switch, and slider with initial ARIA and state attrs", async () => {
    const buttonHtml = await ssr("./src/button.svelte", { label: "Save" });
    expect(buttonHtml).toContain("<button");
    expect(buttonHtml).toContain("Save");
    expect(buttonHtml).toContain('data-state="idle"');

    const checkboxHtml = await ssr("./src/checkbox.svelte", {
      label: "Agree",
      defaultChecked: true,
    });
    expect(checkboxHtml).toContain('data-state="checked"');
    expect(checkboxHtml).toContain("Agree");

    const switchHtml = await ssr("./src/switch.svelte", {
      label: "Notifications",
      defaultChecked: true,
    });
    expect(switchHtml).toContain('role="switch"');
    expect(switchHtml).toContain('aria-checked="true"');

    const sliderHtml = await ssr("./src/slider.svelte", {
      label: "Volume",
      defaultValue: 40,
      min: 0,
      max: 100,
    });
    expect(sliderHtml).toContain('role="group"');
    expect(sliderHtml).toContain('type="range"');
    expect(sliderHtml).toContain('value="40"');
  }, 90000);

  it("renders tabs, accordion, select, and dialog safely under svelte/server", async () => {
    const tabsHtml = await ssr("./src/tabs.svelte", {
      idSeed: "sv-tabs-ssr",
      defaultValue: "a",
      items: [{ value: "a", label: "Tab A", content: "Panel A" }],
    });
    expect(tabsHtml).toContain('role="tablist"');
    expect(tabsHtml).toContain('aria-selected="true"');
    expect(tabsHtml).toContain("Tab A");

    const accordionHtml = await ssr("./src/accordion.svelte", {
      idSeed: "sv-acc-ssr",
      items: [{ value: "a", label: "Acc A", content: "Body A" }],
    });
    expect(accordionHtml).toContain("Acc A");
    expect(accordionHtml).toContain('aria-expanded="false"');

    const selectHtml = await ssr("./src/select.svelte", {
      idSeed: "sv-sel-ssr",
      label: "Fruit",
      options: [{ value: "apple", label: "Apple" }],
      defaultValue: "apple",
    });
    expect(selectHtml).toContain("Apple");

    const openDialogHtml = await ssr("./src/dialog.svelte", {
      open: true,
      label: "Settings",
    });
    expect(openDialogHtml).toContain('role="dialog"');
    expect(openDialogHtml).toContain('aria-label="Settings"');
  }, 90000);

  it("produces deterministic IDs across consecutive SSR requests without explicit idSeed", async () => {
    const firstTabs = await ssr("./src/tabs.svelte", {
      defaultValue: "a",
      items: [{ value: "a", label: "Tab A", content: "Panel A" }],
    });
    const secondTabs = await ssr("./src/tabs.svelte", {
      defaultValue: "a",
      items: [{ value: "a", label: "Tab A", content: "Panel A" }],
    });
    expect(firstTabs).toBe(secondTabs);

    const firstAcc = await ssr("./src/accordion.svelte", {
      items: [{ value: "a", label: "Acc A", content: "Body A" }],
    });
    const secondAcc = await ssr("./src/accordion.svelte", {
      items: [{ value: "a", label: "Acc A", content: "Body A" }],
    });
    expect(firstAcc).toBe(secondAcc);
  }, 90000);

  it("renders all 18 parity components safely under svelte/server", async () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ["./src/alert.svelte", { title: "Alert" }],
      ["./src/aspect-ratio.svelte", { ratio: 1 }],
      ["./src/breadcrumb.svelte", { items: [{ label: "Home" }] }],
      ["./src/card.svelte", { title: "Card" }],
      ["./src/context-menu.svelte", { label: "Ctx", items: [{ id: "a", label: "A" }] }],
      ["./src/direction.svelte", { direction: "ltr" }],
      ["./src/empty-state.svelte", { title: "Empty" }],
      ["./src/error-state.svelte", { title: "Error" }],
      ["./src/icon-button.svelte", { label: "Icon" }],
      ["./src/image.svelte", { src: "/x.png", alt: "Img" }],
      ["./src/input-group.svelte", { addonStart: "$" }],
      ["./src/item.svelte", { title: "Item" }],
      ["./src/loader.svelte", { loading: true }],
      ["./src/native-select.svelte", { label: "Sel", options: [{ value: "a", label: "A" }] }],
      ["./src/sheet.svelte", { open: true, label: "Sheet" }],
      ["./src/sidebar.svelte", { label: "Nav" }],
      ["./src/sortable-engine.svelte", { items: ["a", "b"], label: "Sort" }],
      ["./src/steps.svelte", { items: [{ id: "1", label: "Step 1" }], current: "1" }],
    ];
    for (const [componentPath, props] of cases) {
      const html = await ssr(componentPath, props);
      expect(typeof html).toBe("string");
      expect(html.length).toBeGreaterThan(0);
    }
  }, 90000);
});
