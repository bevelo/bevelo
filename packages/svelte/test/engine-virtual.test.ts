// useVirtualizer on Svelte: the window follows the scroller, a keyed prepend keeps the first
// visible key at the same pixel, and a dragged row stays mounted after it scrolls away.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import type { VirtualizerState } from "../src/virtual.svelte.js";
import VirtualHarness from "./virtual-harness.svelte";

class FakeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FakeObserver);
});

let app: Record<string, unknown> | undefined;
afterEach(() => {
  if (app !== undefined) unmount(app);
  app = undefined;
  document.body.replaceChildren();
});

const range = (prefix: string, count: number): string[] => Array.from({ length: count }, (_, i) => prefix + i);

function setup(keys: readonly string[]) {
  const frame: ManualFrameLoop = createManualFrameLoop();
  const backing = { y: 0 };
  let handle!: { list: VirtualizerState; setKeys(next: readonly string[]): void };
  const target = document.createElement("div");
  document.body.append(target);
  app = mount(VirtualHarness, { target, props: { keys, frame, backing, expose: (h: typeof handle) => (handle = h) } });
  const scroller = target.querySelector<HTMLElement>("[data-scroller]")!;
  const tick = (frames = 3): void => {
    for (let i = 0; i < frames; i += 1) {
      flushSync();
      frame.request();
      frame.advance(16);
    }
    flushSync();
  };
  tick();
  const scrollTo = (y: number): void => {
    backing.y = y;
    scroller.dispatchEvent(new Event("scroll"));
    tick();
  };
  const rendered = (): string[] => [...target.querySelectorAll("[data-key]")].map((el) => el.getAttribute("data-key")!);
  const row = (key: string): HTMLElement | null => target.querySelector(`[data-key="${key}"]`);
  return { ...handle, backing, tick, scrollTo, rendered, row };
}

describe("useVirtualizer on Svelte", () => {
  it("renders the rows in view and follows the scroller", () => {
    const { list, rendered, scrollTo } = setup(range("k", 1000));
    expect(list.total).toBe(20_000);
    expect(typeof list.scrolling).toBe("boolean");
    expect(list.atEnd).toBe(false);
    expect(rendered()).toEqual(range("k", 5));
    scrollTo(500);
    expect(list.range).toMatchObject({ start: 25, end: 30 });
    expect(rendered()).toEqual(["k25", "k26", "k27", "k28", "k29"]);
  });

  it("keeps the first visible key at the same pixel when keyed rows are prepended", () => {
    const { list, setKeys, backing, scrollTo, tick } = setup(range("k", 100));
    scrollTo(1005);
    const first = (): { key: string; start: number } => list.items.find((item) => item.end > backing.y)!;
    expect(first().key).toBe("k50");
    const pixel = first().start - backing.y;
    setKeys([...range("new", 50), ...range("k", 100)]);
    tick();
    expect(backing.y).toBe(1005 + 50 * 20);
    expect(first().key).toBe("k50");
    expect(first().start - backing.y).toBe(pixel);
  });

  it("keeps a dragged row mounted, then reveals it before releasing retention", () => {
    const { backing, row, scrollTo, tick } = setup(range("k", 1000));
    row("k0")!.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    tick();
    expect(row("k0")!.getAttribute("aria-pressed")).toBe("true");
    scrollTo(5000);
    expect(row("k250")).not.toBeNull();
    expect(row("k0")?.getAttribute("data-retained")).toBe("true");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    tick(4);
    expect(backing.y).toBe(0);
    expect(row("k0")?.getAttribute("data-retained")).toBe("false");
  });
});
