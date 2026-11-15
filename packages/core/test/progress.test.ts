import { afterEach, describe, expect, it } from "vite-plus/test";
import { progress, progressClamp, progressPercent } from "../src/components/progress";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof progress>[0] = {}) {
  const instance = progress(options);
  document.body.append(instance.element);
  return instance;
}

const valueText = (root: Element): string | null => {
  const node = root.querySelector("[data-part='value']");
  return node?.textContent ?? null;
};

describe("progressPercent", () => {
  it("maps a value onto its share of the range", () => {
    expect(progressPercent(50, 0, 100)).toBe(50);
    expect(progressPercent(5, 0, 10)).toBe(50);
    expect(progressPercent(1, 0, 3)).toBe(33.33);
    expect(progressPercent(0, 10, 0)).toBe(0);
  });

  it("clamps and treats a collapsed range as empty", () => {
    expect(progressPercent(150, 0, 100)).toBe(100);
    expect(progressPercent(-5, 0, 100)).toBe(0);
    expect(progressClamp(150, 0, 100)).toBe(100);
    expect(progressClamp(5, 10, 0)).toBe(10);
  });
});

describe("progress parts", () => {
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
    expect(element.getAttribute("role")).toBe("progressbar");
    expect(element.hasAttribute("data-part")).toBe(false);
  });

  it("keeps the value label beside the bar when it is shown", () => {
    const instance = mount({ value: 40, showValue: true });
    const element = instance.element;
    expect(element.querySelectorAll("[data-part]")).toHaveLength(3);
    expect(valueText(element)).toBe("40%");
    expect(element.querySelector('[data-part="value"]')?.parentElement).toBe(element);
    expect(element.querySelector('[data-part="bar"]')?.parentElement).toBe(
      element.querySelector('[data-part="track"]'),
    );
  });

  it("renders a bar with no number while indeterminate", () => {
    const instance = mount({ showValue: true });
    const element = instance.element;
    const bar = element.querySelector('[data-part="bar"]');
    expect(bar).not.toBeNull();
    // No value to point at, so no data-percent: the bar's own animation supplies
    // the width instead.
    expect(bar?.hasAttribute("data-percent")).toBe(false);
    expect(element.querySelectorAll("[data-part]")).toHaveLength(2);
  });
});

describe("progress", () => {
  it("is indeterminate by default", () => {
    const instance = mount();
    const element = instance.element;
    expect(element.getAttribute("role")).toBe("progressbar");
    expect(element.getAttribute("aria-label")).toBe("Progress");
    expect(element.getAttribute("aria-valuemin")).toBe("0");
    expect(element.getAttribute("aria-valuemax")).toBe("100");
    expect(element.hasAttribute("aria-valuenow")).toBe(false);
    expect(element.getAttribute("data-indeterminate")).toBe("");
    expect(element.hasAttribute("data-value")).toBe(false);
    expect(element.hasAttribute("data-percent")).toBe(false);
    expect(instance.api.value).toBeUndefined();
  });

  it("renders a determinate value, including zero", () => {
    const instance = mount({ value: 0 });
    expect(instance.element.getAttribute("aria-valuenow")).toBe("0");
    expect(instance.element.getAttribute("data-value")).toBe("0");
    expect(instance.element.getAttribute("data-percent")).toBe("0");
    expect(instance.element.hasAttribute("data-indeterminate")).toBe(false);
    expect(instance.api.value).toBe(0);
  });

  it("reports its share of the range for styling", () => {
    const instance = mount({ value: 25 });
    expect(instance.element.getAttribute("data-percent")).toBe("25");
    expect(instance.element.getAttribute("aria-valuenow")).toBe("25");
  });

  it("clamps values outside the range", () => {
    const over = mount({ value: 150 });
    expect(over.element.getAttribute("aria-valuenow")).toBe("100");
    expect(over.element.getAttribute("data-percent")).toBe("100");

    const under = mount({ value: -20 });
    expect(under.element.getAttribute("aria-valuenow")).toBe("0");
    expect(under.element.getAttribute("data-percent")).toBe("0");
  });

  it("honours a custom range", () => {
    const instance = mount({ value: 15, min: 10, max: 20 });
    expect(instance.element.getAttribute("aria-valuemin")).toBe("10");
    expect(instance.element.getAttribute("aria-valuemax")).toBe("20");
    expect(instance.element.getAttribute("data-percent")).toBe("50");
  });

  it("clamps against a custom range", () => {
    const instance = mount({ value: 100, min: 10, max: 20 });
    expect(instance.element.getAttribute("aria-valuenow")).toBe("20");
    expect(instance.element.getAttribute("data-percent")).toBe("100");
  });

  it("exposes a human-readable value through aria-valuetext", () => {
    const instance = mount({ value: 40, valueText: "four tenths" });
    expect(instance.element.getAttribute("aria-valuetext")).toBe("four tenths");
    expect(instance.element.getAttribute("aria-valuenow")).toBe("40");
    expect(valueText(instance.element)).toBeNull();
  });

  it("takes its accessible name from the label, or none at all", () => {
    expect(mount({ label: "Upload" }).element.getAttribute("aria-label")).toBe("Upload");
    expect(mount({ label: "" }).element.hasAttribute("aria-label")).toBe(false);
  });

  it("shows the percentage when asked", () => {
    const instance = mount({ value: 40, showValue: true });
    expect(valueText(instance.element)).toBe("40%");
    expect(instance.element.querySelector("[data-part='value']")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });

  it("prefers the value text over the percentage when showing the value", () => {
    const instance = mount({ value: 40, valueText: "four tenths", showValue: true });
    expect(valueText(instance.element)).toBe("four tenths");
  });

  it("shows nothing for an indeterminate bar", () => {
    const instance = mount({ showValue: true });
    expect(valueText(instance.element)).toBeNull();
  });

  it("treats a non-finite value as indeterminate", () => {
    const instance = mount({ value: Number.NaN });
    expect(instance.element.hasAttribute("aria-valuenow")).toBe(false);
    expect(instance.element.getAttribute("data-indeterminate")).toBe("");
    expect(instance.api.value).toBeUndefined();
  });

  it("survives an inverted range without producing NaN", () => {
    const instance = mount({ value: 5, min: 10, max: 0 });
    expect(instance.element.getAttribute("data-percent")).toBe("0");
    expect(instance.element.getAttribute("aria-valuenow")).toBe("10");
    expect(instance.element.getAttribute("data-percent")).not.toBe("NaN");
  });

  it("follows a value change", () => {
    const instance = mount({ value: 10 });
    expect(instance.element.getAttribute("data-percent")).toBe("10");
    instance.update({ value: 80 });
    settle();
    expect(instance.element.getAttribute("aria-valuenow")).toBe("80");
    expect(instance.element.getAttribute("data-percent")).toBe("80");
    instance.update({ value: undefined });
    settle();
    expect(instance.element.hasAttribute("aria-valuenow")).toBe(false);
    expect(instance.element.getAttribute("data-indeterminate")).toBe("");
  });
});
