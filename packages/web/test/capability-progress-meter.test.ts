// <bevelo-progress> and <bevelo-meter> capabilities React adds over the
// primitive: value text from the `format`/`locale`/`getValueLabel` properties,
// and the root's id.

import { flush } from "@bevelo/core";
import type { GaugeValueLabelDetails } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiMeterElement } from "../src/elements/meter";
import { UiProgressElement } from "../src/elements/progress";

type Gauge = HTMLElement & Record<string, unknown>;

function mount(element: HTMLElement, attributes: Record<string, string>, properties: Record<string, unknown> = {}): Gauge {
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  Object.assign(element, properties);
  document.body.append(element);
  flush();
  return element as Gauge;
}

function get(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`expected \`${selector}\``);
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("bevelo-progress", () => {
  it("capability(progress.value-label) formats the value text with Intl options, a locale and getValueLabel", () => {
    const formatted = mount(
      new UiProgressElement(),
      { value: "1234.5", max: "2000", "show-value": "" },
      { format: { maximumFractionDigits: 1 }, locale: "de-DE" },
    );
    expect(get(formatted, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("1.234,5");
    expect(get(formatted, "[data-part='value']").textContent).toBe("1.234,5");

    const calls: Array<[number, GaugeValueLabelDetails]> = [];
    const labelled = mount(
      new UiProgressElement(),
      { value: "3", max: "12" },
      {
        getValueLabel: (current: number, details: GaugeValueLabelDetails) => {
          calls.push([current, details]);
          return `${current} of ${details.max} files`;
        },
      },
    );
    expect(get(labelled, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("3 of 12 files");
    expect(calls.at(-1)).toEqual([3, { min: 0, max: 12, formatted: "3", percent: 25 }]);
    labelled.setAttribute("value", "6");
    flush();
    expect(get(labelled, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("6 of 12 files");

    labelled.format = (files: number) => `${files} files`;
    labelled.getValueLabel = undefined;
    flush();
    expect(get(labelled, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("6 files");
  });

  it("capability(progress.id) keeps the host's id on the element", () => {
    const element = mount(new UiProgressElement(), { value: "10", id: "upload-progress" });
    expect(document.getElementById("upload-progress")).toBe(element);
    expect(element.querySelector("[role='progressbar']")).not.toBeNull();
  });
});

describe("bevelo-meter", () => {
  it("capability(meter.value-label) formats the value text with Intl options, a locale and getValueLabel", () => {
    const formatted = mount(new UiMeterElement(), { value: "0.42", max: "1" }, { format: { style: "percent" }, locale: "en-US" });
    expect(get(formatted, "[role='meter']").getAttribute("aria-valuetext")).toBe("42%");

    const calls: Array<[number, GaugeValueLabelDetails]> = [];
    const labelled = mount(
      new UiMeterElement(),
      { value: "30", max: "120" },
      {
        getValueLabel: (value: number, details: GaugeValueLabelDetails) => {
          calls.push([value, details]);
          return `${details.formatted} of ${details.max} GB`;
        },
      },
    );
    expect(get(labelled, "[role='meter']").getAttribute("aria-valuetext")).toBe("30 of 120 GB");
    expect(calls.at(-1)).toEqual([30, { min: 0, max: 120, formatted: "30", percent: 25 }]);
  });

  it("capability(meter.id) keeps the host's id on the element", () => {
    const element = mount(new UiMeterElement(), { value: "10", id: "disk-meter" });
    expect(document.getElementById("disk-meter")).toBe(element);
  });
});
