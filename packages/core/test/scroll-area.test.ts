// The scroll area is a binding layer, so these tests assert the seam: what the
// bars show for a given box and scroll offset, what a pointer or key does to the
// scroller, and what stops happening after a dispose. The arithmetic that turns
// measurements into percentages is small enough to be read in the component, and
// each assertion below pairs a number with the DOM fact that depends on it.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { scrollArea } from "../src/components/scroll-area";
import type { ScrollPosition } from "../src/components/scroll-area";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof scrollArea>;
type Options = NonNullable<Parameters<typeof scrollArea>[0]>;

const instances: Instance[] = [];

/** Scroll reporting is batched through a scheduler frame, so a test waits one. */
const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 25);
  });

/** One frame plus the microtask flush that renders the new metrics. */
const settle = async (): Promise<void> => {
  await frame();
  flush();
};

function mount(options: Options = {}): Instance {
  const instance = scrollArea(options);
  document.body.append(instance.element);
  instances.push(instance);
  return instance;
}

function viewportOf(instance: Instance): HTMLElement {
  const viewport = instance.element.querySelector<HTMLElement>("[data-viewport]");
  if (viewport === null) throw new Error("the scroll area has no viewport");
  return viewport;
}

function trackOf(instance: Instance, axis: "vertical" | "horizontal"): HTMLElement | null {
  return instance.element.querySelector<HTMLElement>('[data-scrollbar][data-axis="' + axis + '"]');
}

function track(instance: Instance, axis: "vertical" | "horizontal"): HTMLElement {
  const element = trackOf(instance, axis);
  if (element === null) throw new Error("the scroll area has no " + axis + " bar");
  return element;
}

function thumbOf(instance: Instance, axis: "vertical" | "horizontal"): HTMLElement {
  const element = track(instance, axis).querySelector<HTMLElement>("[data-thumb]");
  if (element === null) throw new Error("the bar has no thumb");
  return element;
}

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

interface Box {
  readonly clientWidth?: number;
  readonly clientHeight?: number;
  readonly scrollWidth?: number;
  readonly scrollHeight?: number;
  /** Length of the bar's track, which decides how a drag maps to pixels. */
  readonly track?: number;
}

/**
 * jsdom lays nothing out, so a test declares the box the browser would have
 * measured: a viewport, its content, and the bar's track.
 */
function layout(instance: Instance, box: Box): void {
  const viewport = viewportOf(instance);
  stub(viewport, "clientWidth", box.clientWidth ?? 0);
  stub(viewport, "clientHeight", box.clientHeight ?? 0);
  stub(viewport, "scrollWidth", box.scrollWidth ?? box.clientWidth ?? 0);
  stub(viewport, "scrollHeight", box.scrollHeight ?? box.clientHeight ?? 0);
  stub(viewport, "scrollTop", 0);
  stub(viewport, "scrollLeft", 0);
  // Only the axes the orientation renders have a bar to measure.
  const long = box.track ?? box.clientHeight ?? 0;
  const wide = box.track ?? box.clientWidth ?? 0;
  const vertical = trackOf(instance, "vertical");
  if (vertical !== null) stub(vertical, "clientHeight", long);
  const horizontal = trackOf(instance, "horizontal");
  if (horizontal !== null) stub(horizontal, "clientWidth", wide);
  instance.api.sync();
  flush();
}

function scroll(instance: Instance, position: { x?: number; y?: number }): void {
  const viewport = viewportOf(instance);
  if (position.y !== undefined) viewport.scrollTop = position.y;
  if (position.x !== undefined) viewport.scrollLeft = position.x;
  viewport.dispatchEvent(new Event("scroll"));
}

function pointer(target: Element, type: string, at: { clientX: number; clientY: number }): void {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, ...at }),
  );
}

function key(target: Element, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

/** The vertical case every test starts from: 400px of viewport, 1600px of content. */
function tall(instance: Instance): void {
  layout(instance, { clientWidth: 400, clientHeight: 400, scrollWidth: 400, scrollHeight: 1600 });
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

describe("scroll-area rendering", () => {
  it("renders a named region with a viewport and one bar per scrollable axis", () => {
    const instance = mount({ label: "Activity" });
    tall(instance);
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("region");
    expect(root.getAttribute("tabindex")).toBe("0");
    expect(root.getAttribute("aria-label")).toBe("Activity");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("data-scrollable-y")).toBe("");

    const viewport = viewportOf(instance);
    expect(viewport.getAttribute("style")).toContain("overflow-y: auto");
    expect(viewport.getAttribute("style")).toContain("overflow-x: hidden");

    const vertical = track(instance, "vertical");
    expect(vertical.hasAttribute("hidden")).toBe(false);
    const thumb = thumbOf(instance, "vertical");
    expect(thumb.getAttribute("role")).toBe("scrollbar");
    expect(thumb.getAttribute("aria-orientation")).toBe("vertical");
    expect(thumb.getAttribute("aria-controls")).toBe(viewport.id);
    expect(thumb.getAttribute("aria-valuemax")).toBe("1200");
    expect(thumb.getAttribute("aria-valuenow")).toBe("0");
    expect(thumb.getAttribute("tabindex")).toBe("0");
    // Both bars are always rendered; the axis this orientation excludes is
    // hidden, and its thumb is not a tab stop because there is nothing to do.
    const horizontal = track(instance, "horizontal");
    expect(horizontal.hasAttribute("hidden")).toBe(true);
    expect(thumbOf(instance, "horizontal").hasAttribute("tabindex")).toBe(false);
  });

  it("leaves the region unnamed when the host gives no label", () => {
    const instance = mount();
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("renders both bars for the both orientation", () => {
    const instance = mount({ orientation: "both", label: "Canvas" });
    layout(instance, {
      clientWidth: 400,
      clientHeight: 400,
      scrollWidth: 1600,
      scrollHeight: 1600,
    });
    expect(trackOf(instance, "vertical")).not.toBeNull();
    expect(trackOf(instance, "horizontal")).not.toBeNull();
    expect(instance.element.getAttribute("data-scrollable-x")).toBe("");
    expect(instance.element.getAttribute("data-scrollable-y")).toBe("");
    expect(thumbOf(instance, "horizontal").getAttribute("aria-orientation")).toBe("horizontal");
  });

  it("hides the bar when the content fits", () => {
    const instance = mount();
    layout(instance, { clientWidth: 400, clientHeight: 400, scrollWidth: 400, scrollHeight: 400 });
    expect(track(instance, "vertical").hasAttribute("hidden")).toBe(true);
    expect(track(instance, "horizontal").hasAttribute("hidden")).toBe(true);
    expect(instance.element.hasAttribute("data-scrollable-y")).toBe(false);
    expect(thumbOf(instance, "vertical").getAttribute("aria-valuemax")).toBe("0");
  });

  it("is a tab stop only while its content overflows", () => {
    const instance = mount();
    layout(instance, { clientWidth: 400, clientHeight: 400, scrollWidth: 400, scrollHeight: 400 });
    // Nothing to scroll on the enabled axis: the region answers no key that a
    // keyboard user would press here, so it is not in the tab order.
    expect(instance.element.hasAttribute("tabindex")).toBe(false);

    stub(viewportOf(instance), "scrollHeight", 1600);
    instance.api.sync();
    flush();
    expect(instance.element.getAttribute("tabindex")).toBe("0");
  });

  it("removes the tab stop again when the content starts fitting", () => {
    const instance = mount();
    tall(instance);
    expect(instance.element.getAttribute("tabindex")).toBe("0");

    stub(viewportOf(instance), "scrollHeight", 200);
    instance.api.sync();
    flush();
    expect(instance.element.hasAttribute("tabindex")).toBe(false);
    expect(track(instance, "vertical").hasAttribute("hidden")).toBe(true);
  });

  it("has no tab stop when the overflowing axis is not enabled", () => {
    // 400px of content in a 200px-tall region, but the orientation only enables
    // the horizontal axis: the vertical overflow is hidden, so there is nothing
    // for the region's vertical keys to do.
    const instance = mount({ orientation: "horizontal" });
    layout(instance, { clientWidth: 400, clientHeight: 200, scrollWidth: 400, scrollHeight: 1600 });
    expect(instance.element.hasAttribute("tabindex")).toBe(false);
  });

  it("sizes the bars from the scrollbarSize prop", () => {
    const instance = mount({ scrollbarSize: 14 });
    tall(instance);
    expect(viewportOf(instance).getAttribute("style")).toContain("padding-right: 14px");
    expect(track(instance, "vertical").getAttribute("style")).toContain("width: 14px");
  });
});

describe("scroll-area scroll reporting", () => {
  it("reflects the scroll offset in the thumb and reports it once per frame", async () => {
    const reports: ScrollPosition[] = [];
    const instance = mount({ onScroll: (position) => reports.push(position) });
    tall(instance);

    scroll(instance, { y: 600 });
    // The frame has not run: the bars still describe the old position.
    expect(instance.element.getAttribute("data-scroll-y")).toBe("0");
    expect(reports).toEqual([]);

    await settle();
    expect(instance.element.getAttribute("data-scroll-y")).toBe("600");
    // A 400px viewport over 1600px of content is a quarter-length thumb; 600 of
    // 1200 scrollable pixels puts it halfway through the remaining track.
    const thumb = thumbOf(instance, "vertical");
    expect(thumb.getAttribute("style")).toContain("height: 25%");
    expect(thumb.getAttribute("style")).toContain("top: 37.5%");
    expect(thumb.getAttribute("aria-valuenow")).toBe("600");
    expect(reports).toEqual([{ x: 0, y: 600 }]);
  });

  it("coalesces a burst of scroll events into one frame and one report", async () => {
    const reports: ScrollPosition[] = [];
    const instance = mount({ onScroll: (position) => reports.push(position) });
    tall(instance);

    scroll(instance, { y: 120 });
    scroll(instance, { y: 640 });
    scroll(instance, { y: 900 });
    await settle();
    expect(reports).toEqual([{ x: 0, y: 900 }]);
    expect(instance.element.getAttribute("data-scroll-y")).toBe("900");
  });

  it("does not report a frame whose position did not change", async () => {
    const reports: ScrollPosition[] = [];
    const instance = mount({ onScroll: (position) => reports.push(position) });
    tall(instance);

    scroll(instance, { y: 0 });
    await settle();
    expect(reports).toEqual([]);
  });
});

describe("scroll-area keyboard", () => {
  it("scrolls with the arrows on the thumb, and Home/End go to the ends", async () => {
    const instance = mount();
    tall(instance);
    const thumb = thumbOf(instance, "vertical");

    key(thumb, "ArrowDown");
    expect(viewportOf(instance).scrollTop).toBe(40);
    await settle();

    key(thumb, "End");
    expect(viewportOf(instance).scrollTop).toBe(1200);
    await settle();
    expect(thumb.getAttribute("aria-valuenow")).toBe("1200");

    key(thumb, "Home");
    expect(viewportOf(instance).scrollTop).toBe(0);
  });

  it("scrolls the region with the arrows and paging keys", () => {
    const instance = mount();
    tall(instance);
    const root = instance.element;

    key(root, "ArrowDown");
    expect(viewportOf(instance).scrollTop).toBe(40);
    key(root, "PageDown");
    expect(viewportOf(instance).scrollTop).toBe(440);
    key(root, "PageUp");
    expect(viewportOf(instance).scrollTop).toBe(40);
    key(root, "End");
    expect(viewportOf(instance).scrollTop).toBe(1200);
    key(root, "Home");
    expect(viewportOf(instance).scrollTop).toBe(0);
  });

  it("leaves the perpendicular axis alone", () => {
    const instance = mount({ orientation: "vertical" });
    tall(instance);
    key(instance.element, "ArrowRight");
    expect(viewportOf(instance).scrollLeft).toBe(0);
  });
});

describe("scroll-area pointer drag", () => {
  it("drags the thumb proportionally to the scroll range", async () => {
    const instance = mount();
    tall(instance);
    const thumb = thumbOf(instance, "vertical");

    pointer(thumb, "pointerdown", { clientX: 0, clientY: 0 });
    expect(instance.element.getAttribute("data-dragging")).toBe("");
    // 30px of a 300px travel over 1200px of scroll is 120px.
    pointer(thumb, "pointermove", { clientX: 0, clientY: 30 });
    expect(viewportOf(instance).scrollTop).toBe(120);

    await settle();
    expect(thumbOf(instance, "vertical").getAttribute("style")).toContain("top: 7.5%");

    pointer(thumb, "pointerup", { clientX: 0, clientY: 30 });
    expect(instance.element.hasAttribute("data-dragging")).toBe(false);
    pointer(thumb, "pointermove", { clientX: 0, clientY: 200 });
    // The gesture is over: the pointer no longer moves the scroller.
    expect(viewportOf(instance).scrollTop).toBe(120);
  });

  it("clamps a drag at the scroll limits", () => {
    const instance = mount();
    tall(instance);
    const thumb = thumbOf(instance, "vertical");
    pointer(thumb, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(thumb, "pointermove", { clientX: 0, clientY: 4000 });
    expect(viewportOf(instance).scrollTop).toBe(1200);
    pointer(thumb, "pointermove", { clientX: 0, clientY: -4000 });
    expect(viewportOf(instance).scrollTop).toBe(0);
  });

  it("drags the horizontal thumb along the horizontal axis", () => {
    const instance = mount({ orientation: "horizontal" });
    layout(instance, {
      clientWidth: 400,
      clientHeight: 400,
      scrollWidth: 1600,
      scrollHeight: 400,
      track: 400,
    });
    const thumb = thumbOf(instance, "horizontal");
    pointer(thumb, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(thumb, "pointermove", { clientX: 30, clientY: 0 });
    expect(viewportOf(instance).scrollLeft).toBe(120);
  });

  it("does not start a drag on a bar that has nothing to scroll", () => {
    const instance = mount();
    layout(instance, { clientWidth: 400, clientHeight: 400, scrollWidth: 400, scrollHeight: 400 });
    const thumb = thumbOf(instance, "vertical");
    pointer(thumb, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(thumb, "pointermove", { clientX: 0, clientY: 30 });
    expect(instance.element.hasAttribute("data-dragging")).toBe(false);
    expect(viewportOf(instance).scrollTop).toBe(0);
  });
});

describe("scroll-area api", () => {
  it("scrolls to a clamped offset and reports it", async () => {
    const reports: ScrollPosition[] = [];
    const instance = mount({ onScroll: (position) => reports.push(position) });
    tall(instance);

    instance.api.scrollTo({ y: 5000 });
    expect(viewportOf(instance).scrollTop).toBe(1200);
    await settle();
    expect(reports).toEqual([{ x: 0, y: 1200 }]);
    expect(instance.api.position()).toEqual({ x: 0, y: 1200 });

    instance.api.scrollTo({ y: -10 });
    expect(viewportOf(instance).scrollTop).toBe(0);
  });

  it("re-measures the bars on sync", () => {
    const instance = mount();
    layout(instance, { clientWidth: 400, clientHeight: 400, scrollWidth: 400, scrollHeight: 400 });
    expect(track(instance, "vertical").hasAttribute("hidden")).toBe(true);

    stub(viewportOf(instance), "scrollHeight", 1600);
    instance.api.sync();
    flush();
    expect(track(instance, "vertical").hasAttribute("hidden")).toBe(false);
  });
});

describe("scroll-area dispose", () => {
  it("stops listening to scroll", async () => {
    const reports: ScrollPosition[] = [];
    const instance = mount({ onScroll: (position) => reports.push(position) });
    tall(instance);
    scroll(instance, { y: 300 });
    await settle();
    expect(reports).toHaveLength(1);

    instance.dispose();
    scroll(instance, { y: 900 });
    await settle();
    expect(reports).toHaveLength(1);
    expect(instance.element.getAttribute("data-scroll-y")).toBe("300");
    expect(instance.api.position()).toEqual({ x: 0, y: 900 });
  });
});
