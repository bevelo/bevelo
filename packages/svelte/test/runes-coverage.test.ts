import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { QueryClient, createManualClock } from "@bevelo/query";
import { getQueryClient } from "../src/query.svelte.js";
import RunesCoverageHarness from "./runes-coverage-harness.svelte";

const settle = async () => {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
  flushSync();
};

let mounted: Record<string, unknown> | undefined;

afterEach(() => {
  if (mounted) unmount(mounted);
  mounted = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("@bevelo/svelte rune wrappers full surface", () => {
  it("throws when getQueryClient is called outside context", () => {
    expect(() => getQueryClient()).toThrow();
  });

  it("covers query, infinite, mutation, dnd overlay/handle, and async-options reload/loadMore/error", async () => {
    vi.useFakeTimers();
    const clock = createManualClock();
    const client = new QueryClient({ clock, defaultOptions: { queries: { retry: false } } });

    let shouldFailAsync = false;
    let shouldFailQuery = false;
    const fetcher = async (id: number) => {
      if (shouldFailQuery) throw new Error("q-fail");
      return `v-${id}`;
    };
    const asyncLoad = async (q: string, ctx: { page: number }) => {
      if (shouldFailAsync) throw new Error("async-fail");
      return { items: [`${q}:${ctx.page}`], hasMore: ctx.page === 0 };
    };

    const target = document.createElement("div");
    document.body.append(target);
    mounted = mount(RunesCoverageHarness, { target, props: { client, fetcher, asyncLoad } });
    await settle();
    vi.advanceTimersByTime(10);
    await settle();

    const text = (sel: string) => target.querySelector(sel)?.textContent ?? "";
    const click = (sel: string) => (target.querySelector<HTMLButtonElement>(sel))!.click();

    expect(text("[data-q-flags]")).toContain("success");
    expect(text("[data-qs]")).toBe("sub");
    expect(text("[data-async]")).toBe("ready:init:0:true:init:none");
    expect(text("[data-dnd-meta]")).toBe("idle:null:null:false");

    // Exercise async-options loadMore, error on reload, and recovery on reload
    click("[data-async-more]");
    vi.advanceTimersByTime(10);
    await settle();
    expect(text("[data-async]")).toBe("ready:init:0,init:1:false:init:none");

    shouldFailAsync = true;
    click("[data-async-reload]");
    vi.advanceTimersByTime(10);
    await settle();
    expect(text("[data-async]")).toContain("error:");

    shouldFailAsync = false;
    click("[data-async-q]");
    vi.advanceTimersByTime(10);
    await settle();
    expect(text("[data-async]")).toBe("ready:more:0:true:more:none");

    // Exercise query refetch failure & infinite previous/refetch
    shouldFailQuery = true;
    click("[data-q-refetch]");
    await settle();
    expect(text("[data-q-flags]")).toContain("error");

    click("[data-inf-prev]");
    click("[data-inf-refetch]");
    await settle();

    // Exercise mutation mutateAsync, fail error, and reset
    click("[data-mut-async]");
    await settle();
    expect(text("[data-mut-flags]")).toContain("ok:hi");

    click("[data-mut-fail]");
    await settle();
    expect(text("[data-mut-flags]")).toContain("boom");

    click("[data-mut-reset]");
    await settle();
    expect(text("[data-mut-flags]")).toContain("idle");

    click("[data-async-dispose]");
    client.clear();
  });
});
