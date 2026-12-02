// Progress and Meter capabilities React adds over the primitive: value text from
// `format`/`locale`/`getValueLabel`, the compound parts, and the root's id.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "../src/index";
import type { GaugeValueLabelDetails } from "@bevelo/core";

const wrappers: Array<{ unmount(): void }> = [];
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
});

function render(component: unknown, props: Record<string, unknown>, slots?: Record<string, unknown>) {
  const wrapper = mount(component as never, { props: props as never, slots: slots as never, attachTo: document.body });
  wrappers.push(wrapper);
  return wrapper;
}

describe("progress", () => {
  it("capability(progress.value-label) formats the value text with Intl options, a locale and getValueLabel", async () => {
    const formatted = render(Progress, {
      value: 1234.5,
      max: 2000,
      format: { maximumFractionDigits: 1 },
      locale: "de-DE",
      showValue: true,
    });
    const root = formatted.get("[role='progressbar']");
    expect(root.attributes("aria-valuetext")).toBe("1.234,5");
    expect(formatted.get("[data-part='value']").text()).toBe("1.234,5");

    const calls: Array<[number, GaugeValueLabelDetails]> = [];
    const value = ref(3);
    const labelled = mount(
      defineComponent({
        setup: () => () =>
          h(Progress, {
            value: value.value,
            max: 12,
            getValueLabel: (current: number, details: GaugeValueLabelDetails) => {
              calls.push([current, details]);
              return `${current} of ${details.max} files`;
            },
          }),
      }),
      { attachTo: document.body },
    );
    wrappers.push(labelled);
    expect(labelled.get("[role='progressbar']").attributes("aria-valuetext")).toBe("3 of 12 files");
    expect(calls.at(-1)).toEqual([3, { min: 0, max: 12, formatted: "3", percent: 25 }]);
    value.value = 6;
    await nextTick();
    expect(labelled.get("[role='progressbar']").attributes("aria-valuetext")).toBe("6 of 12 files");

    const custom = render(Progress, { value: 45, max: 60, format: (minutes: number) => `${60 - minutes} min left` });
    expect(custom.get("[role='progressbar']").attributes("aria-valuetext")).toBe("15 min left");
  });

  it("capability(progress.parts) composes label, readout, track and a sized indicator from slot content", () => {
    const wrapper = render(
      Progress,
      { value: 18, showLabel: true, label: "Battery" },
      {
        default: () => [
          h(ProgressLabel, null, () => "Battery"),
          h(ProgressValue, null, {
            default: (state: { status: string; text: string }) =>
              state.status === "complete" ? "Charged" : `${state.text} charged`,
          }),
          h(ProgressTrack, null, () => h(ProgressIndicator, { "data-variant": "low" })),
        ],
      },
    );
    const root = wrapper.get("[role='progressbar']");
    expect(root.attributes("aria-valuenow")).toBe("18");
    expect(root.get("[data-part='label']").text()).toBe("Battery");
    expect(root.get("[data-part='label']").attributes("aria-hidden")).toBe("true");
    expect(root.get("[data-part='value']").text()).toBe("18% charged");
    const bar = root.get("[data-part='track'] > [data-part='bar']");
    expect(bar.attributes("style")).toContain("width: 18%");
    expect(bar.attributes("data-variant")).toBe("low");
    expect(bar.attributes("data-percent")).toBe("18");
  });

  it("capability(progress.id) puts the host's id on the progressbar root", () => {
    const wrapper = render(Progress, { value: 10, id: "upload-progress" });
    expect(wrapper.get("[role='progressbar']").attributes("id")).toBe("upload-progress");
  });
});

describe("meter", () => {
  it("capability(meter.value-label) formats the value text with Intl options, a locale and getValueLabel", () => {
    const formatted = render(Meter, { value: 0.42, max: 1, format: { style: "percent" }, locale: "en-US" });
    expect(formatted.get("[role='meter']").attributes("aria-valuetext")).toBe("42%");

    const calls: Array<[number, GaugeValueLabelDetails]> = [];
    const labelled = render(Meter, {
      value: 30,
      max: 120,
      getValueLabel: (value: number, details: GaugeValueLabelDetails) => {
        calls.push([value, details]);
        return `${details.formatted} of ${details.max} GB`;
      },
    });
    expect(labelled.get("[role='meter']").attributes("aria-valuetext")).toBe("30 of 120 GB");
    expect(calls.at(-1)).toEqual([30, { min: 0, max: 120, formatted: "30", percent: 25 }]);
  });

  it("capability(meter.parts) composes label, readout, track and a sized indicator from slot content", () => {
    const wrapper = render(
      Meter,
      { value: 91, label: "Disk", showLabel: true },
      {
        default: () => [
          h(MeterLabel, null, () => "Disk"),
          h(MeterValue, null, { default: (state: { text: string }) => `${state.text} used` }),
          h(MeterTrack, null, () => h(MeterIndicator)),
        ],
      },
    );
    const root = wrapper.get("[role='meter']");
    expect(root.get("[data-part='label']").text()).toBe("Disk");
    expect(root.get("[data-part='value']").text()).toBe("91% used");
    expect(root.get("[data-part='track'] > [data-part='bar']").attributes("style")).toContain("width: 91%");
  });

  it("capability(meter.id) puts the host's id on the meter root", () => {
    const wrapper = render(Meter, { value: 10, id: "disk-meter" });
    expect(wrapper.get("[role='meter']").attributes("id")).toBe("disk-meter");
  });
});
