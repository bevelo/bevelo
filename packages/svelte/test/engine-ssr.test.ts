// @vitest-environment node
// The engine rune helpers under svelte/server: the size fixtures (a sortable list, a virtual
// list, a spring presence) render their initial markup with no document and no effects.

import { svelte } from "@sveltejs/vite-plugin-svelte";
import { createServer, defaultClientConditions, defaultServerConditions, type ViteDevServer } from "vite-plus";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { fileURLToPath } from "node:url";

const svelteRoot = fileURLToPath(new URL("..", import.meta.url));
let server: ViteDevServer;
let render: (component: unknown) => { body: string };

async function ssr(path: string): Promise<string> {
  const mod = (await server.ssrLoadModule(path)) as { default: unknown };
  return render(mod.default).body;
}

describe("engine helpers under SSR", () => {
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
    render = ((await server.ssrLoadModule("svelte/server")) as { render: typeof render }).render;
  }, 90000);

  afterAll(async () => {
    await server?.close();
  });

  it("renders a sortable list with handle attributes", async () => {
    const html = await ssr("./size-fixtures/svelte-dnd-list-animated.svelte");
    expect(html).toContain("Review the design");
    expect(html).toContain('aria-roledescription="draggable"');
    expect(html).toContain('aria-pressed="false"');
  }, 90000);

  it("renders the first window of a virtual list from initialRect", async () => {
    const html = await ssr("./size-fixtures/svelte-virtual-list.svelte");
    expect(html).toContain('data-key="row-0"');
    expect(html).toContain('data-key="row-12"');
    expect(html).not.toContain('data-key="row-200"');
  }, 90000);

  it("renders a closed presence as nothing", async () => {
    const html = await ssr("./size-fixtures/svelte-presence-spring.svelte");
    expect(html).toContain("Details");
    expect(html).not.toContain("Shipping in two days");
  }, 90000);
});
