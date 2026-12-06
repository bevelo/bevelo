// The strict board composition under Solid's real server transform: Solid owns
// the markup and the primitive supplies only deterministic state and attributes.

import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { createServer, defaultServerConditions } from "vite-plus";
import solid from "vite-plugin-solid";

interface SsrServer {
  ssrLoadModule(id: string): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

const startServer = createServer as unknown as (
  config: Record<string, unknown>,
) => Promise<SsrServer>;

let ssr: SsrServer | undefined;
let fixture: Record<string, unknown> | undefined;

beforeAll(async () => {
  ssr = await startServer({
    root: ".",
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    plugins: [solid({ ssr: true })],
    server: { middlewareMode: true, hmr: false },
    ssr: {
      noExternal: [/^@bevelo\//],
      resolve: {
        conditions: ["dev", ...defaultServerConditions],
        externalConditions: ["dev", ...defaultServerConditions],
      },
    },
  });
  fixture = await ssr.ssrLoadModule("/test/sortable-board-strict-ssr.fixture.tsx");
}, 30_000);

afterAll(async () => {
  await ssr?.close();
});

describe("Solid SortableBoardStrict server rendering", () => {
  it("renders the composed containers and rows with no DOM", () => {
    if (fixture === undefined) throw new Error("the SSR fixture was not loaded");
    const html = (fixture["renderSortableBoardStrict"] as () => string)();
    expect(html).toContain('data-container-id="left"');
    expect(html).toContain('data-container-id="right"');
    expect(html).toContain('aria-label="Board"');
    expect(html).toContain('id="board-instructions"');
    expect(html).toContain('data-id="a"');
    expect(html).toContain('data-id="b"');
    expect(html).toContain('tabindex="0"');
    expect(html).not.toContain("on:pointerdown");
  });
});
