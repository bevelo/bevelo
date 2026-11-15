import { afterEach, describe, expect, it } from "vite-plus/test";
import { meter, meterRegions, meterState } from "../src/components/meter";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof meter>[0] = {}) {
  const instance = meter(options);
  document.body.append(instance.element);
  return instance;
}

const stateOf = (instance: ReturnType<typeof mount>): string | null =>
  instance.element.getAttribute("data-state");

describe("meterRegions", () => {
  it("defaults low, high and optimum to the range", () => {
    expect(meterRegions({ min: 0, max: 100 })).toEqual({
      min: 0,
      max: 100,
      low: 0,
      high: 100,
      optimum: 50,
    });
  });

  it("clamps thresholds into the range and orders them", () => {
    expect(meterRegions({ min: 0, max: 100, low: -10, high: 300 })).toEqual({
      min: 0,
      max: 100,
      low: 0,
      high: 100,
      optimum: 50,
    });
    expect(meterRegions({ min: 0, max: 100, low: 80, high: 20 })).toMatchObject({
      low: 20,
      high: 80,
      optimum: 50,
    });
  });

  it("keeps a host optimum inside the range", () => {
    expect(meterRegions({ min: 10, max: 20, low: 12, high: 18, optimum: 30 }).optimum).toBe(20);
  });
});

describe("meterState", () => {
  it("uses the HTML regions: optimum below low", () => {
    const regions = meterRegions({ min: 0, max: 100, low: 30, high: 70, optimum: 10 });
    expect(meterState(10, regions)).toBe("optimal");
    expect(meterState(50, regions)).toBe("suboptimal");
    expect(meterState(90, regions)).toBe("critical");
  });

  it("uses the HTML regions: optimum above high", () => {
    const regions = meterRegions({ min: 0, max: 100, low: 30, high: 70, optimum: 90 });
    expect(meterState(90, regions)).toBe("optimal");
    expect(meterState(50, regions)).toBe("suboptimal");
    expect(meterState(10, regions)).toBe("critical");
  });

  it("uses the HTML regions: optimum in the middle", () => {
    const regions = meterRegions({ min: 0, max: 100, low: 30, high: 70 });
    expect(meterState(50, regions)).toBe("optimal");
    expect(meterState(20, regions)).toBe("critical");
    expect(meterState(80, regions)).toBe("critical");
  });
});

describe("meter parts", () => {
  it("renders the track and the bar inside it", () => {
    const instance = mount({ value: 40 });
    const element = instance.element;
    const track = element.querySelector<HTMLElement>('[data-part="track"]');
    const bar = element.querySelector<HTMLElement>('[data-part="bar"]');
    expect(track?.tagName).toBe("SPAN");
    expect(bar?.tagName).toBe("SPAN");
    expect(track?.parentElement).toBe(element);
    expect(bar?.parentElement).toBe(track);
    expect(bar?.getAttribute("data-percent")).toBe("40");
    expect(track?.hasAttribute("data-percent")).toBe(false);
    for (const part of [track, bar]) {
      expect(part?.hasAttribute("role")).toBe(false);
      expect(part?.getAttribute("aria-hidden")).toBe("true");
    }
    // The root is still the role=meter element and carries no marker.
    expect(element.getAttribute("role")).toBe("meter");
    expect(element.hasAttribute("data-part")).toBe(false);
  });

  it("moves the bar with the value and leaves the state on the root", () => {
    const instance = mount({ value: 10, low: 20, high: 80 });
    const element = instance.element;
    expect(instance.element.querySelector('[data-part="bar"]')?.getAttribute("data-percent")).toBe(
      "10",
    );
    expect(stateOf(instance)).toBe("critical");
    instance.update({ value: 50, low: 20, high: 80 });
    settle();
    expect(instance.element.querySelector('[data-part="bar"]')?.getAttribute("data-percent")).toBe(
      "50",
    );
    // The bar has no state attribute of its own: the colours come from the
    // root's data-state, which the stylesheet reads.
    expect(instance.element.querySelector('[data-part="bar"]')?.hasAttribute("data-state")).toBe(
      false,
    );
    expect(stateOf(instance)).toBe("optimal");
  });
});

describe("meter", () => {
  it("renders a meter with the range and the default name", () => {
    const instance = mount();
    const element = instance.element;
    expect(element.getAttribute("role")).toBe("meter");
    expect(element.getAttribute("aria-label")).toBe("Meter");
    expect(element.getAttribute("aria-valuemin")).toBe("0");
    expect(element.getAttribute("aria-valuemax")).toBe("100");
    expect(element.getAttribute("aria-valuenow")).toBe("0");
    expect(element.getAttribute("data-value")).toBe("0");
    expect(element.getAttribute("data-percent")).toBe("0");
    expect(element.getAttribute("data-low")).toBe("0");
    expect(element.getAttribute("data-high")).toBe("100");
    expect(element.getAttribute("data-optimum")).toBe("50");
    expect(stateOf(instance)).toBe("optimal");
  });

  it("reports the value and its share of the range", () => {
    const instance = mount({ value: 75 });
    expect(instance.element.getAttribute("aria-valuenow")).toBe("75");
    expect(instance.element.getAttribute("data-percent")).toBe("75");
  });

  it("clamps the value into the range", () => {
    expect(mount({ value: 150 }).element.getAttribute("aria-valuenow")).toBe("100");
    expect(mount({ value: -5 }).element.getAttribute("aria-valuenow")).toBe("0");
  });

  it("computes percentages over a custom range", () => {
    const instance = mount({ value: 50, min: 0, max: 200 });
    expect(instance.element.getAttribute("data-percent")).toBe("25");
    expect(instance.element.getAttribute("aria-valuemax")).toBe("200");
  });

  it("is optimal while the value sits in the middle", () => {
    const instance = mount({ value: 50, low: 20, high: 80 });
    expect(stateOf(instance)).toBe("optimal");
  });

  it("is critical below low and above high when optimum is in the middle", () => {
    expect(stateOf(mount({ value: 10, low: 20, high: 80 }))).toBe("critical");
    expect(stateOf(mount({ value: 90, low: 20, high: 80 }))).toBe("critical");
  });

  it("prefers the low region when optimum is low", () => {
    expect(stateOf(mount({ value: 10, low: 30, high: 70, optimum: 10 }))).toBe("optimal");
    expect(stateOf(mount({ value: 50, low: 30, high: 70, optimum: 10 }))).toBe("suboptimal");
    expect(stateOf(mount({ value: 90, low: 30, high: 70, optimum: 10 }))).toBe("critical");
  });

  it("prefers the high region when optimum is high", () => {
    expect(stateOf(mount({ value: 90, low: 30, high: 70, optimum: 90 }))).toBe("optimal");
    expect(stateOf(mount({ value: 50, low: 30, high: 70, optimum: 90 }))).toBe("suboptimal");
    expect(stateOf(mount({ value: 10, low: 30, high: 70, optimum: 90 }))).toBe("critical");
  });

  it("treats the low and high edges as the middle region", () => {
    expect(stateOf(mount({ value: 20, low: 20, high: 80 }))).toBe("optimal");
    expect(stateOf(mount({ value: 80, low: 20, high: 80 }))).toBe("optimal");
    expect(stateOf(mount({ value: 19.9, low: 20, high: 80 }))).toBe("critical");
    expect(stateOf(mount({ value: 80.1, low: 20, high: 80 }))).toBe("critical");
  });

  it("exposes a human-readable value alongside the number", () => {
    const instance = mount({ value: 75, valueText: "75%" });
    expect(instance.element.getAttribute("aria-valuetext")).toBe("75%");
    // Both stay: ARIA gives valuetext precedence, and the number is still the
    // machine-readable value.
    expect(instance.element.getAttribute("aria-valuenow")).toBe("75");
  });

  it("takes its accessible name from the label, or none at all", () => {
    expect(mount({ label: "Battery" }).element.getAttribute("aria-label")).toBe("Battery");
    expect(mount({ label: "" }).element.hasAttribute("aria-label")).toBe(false);
  });

  it("recomputes the state when the value changes", () => {
    const instance = mount({ value: 10, low: 20, high: 80 });
    expect(stateOf(instance)).toBe("critical");
    instance.update({ value: 50, low: 20, high: 80 });
    settle();
    expect(stateOf(instance)).toBe("optimal");
    expect(instance.element.getAttribute("aria-valuenow")).toBe("50");
  });

  it("recomputes the thresholds when they change", () => {
    const instance = mount({ value: 50, low: 20, high: 80 });
    expect(stateOf(instance)).toBe("optimal");
    instance.update({ value: 50, low: 60, high: 90 });
    settle();
    expect(stateOf(instance)).toBe("critical");
    expect(instance.element.getAttribute("data-low")).toBe("60");
    expect(instance.element.getAttribute("data-high")).toBe("90");
    expect(instance.element.getAttribute("data-optimum")).toBe("75");
  });

  it("keeps the api in sync with what it renders", () => {
    const instance = mount({ value: 150, low: 20, high: 80 });
    expect(instance.api.value).toBe(100);
    expect(instance.api.state).toBe("critical");
  });
});