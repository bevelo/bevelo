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
  document.documentElement.removeAttribute("dir");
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

  it("computes a function-valued offset from the measured boxes", () => {
    const result = computePosition({
      anchor,
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom",
      offset: (context) => context.anchor.width / 2,
    });
    // 100 + 20 + 40 = 160
    expect(result).toEqual({ x: 140, y: 160, placement: "bottom" });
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

  it("stays on the roomier side when neither preferred nor opposite fits", () => {
    // An anchor taller than the free space above and below it.
    //
    // A menu with no room above or below belongs on its side, which is what
    // solvePosition in foundation/popups decides. The roomier side is "bottom" here, and the box
    // stays attached to the anchor instead of being lifted over its trigger.
    const result = computePosition({
      anchor: anchorAt(150, 20, 80, 240),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "top",
    });
    expect(result.placement).toBe("bottom");
    // 150 + (80 - 100) / 2 = 140, 20 + 240 + 8 = 268.
    expect(result.x).toBe(140);
    expect(result.y).toBe(268);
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

  it("clamps the cross axis but never lifts the box over its anchor", () => {
    // A floating element almost as large as the viewport cannot fit on any side.
    // Only the cross axis is clamped; the side the placement chose is not, because
    // a box too tall for its side has to stay attached to its anchor and report
    // the overflow. The old engine clamped both axes and put the menu over its own
    // trigger.
    const result = computePosition({
      anchor: anchorAt(0, 0, 400, 300),
      floating: { width: 390, height: 290 },
      viewport: VIEWPORT,
      placement: "bottom",
    });
    expect(result.placement).toBe("bottom");
    expect(result.x).toBe(DEFAULT_PADDING);
    // Below the anchor: 0 + 300 + 8.
    expect(result.y).toBe(308);
  });

  it("leaves with its anchor instead of parking at the boundary edge", () => {
    // The anchor has scrolled out of the viewport to the left. Clamping alone
    // would put the panel at the padded edge, detached from the element it
    // belongs to; the solver limits the shift to the anchor's own span.
    const result = computePosition({
      anchor: anchorAt(-500, 100),
      floating: FLOATING,
      viewport: VIEWPORT,
      placement: "bottom-start",
    });
    // Clamped to 8, then held inside [anchor.x - width, anchor.x + anchor.width]:
    // -500 + 80 = -420.
    expect(result.x).toBe(-420);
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

/** Where the binding put the element: its left and top margins, each canceled by the opposite one. */
function placeOf(el: HTMLElement): string {
  const { marginLeft, marginTop, marginRight, marginBottom } = el.style;
  expect(parseFloat(marginRight) + parseFloat(marginLeft)).toBe(0);
  expect(parseFloat(marginBottom) + parseFloat(marginTop)).toBe(0);
  return `${marginLeft} ${marginTop}`;
}

describe("positionElement binding", () => {
  function setup(placement: Placement = "bottom") {
    const anchor = document.createElement("button");
    const floating = document.createElement("div");
    document.body.append(anchor, floating);
    anchor.getBoundingClientRect = () => rect(150, 100, 80, 20);
    floating.getBoundingClientRect = () => rect(0, 0, 100, 50);
    return { anchor, floating, placement };
  }

  it("writes the margins and data-placement immediately", () => {
    const { anchor, floating, placement } = setup();
    const binding = positionElement(anchor, floating, { placement });
    expect(placeOf(floating)).toBe("140px 128px");
    expect(floating.getAttribute("data-placement")).toBe("bottom");
    // The split vocabulary is published too, so a stylesheet can select on the
    // side and alignment the solver actually used rather than parse placement.
    expect(floating.getAttribute("data-side")).toBe("bottom");
    expect(floating.getAttribute("data-align")).toBe("center");
    expect(binding.placement()).toBe("bottom");
    binding.destroy();
  });

  it("resolves a logical inline side from the writing direction", () => {
    document.documentElement.setAttribute("dir", "rtl");
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "inline-end" });
    // RTL inline-end is the physical left side: 150 - 100 - 8 = 42.
    expect(placeOf(floating)).toBe("42px 85px");
    expect(floating.getAttribute("data-placement")).toBe("inline-end");
    expect(floating.getAttribute("data-side")).toBe("inline-end");
    expect(binding.placement()).toBe("inline-end");
    binding.destroy();
  });

  it("resolves start alignment from the writing direction", () => {
    document.documentElement.setAttribute("dir", "rtl");
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "bottom-start" });
    // RTL bottom-start is the anchor's physical right edge: 150 + 80 - 100 = 130.
    expect(placeOf(floating)).toBe("130px 128px");
    expect(floating.getAttribute("data-align")).toBe("start");
    expect(binding.placement()).toBe("bottom-start");
    binding.destroy();
  });

  it("shifts along the anchor for alignOffset", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, {
      placement: "bottom-start",
      alignOffset: 12,
    });
    // Start alignment puts the box at the anchor's left edge (150), then the
    // inset moves it inward.
    expect(placeOf(floating)).toBe("162px 128px");
    binding.destroy();
  });

  it("computes offsets from the current measurements on every update", () => {
    const { anchor, floating } = setup();
    let multiplier = 1;
    const contextCalls: string[] = [];
    const binding = positionElement(anchor, floating, {
      placement: "bottom-start",
      offset: (context) => {
        contextCalls.push(`${context.side}:${context.anchor.width}x${context.floating.width}`);
        return context.anchor.width / 2;
      },
      alignOffset: (context) => context.floating.width / 10 * multiplier,
    });
    // Gap: 100 + 20 + 40 = 160. Cross shift: 150 + 10 = 160.
    expect(placeOf(floating)).toBe("160px 160px");

    multiplier = 2;
    binding.update();
    expect(placeOf(floating)).toBe("170px 160px");
    expect(contextCalls.length).toBeGreaterThan(1);
    expect(contextCalls[0]).toBe("bottom:80x100");
    binding.destroy();
  });

  it("positions against a virtual anchor rectangle", () => {
    const { floating } = setup();
    const virtualAnchor = {
      getBoundingClientRect: () => rect(150, 100, 80, 20),
    };
    const binding = positionElement(virtualAnchor, floating, { placement: "bottom" });
    expect(placeOf(floating)).toBe("140px 128px");
    expect(floating.getAttribute("data-placement")).toBe("bottom");
    binding.destroy();
  });

  it("keeps a zero-size virtual anchor and follows its moving rectangle", () => {
    const { floating } = setup();
    let box = rect(150, 100, 0, 0);
    const virtualAnchor = {
      getBoundingClientRect: () => box,
    };
    const binding = positionElement(virtualAnchor, floating, {
      placement: "bottom-start",
      offset: 4,
    });
    expect(placeOf(floating)).toBe("150px 104px");

    box = rect(220, 140, 0, 0);
    binding.update();
    expect(placeOf(floating)).toBe("220px 144px");
    binding.destroy();
  });

  it("positions against a viewport point", () => {
    const { floating } = setup();
    const point = { x: 150, y: 100 };
    const binding = positionElement(point, floating, {
      placement: "bottom-start",
      offset: 4,
    });
    expect(placeOf(floating)).toBe("150px 104px");

    point.x = 220;
    point.y = 140;
    binding.update();
    expect(placeOf(floating)).toBe("220px 144px");
    binding.destroy();
  });

  it("resolves a CSS selector anchor on every update", () => {
    const { floating } = setup();
    const first = document.createElement("button");
    const second = document.createElement("button");
    first.dataset.anchor = "";
    document.body.append(first, second);
    first.getBoundingClientRect = () => rect(150, 100, 80, 20);
    second.getBoundingClientRect = () => rect(220, 100, 80, 20);
    const binding = positionElement("[data-anchor]", floating, { placement: "bottom" });
    expect(placeOf(floating)).toBe("140px 128px");

    delete first.dataset.anchor;
    second.dataset.anchor = "";
    binding.update();
    expect(placeOf(floating)).toBe("210px 128px");
    binding.destroy();
  });

  it("follows the element inside a reference cell", () => {
    const { floating } = setup();
    const first = document.createElement("button");
    const second = document.createElement("button");
    document.body.append(first, second);
    first.getBoundingClientRect = () => rect(150, 100, 80, 20);
    second.getBoundingClientRect = () => rect(220, 100, 80, 20);
    const reference = { current: first };
    const binding = positionElement(reference, floating, { placement: "bottom" });
    expect(placeOf(floating)).toBe("140px 128px");

    reference.current = second;
    binding.update();
    expect(placeOf(floating)).toBe("210px 128px");
    binding.destroy();
  });

  it("positions the arrow along the anchor-facing edge and clears its clamp flag", () => {
    const { anchor, floating } = setup();
    const arrow = document.createElement("div");
    document.body.append(arrow);
    arrow.getBoundingClientRect = () => rect(0, 0, 8, 8);
    const binding = positionElement(anchor, floating, {
      placement: "bottom",
      arrow: () => arrow,
      arrowPadding: 6,
    });
    // Anchor centre 190 minus the box's left edge 140 minus half the arrow.
    expect(arrow.style.position).toBe("absolute");
    expect(arrow.style.left).toBe("46px");
    expect(arrow.getAttribute("data-side")).toBe("bottom");
    expect(arrow.getAttribute("data-align")).toBe("center");
    expect(arrow.hasAttribute("data-arrow-clamped")).toBe(false);
    binding.destroy();
  });

  it("uses a host collision boundary instead of the viewport", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, {
      placement: "bottom",
      boundary: () => ({ x: 0, y: 0, width: 300, height: 200 }),
    });
    // 200 - 8 - (100 + 20 + 8) leaves 64px below the anchor, and the cross axis
    // is the boundary's padded width rather than the viewport's.
    expect(floating.style.getPropertyValue("--available-width")).toBe(`${300 - 16}px`);
    expect(floating.style.getPropertyValue("--available-height")).toBe("64px");
    binding.destroy();
  });

  it("publishes the room the chosen side leaves for a stylesheet to cap with", () => {
    const { anchor, floating, placement } = setup();
    const binding = positionElement(anchor, floating, { placement });
    // jsdom's window is 1024x768. Below the anchor there is 768 - 8 - (100 + 20 +
    // 8) = 632px of room, and the cross axis gets the padded viewport width. The
    // numbers are solveSize's; the engine only writes them down.
    expect(floating.style.getPropertyValue("--available-height")).toBe("632px");
    expect(floating.style.getPropertyValue("--available-width")).toBe(`${window.innerWidth - 16}px`);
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
    expect(placeOf(floating)).toBe("90px 28px");
    binding.destroy();
  });

  it("repositions on a window resize", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "bottom" });
    window.innerWidth = 200;
    window.dispatchEvent(new Event("resize"));
    expect(floating.getAttribute("data-placement")).toBe("bottom");
    expect(placeOf(floating)).toBe("92px 128px");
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
    expect(placeOf(floating)).toBe("90px 28px");

    binding.destroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("positions in a document with no window instead of refusing", () => {
    // No defaultView means no viewport to fit into: the boundary is empty, the
    // solver flips above the anchor (the only side with room) and holds the box
    // within the anchor's span. The answer is still a position — an overlay that
    // threw here would break a detached-document render.
    const detached = document.implementation.createHTMLDocument("detached");
    const anchor = detached.createElement("button");
    const floating = detached.createElement("div");
    anchor.getBoundingClientRect = () => rect(150, 100, 80, 20);
    floating.getBoundingClientRect = () => rect(0, 0, 100, 50);
    const binding = positionElement(anchor, floating, { placement: "bottom" });
    expect(floating.getAttribute("data-placement")).toBe("top");
    expect(placeOf(floating)).toBe("50px 42px");
    binding.destroy();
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
    const written = placeOf(floating);
    binding.destroy();
    anchor.getBoundingClientRect = () => rect(100, 0, 80, 20);
    window.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("resize"));
    expect(placeOf(floating)).toBe(written);
  });

  it("can be destroyed twice and updated after destroy without writing", () => {
    const { anchor, floating } = setup();
    const binding = positionElement(anchor, floating, { placement: "bottom" });
    const written = placeOf(floating);
    binding.destroy();
    binding.destroy();
    anchor.getBoundingClientRect = () => rect(100, 0, 80, 20);
    binding.update();
    expect(placeOf(floating)).toBe(written);
  });
});
