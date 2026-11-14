import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  computePosition,
  DEFAULT_OFFSET,
  DEFAULT_PADDING,
  PLACEMENTS,
  positionElement,
} from "../src/engines/positioning";
import type { Placement, Rect } from "../src/engines/positioning";

const FLOATING = { width: 100, height: 50 };
const VIEWPORT = { width: 400, height: 300 };

function anchorAt(x: number, y: number, width = 80, height = 20): Rect {
  return { x, y, width, height };
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

afterEach(() => {
  document.body.innerHTML = "";
  window.innerWidth = 1024;
  window.innerHeight = 768;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("computePosition placement coordinates", () => {
  const anchor = anchorAt(150, 100);

  it("centres the floating element under the anchor for bottom", () => {
    const result = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom",
    });
    // 150 + (80 - 100) / 2 = 140, 100 + 20 + 8 = 128
    expect(result).toEqual({ x: 140, y: 128, placement: "bottom" });
  });

  it("centres above the anchor for top", () => {
    const result = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "top",
    });
    expect(result).toEqual({ x: 140, y: 42, placement: "top" });
  });

  it("places the floating element to the right of the anchor", () => {
    const result = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "right",
    });
    // 150 + 80 + 8 = 238, 100 + (20 - 50) / 2 = 85
    expect(result).toEqual({ x: 238, y: 85, placement: "right" });
  });

  it("places the floating element to the left of the anchor", () => {
    const result = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "left",
    });
    // 150 - 100 - 8 = 42
    expect(result).toEqual({ x: 42, y: 85, placement: "left" });
  });

  it("aligns the leading edge for -start placements", () => {
    const result = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom-start",
    });
    expect(result).toEqual({ x: 150, y: 128, placement: "bottom-start" });
  });

  it("aligns the trailing edge for -end placements", () => {
    const result = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom-end",
    });
    // 150 + 80 - 100 = 130
    expect(result).toEqual({ x: 130, y: 128, placement: "bottom-end" });
  });

  it("aligns on the cross axis for horizontal -start and -end placements", () => {
    const start = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "left-start",
    });
    const end = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "right-end",
    });
    expect(start).toEqual({ x: 42, y: 100, placement: "left-start" });
    expect(end).toEqual({ x: 238, y: 70, placement: "right-end" });
  });

  it("supports all twelve placements", () => {
    for (const placement of PLACEMENTS) {
      const result = computePosition({
        anchor,
        floating: FLOATING,
        viewport: VIEWPORT,
        placement,
      });
      expect(result.placement).toBe(placement);
      expect(Number.isFinite(result.x)).toBe(true);
      expect(Number.isFinite(result.y)).toBe(true);
    }
  });
});

describe("computePosition flipping", () => {
  it("flips a top placement to bottom when the anchor is near the top edge", () => {
    const result = computePosition({
      anchor: anchorAt(150, 4),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "top",
    });
    expect(result.placement).toBe("bottom");
    // 4 + 20 + 8 = 32
    expect(result.y).toBe(32);
  });

  it("flips a left placement to right when there is no room on the left", () => {
    const result = computePosition({
      anchor: anchorAt(40, 100, 40),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "left",
    });
    expect(result.placement).toBe("right");
    expect(result.x).toBe(88);
  });

  it("falls back to a perpendicular side when neither preferred nor opposite fits", () => {
    const result = computePosition({
      // An anchor taller than the free space above and below it.
      anchor: anchorAt(150, 20, 80, 240),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "top",
    });
    expect(result.placement).toBe("right");
    expect(result.x).toBe(238);
    expect(result.y).toBe(115);
  });

  it("keeps the alignment when it flips", () => {
    const result = computePosition({
      anchor: anchorAt(20, 4),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "top-start",
    });
    expect(result.placement).toBe("bottom-start");
  });

  it("does not flip for a cross-axis overflow that shifting can fix", () => {
    const result = computePosition({
      anchor: anchorAt(300, 100),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom-start",
    });
    expect(result.placement).toBe("bottom-start");
    expect(result.y).toBe(128);
    expect(result.x).toBe(VIEWPORT.width - FLOATING.width - DEFAULT_PADDING);
  });
});

describe("computePosition shifting", () => {
  it("shifts along the cross axis so a start-aligned element stays inside padding", () => {
    const result = computePosition({
      anchor: anchorAt(300, 100),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom-start",
    });
    // Preferred left edge 300 would overflow 400 - 100 - 8 = 292.
    expect(result).toEqual({ x: 292, y: 128, placement: "bottom-start" });
  });

  it("shifts the other way for an end-aligned element near the left edge", () => {
    const result = computePosition({
      anchor: anchorAt(-20, 100),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom-end",
    });
    expect(result.x).toBe(DEFAULT_PADDING);
  });

  it("clamps both axes when no side has room", () => {
    // A floating element almost as large as the viewport cannot fit on any side.
    const result = computePosition({
      anchor: anchorAt(0, 0, 400, 300),
      floating: { width: 390, height: 290 },
      viewport: VIEWPORT,
      placement: "bottom",
    });
    expect(result.placement).toBe("bottom");
    expect(result.x).toBe(DEFAULT_PADDING);
    expect(result.y).toBe(DEFAULT_PADDING);
  });

  it("keeps a leading edge on screen when the floating element is wider than the viewport", () => {
    const result = computePosition({
      anchor: anchorAt(10, 100),
      floating: { width: 500, height: 50 },
      viewport: VIEWPORT,
      placement: "bottom-start",
    });
    expect(result.x).toBe(DEFAULT_PADDING);
  });
});

describe("computePosition offset and padding", () => {
  it("defaults the gap to eight pixels", () => {
    expect(DEFAULT_OFFSET).toBe(8);
    const result = computePosition({
      anchor: anchorAt(150, 100),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom",
    });
    expect(result.y).toBe(128);
  });

  it("honours a custom offset", () => {
    const result = computePosition({
      anchor: anchorAt(150, 100),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom",
      offset: 20,
    });
    expect(result.y).toBe(140);
  });

  it("honours custom padding in the shift clamp", () => {
    const result = computePosition({
      anchor: anchorAt(300, 100),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom-start",
      padding: 20,
    });
    expect(result.x).toBe(VIEWPORT.width - FLOATING.width - 20);
    expect(DEFAULT_PADDING).toBe(8);
  });

  it("treats padding as part of the flip test", () => {
    // top edge lands at 60 - 50 - 8 = 2: inside the viewport, but inside the
    // padding only when padding is 0.
    const loose = computePosition({
      anchor: anchorAt(150, 60),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "top",
      padding: 0,
    });
    const strict = computePosition({
      anchor: anchorAt(150, 60),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "top",
      padding: 8,
    });
    expect(loose.placement).toBe("top");
    expect(strict.placement).toBe("bottom");
  });
});

describe("positionElement binding", () => {
  function setup(placement: Placement = "bottom") {
    const anchor = document.createElement("button");
    const floating = document.createElement("div");
    document.body.append(anchor, floating);
    anchor.getBoundingClientRect = () => rect(150, 100, 80, 20);
    floating.getBoundingClientRect = () => rect(0, 0, 100, 50);
    return { anchor, floating, placement };
  }

  it("writes the transform and data-placement immediately", () => {
    const { anchor, floating, placement } = setup();
    const binding = positionElement(anchor, floating, { placement });
    expect(floating.style.transform).toBe("translate(140px, 128px)");
    expect(floating.getAttribute("data-placement")).toBe("bottom");
    expect(binding.placement()).toBe("bottom");
    binding.destroy();
  });

  it("reports the placement it actually used after a flip", () => {
    const { anchor, floating } = setup();
    anchor.getBoundingClientRect = () => rect(150, 0, 80, 20);
    const binding = positionElement(anchor, floating, { placement: "top" });
    expect(binding.placement()).toBe("bottom");
    expect(floating.getAttribute("data-placement")).toBe("bottom");
    binding.destroy();
  });

  it("repositions when the anchor moves and a scroll event arrives", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "bottom" });
    anchor.getBoundingClientRect = () => rect(100, 0, 80, 20);
    window.dispatchEvent(new Event("scroll"));
    expect(floating.style.transform).toBe("translate(90px, 28px)");
    binding.destroy();
  });

  it("repositions on a window resize", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "bottom" });
    window.innerWidth = 200;
    window.dispatchEvent(new Event("resize"));
    expect(floating.getAttribute("data-placement")).toBe("bottom");
    expect(floating.style.transform).toBe("translate(92px, 128px)");
    binding.destroy();
  });

  it("uses one ResizeObserver on the floating element and updates on resize", () => {
    const callbacks: ResizeObserverCallback[] = [];
    const observe = vi.fn();
    const disconnect = vi.fn();
    class FakeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        callbacks.push(callback);
      }
      observe = observe;
      unobserve = vi.fn();
      disconnect = disconnect;
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);

    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "bottom" });
    expect(callbacks).toHaveLength(1);
    expect(observe).toHaveBeenCalledWith(floating);

    anchor.getBoundingClientRect = () => rect(100, 0, 80, 20);
    callbacks[0]?.([], {} as ResizeObserver);
    expect(floating.style.transform).toBe("translate(90px, 28px)");

    binding.destroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("defaults to a bottom placement", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating);
    expect(floating.getAttribute("data-placement")).toBe("bottom");
    binding.destroy();
  });

  it("stops listening after destroy", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "bottom" });
    const written = floating.style.transform;
    binding.destroy();
    anchor.getBoundingClientRect = () => rect(100, 0, 80, 20);
    window.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("resize"));
    expect(floating.style.transform).toBe(written);
  });

  it("can be destroyed twice and updated after destroy without writing", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "bottom" });
    const written = floating.style.transform;
    binding.destroy();
    binding.destroy();
    anchor.getBoundingClientRect = () => rect(100, 0, 80, 20);
    binding.update();
    expect(floating.style.transform).toBe(written);
  });
});
