import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { QueryClient, createManualClock } from "@bevelo/query";
import QueryHarness from "./query-harness.svelte";

let app: Record<string, unknown> | undefined;

afterEach(() => {
  if (app !== undefined) unmount(app);
  app = undefined;
  document.body.replaceChildren();
});

const flush = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 15));
  flushSync();
};

describe("@bevelo/svelte query adapter", () => {
  it("runs rune queries, reactive key switches, infinite pages, and mutations, and disposes cleanly", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    const fetcher = vi.fn(async (id: number) => `item-${id}`);
    const target = document.createElement("div");
    document.body.append(target);

    app = mount(QueryHarness, {
      target,
      props: { client, fetcher },
    });
    flushSync();
    await flush();

    expect(target.querySelector("[data-item]")?.textContent).toBe("item-1:idle");
    expect(target.querySelector("[data-pages]")?.textContent).toBe("sv-1");
    expect(target.querySelector("[data-sum]")?.textContent).toBe("10");

    target.querySelector<HTMLButtonElement>("[data-switch]")?.click();
    target.querySelector<HTMLButtonElement>("[data-more]")?.click();
    target.querySelector<HTMLButtonElement>("[data-run]")?.click();
    flushSync();
    await flush();

    expect(target.querySelector("[data-item]")?.textContent).toBe("item-2:idle");
    expect(target.querySelector("[data-pages]")?.textContent).toBe("sv-1,sv-2");
    expect(target.querySelector("[data-mut]")?.textContent).toBe("saved:svelte");
    expect(target.querySelector("[data-counts]")?.textContent).toBe("0:0:success");
    expect(fetcher).toHaveBeenCalledTimes(2);

    unmount(app);
    app = undefined;
    expect(client.getQueryCache().findAll({ type: "active" }).length).toBe(0);
  });
});
