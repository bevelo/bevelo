// The scroll-area primitive: the geometry, the scheduler frame, the drag and the
// keys, driven through the api and the parts an adapter would render.
//
// jsdom lays nothing out, so a test declares the box the browser would have
// measured — the same technique the view-based component's test uses, against
// the same numbers.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { scrollAreaPrimitive } from "../src/primitives/scroll-area";

type Instance = ReturnType<typeof scrollAreaPrimitive>;

afterEach(() => {
  document.body.innerHTML = "";
});

/** Scroll reporting is batched through a scheduler frame, so a test waits one. */
const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 25);
  });

interface Box {
  readonly clientWidth?: number;
  readonly clientHeight?: number;
  readonly scrollWidth?: number;
  readonly scrollHeight?: number;
  /** Length of the bar's track, which decides how a drag maps to pixels. */
  readonly track?: number;
}

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

interface RenderedNodes {
  track?: HTMLElement | null;
  thumb?: HTMLElement | null;
}

/**
 * The adapter-side channel the primitive now consumes. The test owns the DOM,
 * exactly as a React or Solid adapter would; core only sees these methods.
 */
function channelFor(viewport: HTMLElement, nodes: RenderedNodes = {}) {
  return {
    read() {
      return {
        x: viewport.scrollLeft,
        y: viewport.scrollTop,
        clientWidth: viewport.clientWidth,
        clientHeight: viewport.clientHeight,
        scrollWidth: viewport.scrollWidth,
        scrollHeight: viewport.scrollHeight,
      };
    },
    scroll(axis: "x" | "y", value: number) {
      if (axis === "y") {
        viewport.scrollTop = value;
      } else {
        viewport.scrollLeft = value;
      }
    },
    trackLength(axis: "x" | "y") {
      const track = nodes.track ?? null;
      if (track === null) {
        return 0;
      }
      return axis === "y" ? track.clientHeight : track.clientWidth;
    },
    focusThumb() {
      nodes.thumb?.focus();
    },
    captureThumb(_axis: "x" | "y", pointerId: number) {
      nodes.thumb?.setPointerCapture?.(pointerId);
    },
    releaseThumb(_axis: "x" | "y", pointerId: number) {
      nodes.thumb?.releasePointerCapture?.(pointerId);
    },
  };
}

function element(box: Box): HTMLElement {
  const viewport = document.createElement("div");
  stub(viewport, "clientWidth", box.clientWidth ?? 0);
  stub(viewport, "clientHeight", box.clientHeight ?? 0);
  stub(viewport, "scrollWidth", box.scrollWidth ?? box.clientWidth ?? 0);
  stub(viewport, "scrollHeight", box.scrollHeight ?? box.clientHeight ?? 0);
  stub(viewport, "scrollTop", 0);
  stub(viewport, "scrollLeft", 0);
  document.body.append(viewport);
  return viewport;
}

function layout(viewport: HTMLElement, box: Box): void {
  stub(viewport, "clientWidth", box.clientWidth ?? 0);
  stub(viewport, "clientHeight", box.clientHeight ?? 0);
  stub(viewport, "scrollWidth", box.scrollWidth ?? box.clientWidth ?? 0);
  stub(viewport, "scrollHeight", box.scrollHeight ?? box.clientHeight ?? 0);
}

/** The tall case every test starts from: 400px of viewport, 1600px of content. */
function tall(instance: Instance, nodes: RenderedNodes = {}): HTMLElement {
  const viewport = element({ clientWidth: 400, clientHeight: 400, scrollWidth: 400, scrollHeight: 1600 });
  instance.api.attach(channelFor(viewport, nodes));
  instance.api.sync();
  return viewport;
}

function partOf(instance: Instance, name: string, scope: string) {
  const part = instance.part(name, { scope });
  if (part === undefined) {
    throw new Error('no "' + name + '" part for ' + scope);
  }
  return part;
}

/** A part as an element with its own listeners, as an adapter would render it. */
function render(instance: Instance, name: string, scope: string, children: readonly Node[] = []): HTMLElement {
  const part = partOf(instance, name, scope);
  const node = document.createElement(part.tag);
  for (const [key, value] of Object.entries(part.attrs)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const [type, handler] of Object.entries(part.on)) {
    node.addEventListener(type, handler);
  }
  for (const child of children) {
    node.append(child);
  }
  return node;
}

function scrollListener(instance: Instance): (event: Event) => void {
  const listener = instance.part("viewport")?.on["scroll"];
  if (listener === undefined) {
    throw new Error("the viewport has no scroll listener");
  }
  return listener;
}

function key(target: Element, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

function pointer(target: Element, type: string, at: { clientX?: number; clientY?: number }): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      ...at,
    }),
  );
}

describe("scroll-area primitive: structure", () => {
  it("is a named region whose bars are hidden until something overflows", () => {
    const instance = scrollAreaPrimitive({ label: "Activity" });
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["role"]).toBe("region");
    expect(root?.attrs["data-slot"]).toBe("scroll-area");
    expect(root?.attrs["aria-label"]).toBe("Activity");
    expect(root?.attrs["data-orientation"]).toBe("vertical");
    expect(root?.attrs["tabindex"]).toBeUndefined();
    expect(root?.attrs["style"]).toBe("position: relative");
    expect(instance.part("scrollbar", { scope: "y" })?.attrs["hidden"]).toBe(true);
    expect(instance.part("scrollbar", { scope: "x" })?.attrs["hidden"]).toBe(true);
  });

  it("leaves the region unnamed when the host gives no label", () => {
    expect(scrollAreaPrimitive().part("root")?.attrs["aria-label"]).toBeUndefined();
  });

  it("renders the viewport with the overflow policy and the bar's padding", () => {
    const instance = scrollAreaPrimitive({ scrollbarSize: 14 });
    const viewport = instance.part("viewport");
    expect(viewport?.attrs["data-viewport"]).toBe("");
    expect(viewport?.attrs["data-slot"]).toBe("scroll-area-viewport");
    expect(String(viewport?.attrs["style"])).toContain("overflow-y: auto");
    expect(String(viewport?.attrs["style"])).toContain("overflow-x: hidden");
    expect(String(viewport?.attrs["style"])).toContain("scrollbar-width: none");
    expect(String(viewport?.attrs["style"])).toContain("padding-right: 14px");
    expect(String(instance.part("scrollbar", { scope: "y" })?.attrs["style"])).toContain(
      "width: 14px",
    );
  });

  it("names the viewport from the host id, else from the adapter's seed", () => {
    const host = scrollAreaPrimitive({ id: "notes" });
    expect(host.part("viewport")?.attrs["id"]).toBe("notes");
    expect(host.part("thumb", { scope: "y" })?.attrs["aria-controls"]).toBe("notes");

    const seeded = scrollAreaPrimitive({ idSeed: "R3" });
    expect(seeded.part("viewport")?.attrs["id"]).toBe("ui-kit-scroll-area-R3");
    expect(seeded.part("thumb", { scope: "y" })?.attrs["aria-controls"]).toBe(
      "ui-kit-scroll-area-R3",
    );
  });

  it("adds the corner only when both bars exist", () => {
    expect(scrollAreaPrimitive().part("corner")).toBeUndefined();
    expect(scrollAreaPrimitive({ orientation: "both" }).part("corner")?.attrs["data-part"]).toBe(
      "corner",
    );
  });
});

describe("scroll-area primitive: geometry", () => {
  it("describes a quarter-length thumb over the scrollable range", () => {
    const instance = scrollAreaPrimitive();
    tall(instance);
    expect(instance.part("root")?.attrs["data-scrollable-y"]).toBe("");
    expect(instance.part("root")?.attrs["tabindex"]).toBe(0);
    const track = instance.part("scrollbar", { scope: "y" });
    expect(track?.attrs["hidden"]).toBeUndefined();
    const thumb = instance.part("thumb", { scope: "y" });
    expect(thumb?.attrs["role"]).toBe("scrollbar");
    expect(thumb?.attrs["aria-orientation"]).toBe("vertical");
    expect(thumb?.attrs["aria-valuemax"]).toBe(1200);
    expect(thumb?.attrs["aria-valuenow"]).toBe(0);
    expect(thumb?.attrs["tabindex"]).toBe(0);
    expect(String(thumb?.attrs["style"])).toContain("height: 25%");
    // Both bars are rendered; the axis this orientation excludes is hidden and
    // its thumb is not a tab stop.
    expect(instance.part("scrollbar", { scope: "x" })?.attrs["hidden"]).toBe(true);
    expect(instance.part("thumb", { scope: "x" })?.attrs["tabindex"]).toBeUndefined();
  });

  it("removes the tab stop and hides the bar when the content fits", () => {
    const instance = scrollAreaPrimitive();
    const viewport = element({ clientWidth: 400, clientHeight: 400, scrollWidth: 400, scrollHeight: 400 });
    instance.api.attach(channelFor(viewport));
    instance.api.sync();
    expect(instance.part("root")?.attrs["tabindex"]).toBeUndefined();
    expect(instance.part("scrollbar", { scope: "y" })?.attrs["hidden"]).toBe(true);
    expect(instance.part("thumb", { scope: "y" })?.attrs["aria-valuemax"]).toBe(0);
  });

  it("only counts the axes the orientation enables", () => {
    const instance = scrollAreaPrimitive({ orientation: "horizontal" });
    const viewport = element({ clientWidth: 400, clientHeight: 200, scrollWidth: 400, scrollHeight: 1600 });
    instance.api.attach(channelFor(viewport));
    instance.api.sync();
    expect(instance.part("root")?.attrs["tabindex"]).toBeUndefined();
    expect(instance.part("scrollbar", { scope: "y" })?.attrs["hidden"]).toBe(true);
  });
});

describe("scroll-area primitive: scroll reporting", () => {
  it("reflects the offset in the thumb and reports it once per frame", async () => {
    const reports: { x: number; y: number }[] = [];
    const instance = scrollAreaPrimitive({ onScroll: (position) => reports.push(position) });
    const viewport = tall(instance);

    viewport.scrollTop = 600;
    scrollListener(instance)(new Event("scroll"));
    // The frame has not run: the bars still describe the old position.
    expect(instance.part("root")?.attrs["data-scroll-y"]).toBe(0);
    expect(reports).toEqual([]);

    await frame();
    expect(instance.part("root")?.attrs["data-scroll-y"]).toBe(600);
    const thumb = instance.part("thumb", { scope: "y" });
    expect(String(thumb?.attrs["style"])).toContain("height: 25%");
    expect(String(thumb?.attrs["style"])).toContain("top: 37.5%");
    expect(thumb?.attrs["aria-valuenow"]).toBe(600);
    expect(reports).toEqual([{ x: 0, y: 600 }]);
  });

  it("coalesces a burst of scroll events into one frame and one report", async () => {
    const reports: { x: number; y: number }[] = [];
    const instance = scrollAreaPrimitive({ onScroll: (position) => reports.push(position) });
    const viewport = tall(instance);
    const onScroll = scrollListener(instance);

    viewport.scrollTop = 120;
    onScroll(new Event("scroll"));
    viewport.scrollTop = 640;
    onScroll(new Event("scroll"));
    viewport.scrollTop = 900;
    onScroll(new Event("scroll"));
    await frame();
    expect(reports).toEqual([{ x: 0, y: 900 }]);
    expect(instance.part("root")?.attrs["data-scroll-y"]).toBe(900);
  });

  it("does not report a frame whose position did not change", async () => {
    const reports: { x: number; y: number }[] = [];
    const instance = scrollAreaPrimitive({ onScroll: (position) => reports.push(position) });
    tall(instance);
    scrollListener(instance)(new Event("scroll"));
    await frame();
    expect(reports).toEqual([]);
  });
});

describe("scroll-area primitive: the api", () => {
  it("scrolls to a clamped offset and reports it", async () => {
    const reports: { x: number; y: number }[] = [];
    const instance = scrollAreaPrimitive({ onScroll: (position) => reports.push(position) });
    const viewport = tall(instance);

    instance.api.scrollTo({ y: 5000 });
    expect(viewport.scrollTop).toBe(1200);
    await frame();
    expect(reports).toEqual([{ x: 0, y: 1200 }]);
    expect(instance.api.position()).toEqual({ x: 0, y: 1200 });

    instance.api.scrollTo({ y: -10 });
    expect(viewport.scrollTop).toBe(0);
  });

  it("scrolls to the end on the enabled axes", () => {
    const instance = scrollAreaPrimitive({ orientation: "both" });
    const viewport = tall(instance);
    layout(viewport, { clientWidth: 400, clientHeight: 400, scrollWidth: 1600, scrollHeight: 1600 });
    instance.api.sync();
    instance.api.scrollToEnd();
    expect(viewport.scrollLeft).toBe(1200);
    expect(viewport.scrollTop).toBe(1200);
  });

  it("measures again on sync", () => {
    const instance = scrollAreaPrimitive();
    const viewport = tall(instance);
    stub(viewport, "scrollHeight", 400);
    instance.api.sync();
    expect(instance.part("scrollbar", { scope: "y" })?.attrs["hidden"]).toBe(true);
    stub(viewport, "scrollHeight", 1600);
    instance.api.sync();
    expect(instance.part("scrollbar", { scope: "y" })?.attrs["hidden"]).toBeUndefined();
  });

  it("releases the viewport on detach", async () => {
    const onScroll = vi.fn();
    const instance = scrollAreaPrimitive({ onScroll });
    const viewport = tall(instance);
    viewport.scrollTop = 300;
    scrollListener(instance)(new Event("scroll"));
    instance.api.attach(null);
    await frame();
    expect(onScroll).not.toHaveBeenCalled();
    expect(instance.api.position()).toEqual({ x: 0, y: 0 });
  });

  it("keeps a queued frame across a detach/reattach of the same element", async () => {
    // An adapter whose ref is re-created per render detaches and re-attaches the
    // viewport around every commit; a scroll report queued before that commit
    // must still run.
    const reports: { x: number; y: number }[] = [];
    const instance = scrollAreaPrimitive({ onScroll: (position) => reports.push(position) });
    const viewport = tall(instance);
    viewport.scrollTop = 600;
    scrollListener(instance)(new Event("scroll"));
    instance.api.attach(null);
    instance.api.attach(channelFor(viewport));
    await frame();
    expect(reports).toEqual([{ x: 0, y: 600 }]);
  });
});

describe("scroll-area primitive: keyboard", () => {
  it("scrolls the thumb with the arrows and Home/End", () => {
    const instance = scrollAreaPrimitive();
    const viewport = tall(instance);
    const thumb = render(instance, "thumb", "y");
    document.body.append(thumb);

    key(thumb, "ArrowDown");
    expect(viewport.scrollTop).toBe(40);
    key(thumb, "End");
    expect(viewport.scrollTop).toBe(1200);
    key(thumb, "Home");
    expect(viewport.scrollTop).toBe(0);
  });

  it("scrolls the region with the arrows and the paging keys", () => {
    const instance = scrollAreaPrimitive();
    const viewport = tall(instance);
    const root = render(instance, "root", "y");
    document.body.append(root);

    key(root, "ArrowDown");
    expect(viewport.scrollTop).toBe(40);
    key(root, "PageDown");
    expect(viewport.scrollTop).toBe(440);
    key(root, "PageUp");
    expect(viewport.scrollTop).toBe(40);
    key(root, "End");
    expect(viewport.scrollTop).toBe(1200);
    key(root, "Home");
    expect(viewport.scrollTop).toBe(0);
  });

  it("leaves the perpendicular axis alone", () => {
    const instance = scrollAreaPrimitive({ orientation: "vertical" });
    const viewport = tall(instance);
    const root = render(instance, "root", "y");
    document.body.append(root);
    key(root, "ArrowRight");
    expect(viewport.scrollLeft).toBe(0);
  });
});

describe("scroll-area primitive: pointer drag", () => {
  interface DragMount {
    readonly root: HTMLElement;
    readonly thumb: HTMLElement;
    readonly viewport: HTMLElement;
  }

  function dragMount(instance: Instance): DragMount {
    const nodes: RenderedNodes = {};
    const viewport = tall(instance, nodes);
    const thumb = render(instance, "thumb", "y");
    const track = render(instance, "scrollbar", "y", [thumb]);
    nodes.thumb = thumb;
    nodes.track = track;
    stub(track, "clientHeight", 400);
    const root = render(instance, "root", "y", [track]);
    document.body.append(root);
    return { root, thumb, viewport };
  }

  it("drags the thumb proportionally to the scroll range", async () => {
    const instance = scrollAreaPrimitive();
    const mounted = dragMount(instance);

    pointer(mounted.thumb, "pointerdown", { clientX: 0, clientY: 0 });
    expect(instance.part("root")?.attrs["data-dragging"]).toBe("");
    // 30px of a 300px travel over 1200px of scroll is 120px.
    pointer(mounted.thumb, "pointermove", { clientX: 0, clientY: 30 });
    expect(mounted.viewport.scrollTop).toBe(120);

    await frame();
    expect(String(instance.part("thumb", { scope: "y" })?.attrs["style"])).toContain("top: 7.5%");

    pointer(mounted.thumb, "pointerup", { clientX: 0, clientY: 30 });
    expect(instance.part("root")?.attrs["data-dragging"]).toBeUndefined();
    pointer(mounted.thumb, "pointermove", { clientX: 0, clientY: 200 });
    // The gesture is over: the pointer no longer moves the scroller.
    expect(mounted.viewport.scrollTop).toBe(120);
  });

  it("clamps a drag at the scroll limits", () => {
    const instance = scrollAreaPrimitive();
    const mounted = dragMount(instance);
    pointer(mounted.thumb, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(mounted.thumb, "pointermove", { clientX: 0, clientY: 4000 });
    expect(mounted.viewport.scrollTop).toBe(1200);
    pointer(mounted.thumb, "pointermove", { clientX: 0, clientY: -4000 });
    expect(mounted.viewport.scrollTop).toBe(0);
  });

  it("does not start a drag on a bar that has nothing to scroll", () => {
    const instance = scrollAreaPrimitive();
    const viewport = element({ clientWidth: 400, clientHeight: 400, scrollWidth: 400, scrollHeight: 400 });
    instance.api.attach(channelFor(viewport));
    instance.api.sync();
    const thumb = render(instance, "thumb", "y");
    const track = render(instance, "scrollbar", "y", [thumb]);
    const root = render(instance, "root", "y", [track]);
    document.body.append(root);

    pointer(thumb, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(thumb, "pointermove", { clientX: 0, clientY: 30 });
    expect(instance.part("root")?.attrs["data-dragging"]).toBeUndefined();
    expect(viewport.scrollTop).toBe(0);
  });
});
