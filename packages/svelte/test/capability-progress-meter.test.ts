// Progress and Meter capabilities React adds over the primitive: value text from
// `format`/`locale`/`getValueLabel`, the compound parts, and the root's id.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { GaugeValueLabelDetails } from "@bevelo/core";
import Meter from "../src/meter.svelte";
import Progress from "../src/progress.svelte";
import Harness from "./capability-gauge-harness.svelte";

const apps: Array<Record<string, never>> = [];

function render(Component: unknown, props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Component as never, { target, props }) as never);
  flushSync();
  return target;
}

function get(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`expected \`${selector}\``);
  return element;
}

afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  document.body.innerHTML = "";
});

describe("progress", () => {
  it("capability(progress.value-label) formats the value text with Intl options, a locale and getValueLabel", () => {
    const formatted = render(Progress, {
      value: 1234.5,
      max: 2000,
      format: { maximumFractionDigits: 1 },
      locale: "de-DE",
      showValue: true,
    });
    expect(get(formatted, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("1.234,5");
    expect(get(formatted, "[data-part='value']").textContent).toBe("1.234,5");

    const calls: Array<[number, GaugeValueLabelDetails]> = [];
    const labelled = render(Progress, {
      value: 3,
      max: 12,
      getValueLabel: (current: number, details: GaugeValueLabelDetails) => {
        calls.push([current, details]);
        return `${current} of ${details.max} files`;
      },
    });
    expect(get(labelled, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("3 of 12 files");
    expect(calls.at(-1)).toEqual([3, { min: 0, max: 12, formatted: "3", percent: 25 }]);

    const custom = render(Progress, { value: 45, max: 60, format: (minutes: number) => `${60 - minutes} min left` });
    expect(get(custom, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("15 min left");
  });

  it("capability(progress.parts) composes label, readout, track and a sized indicator from children", () => {
    const root = render(Harness, { kind: "progress", value: 18 });
    const bar = get(root, "[role='progressbar'] [data-part='track'] > [data-part='bar']");
    expect(get(root, "[data-part='label']").textContent).toBe("Battery");
    expect(get(root, "[data-part='label']").getAttribute("aria-hidden")).toBe("true");
    expect(get(root, "[data-part='value']").textContent).toBe("18% charged");
    expect(bar.style.width).toBe("18%");
    expect(bar.getAttribute("data-variant")).toBe("low");
    const complete = render(Harness, { kind: "progress", value: 100 });
    expect(get(complete, "[data-part='value']").textContent).toBe("Charged");
  });

  it("capability(progress.id) puts the host's id on the progressbar root", () => {
    const root = render(Progress, { value: 10, id: "upload-progress" });
    expect(get(root, "[role='progressbar']").id).toBe("upload-progress");
  });
});

describe("meter", () => {
  it("capability(meter.value-label) formats the value text with Intl options, a locale and getValueLabel", () => {
    const formatted = render(Meter, { value: 0.42, max: 1, format: { style: "percent" }, locale: "en-US" });
    expect(get(formatted, "[role='meter']").getAttribute("aria-valuetext")).toBe("42%");

    const calls: Array<[number, GaugeValueLabelDetails]> = [];
    const labelled = render(Meter, {
      value: 30,
      max: 120,
      getValueLabel: (value: number, details: GaugeValueLabelDetails) => {
        calls.push([value, details]);
        return `${details.formatted} of ${details.max} GB`;
      },
    });
    expect(get(labelled, "[role='meter']").getAttribute("aria-valuetext")).toBe("30 of 120 GB");
    expect(calls.at(-1)).toEqual([30, { min: 0, max: 120, formatted: "30", percent: 25 }]);
  });

  it("capability(meter.parts) composes label, readout, track and a sized indicator from children", () => {
    const root = render(Harness, { kind: "meter", value: 91 });
    expect(get(root, "[role='meter'] [data-part='label']").textContent).toBe("Disk");
    expect(get(root, "[data-part='value']").textContent).toBe("91% used");
    expect(get(root, "[data-part='track'] > [data-part='bar']").style.width).toBe("91%");
  });

  it("capability(meter.id) puts the host's id on the meter root", () => {
    const root = render(Meter, { value: 10, id: "disk-meter" });
    expect(get(root, "[role='meter']").id).toBe("disk-meter");
  });
});
