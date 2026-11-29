// @vitest-environment node
// The virtual-list primitive: the window is a pure fact of the props and the
// viewport measurements an adapter reports. These tests pass plain numbers, so
// nothing here needs jsdom or an element.

import { describe, expect, it } from "vite-plus/test";
import { virtualListPrimitive } from "../src/primitives/virtual-list";

const visible = (root: ReturnType<typeof virtualListPrimitive>): string | undefined =>
  root.part("root")?.attrs["data-visible"] as string | undefined;

describe("virtual-list primitive", () => {
  it("starts from the props' window, before anything is measured", () => {
    const list = virtualListPrimitive({ count: 100, label: "Rows" });
    const root = list.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("list");
    expect(root?.attrs["tabindex"]).toBe(0);
    expect(root?.attrs["aria-label"]).toBe("Rows");
    expect(visible(list)).toBe("0-13");
    expect(root?.attrs["style"]).toBe("position: relative; height: 300px; overflow: auto;");
    expect(list.part("spacer")?.attrs["style"]).toBe("position: relative; height: 3200px;");
    expect(list.part("row", 0)?.attrs["style"]).toContain("height: 32px");
  });

  it("publishes one row per data index and hides the ones outside the window", () => {
    const list = virtualListPrimitive({ count: 100 });
    const row = list.part("row", 3);
    expect(row?.attrs["data-index"]).toBe(3);
    expect(row?.attrs["role"]).toBe("listitem");
    expect(row?.attrs["aria-setsize"]).toBe(100);
    expect(row?.attrs["aria-posinset"]).toBe(4);
    expect(row?.attrs["style"]).toContain("top: 96px");
    expect(row?.state).toEqual({ index: 3, start: 0, end: 13 });
    expect(list.part("row", 13)).toBeUndefined();
  });

  it("re-windows from plain viewport measurements", () => {
    const list = virtualListPrimitive({ count: 100 });
    list.api.setViewportMetrics({ scrollTop: 128, viewportHeight: 300 });

    expect(list.api.visibleRange()).toEqual({ start: 1, end: 17 });
    expect(visible(list)).toBe("1-17");
    expect(list.part("row", 0)).toBeUndefined();
    expect(list.part("row", 1)?.attrs["style"]).toContain("top: 32px");
  });

  it("computes scroll targets without writing to an element", () => {
    const list = virtualListPrimitive({ count: 100 });
    list.api.setViewportMetrics({ scrollTop: 0, viewportHeight: 300 });

    expect(list.api.scrollTargetForIndex(10)).toBe(320);
    expect(list.api.scrollTargetForIndex(10, "center")).toBe(186);
    expect(list.api.scrollTargetForIndex(10, "end")).toBe(52);
  });

  it("normalises a count that is not a whole number of rows", () => {
    const list = virtualListPrimitive({ count: 2.9 });
    expect(list.part("row", 0)?.attrs["aria-setsize"]).toBe(2);
    expect(list.part("row", 2)).toBeUndefined();

    const nan = virtualListPrimitive({ count: Number.NaN });
    expect(nan.part("row", 0)).toBeUndefined();
    expect(nan.part("empty")?.attrs["data-empty"]).toBe("");
  });

  it("renders the empty slot instead of rows for count 0", () => {
    const list = virtualListPrimitive({ count: 0 });
    expect(list.part("row", 0)).toBeUndefined();
    expect(list.part("empty")?.tag).toBe("div");
    expect(visible(list)).toBe("0-0");
    expect(list.part("spacer")?.attrs["style"]).toBe("position: relative; height: 0px;");
  });

  it("re-windows when a prop changes", () => {
    const list = virtualListPrimitive({ count: 100 });
    list.update({ count: 5 });
    expect(visible(list)).toBe("0-5");
    expect(list.part("spacer")?.attrs["style"]).toBe("position: relative; height: 160px;");
    expect(list.part("row", 4)?.attrs["aria-posinset"]).toBe(5);

    list.update({ count: 100, itemSize: 40 });
    expect(visible(list)).toBe("0-11");
    expect(list.part("spacer")?.attrs["style"]).toBe("position: relative; height: 4000px;");
  });

  it("keeps measured facts across prop changes", () => {
    const list = virtualListPrimitive({ count: 100 });
    list.api.setViewportMetrics({ scrollTop: 128, viewportHeight: 200 });
    list.update({ itemSize: 20 });
    expect(list.api.visibleRange()).toEqual({ start: 3, end: 20 });
  });

  it("uses a changed height prop until the adapter reports a measurement", () => {
    const list = virtualListPrimitive({ count: 100, itemSize: 20, height: 100 });
    expect(list.api.visibleRange()).toEqual({ start: 0, end: 8 });
    list.update({ height: 200 });
    expect(list.api.visibleRange()).toEqual({ start: 0, end: 13 });

    list.api.setViewportMetrics({ scrollTop: 0, viewportHeight: 100 });
    list.update({ height: 400 });
    expect(list.api.visibleRange()).toEqual({ start: 0, end: 8 });
  });

  it("reports its window without an element", () => {
    const list = virtualListPrimitive({ count: 10, itemSize: 20, height: 100 });
    expect(list.api.visibleRange()).toEqual({ start: 0, end: 8 });
  });
});
