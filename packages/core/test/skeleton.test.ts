import { afterEach, describe, expect, it } from "vite-plus/test";
import { safeLength, skeleton, skeletonLines } from "../src/components/skeleton";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof skeleton>[0] = {}) {
  const instance = skeleton(options);
  document.body.append(instance.element);
  return instance;
}

describe("skeletonLines", () => {
  it("never renders fewer than one line", () => {
    expect(skeletonLines(0)).toBe(1);
    expect(skeletonLines(-4)).toBe(1);
    expect(skeletonLines(Number.NaN)).toBe(1);
    expect(skeletonLines(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("truncates a fractional count instead of rounding it", () => {
    expect(skeletonLines(2.7)).toBe(2);
    expect(skeletonLines(3)).toBe(3);
  });
});

describe("safeLength", () => {
  it("accepts the units the kit documents", () => {
    for (const value of ["12", "12px", "60%", "2.5rem", "10ch", " 40vw "]) {
      expect(safeLength(value)).toBe(value.trim());
    }
  });

  it("drops a value that is not a length", () => {
    for (const value of ["", "calc(100% - 1px)", "12px; background: red", "auto", "1e3px"]) {
      expect(safeLength(value)).toBeUndefined();
    }
  });
});

describe("skeleton", () => {
  it("is invisible to assistive technology whatever it shows", () => {
    const instance = mount({ shape: "circular" });
    expect(instance.element.getAttribute("aria-hidden")).toBe("true");
    expect(instance.element.hasAttribute("role")).toBe(false);
  });

  it("renders one box for every shape but a multi-line text", () => {
    expect(mount({ shape: "rectangular", lines: 5 }).element.children).toHaveLength(0);
    expect(mount({ shape: "circular" }).element.children).toHaveLength(0);
    expect(mount({ lines: 1 }).element.children).toHaveLength(0);
    const text = mount({ lines: 3 }).element;
    expect(text.querySelectorAll("[data-slot=skeleton-line]")).toHaveLength(3);
    expect(text.getAttribute("data-lines")).toBe("3");
  });

  it("writes only the lengths a stylesheet may carry", () => {
    const sized = mount({ width: "60%", height: "1.5rem" }).element;
    expect(sized.getAttribute("style")).toBe("width: 60%; height: 1.5rem");
    const rejected = mount({ width: "12px; background: red" }).element;
    expect(rejected.hasAttribute("style")).toBe(false);
  });

  it("drops the shimmer marker when asked to be still", () => {
    expect(mount().element.hasAttribute("data-animated")).toBe(true);
    expect(mount({ animated: false }).element.hasAttribute("data-animated")).toBe(false);
  });
});
