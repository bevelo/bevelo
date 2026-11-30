// @vitest-environment node
// Server-side rendering contract for the Svelte adapter: compiles the real
// `.svelte` components on the server pipeline (`svelte/server`'s `render`)
// and verifies initial markup, ARIA attributes, and overlay SSR safety.

import { svelte } from "@sveltejs/vite-plugin-svelte";
import { createServer, type ViteDevServer } from "vite-plus";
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
      ssr: { noExternal: ["svelte"] },
      server: { middlewareMode: true, ws: false },
      appType: "custom",
      optimizeDeps: { noDiscovery: true },
    });
    const svelteServer = await server.ssrLoadModule("svelte/server");
    renderServer = svelteServer.render as typeof renderServer;
  }, 30000);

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
    expect(sliderHtml).toContain('role="slider"');
    expect(sliderHtml).toContain('aria-valuenow="40"');
  }, 30000);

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
  }, 30000);
});
