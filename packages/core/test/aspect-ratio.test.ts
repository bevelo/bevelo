import { afterEach, describe, expect, it } from "vite-plus/test";
import { aspectRatio, usableRatio } from "../src/components/aspect-ratio";
import { flush } from "../src/signal";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof aspectRatio>[0] = {}) {
  const instance = aspectRatio(options);
  document.body.append(instance.element);
  return instance;
}

describe("usableRatio", () => {
  it("accepts the ratios a frame can hold", () => {
    expect(usableRatio(1)).toBe(true);
    expect(usableRatio(16 / 9)).toBe(true);
    expect(usableRatio(0.25)).toBe(true);
  });

  it("refuses the ones that cannot hold a box", () => {
    expect(usableRatio(0)).toBe(false);
    expect(usableRatio(-1)).toBe(false);
    expect(usableRatio(Number.NaN)).toBe(false);
    expect(usableRatio(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("aspect-ratio", () => {
  it("writes the ratio CSS takes and reports it", () => {
    const element = mount({ ratio: 1.7777 }).element;
    expect(element.getAttribute("style")).toBe("aspect-ratio: 1.7777");
    expect(element.getAttribute("data-ratio")).toBe("1.7777");
    expect(element.hasAttribute("data-unusable-ratio")).toBe(false);
  });

  it("writes no style for a ratio that cannot hold a box", () => {
    const element = mount({ ratio: 0 }).element;
    expect(element.hasAttribute("style")).toBe(false);
    expect(element.hasAttribute("data-ratio")).toBe(false);
    expect(element.hasAttribute("data-unusable-ratio")).toBe(true);
  });

  it("re-renders from a usable ratio to an unusable one and back", () => {
    const instance = mount({ ratio: 2 });
    instance.update({ ratio: -3 });
    flush();
    expect(instance.element.hasAttribute("style")).toBe(false);
    instance.update({ ratio: 2 });
    flush();
    expect(instance.element.getAttribute("style")).toBe("aspect-ratio: 2");
  });

  it("renders the host's content inside the frame, through a slot", () => {
    const instance = mount({ ratio: 1, children: ["inside"] });
    expect(instance.element.textContent).toBe("inside");
    expect(instance.slots?.content).toBe(instance.element.querySelector("[data-slot=content]"));
  });
});
