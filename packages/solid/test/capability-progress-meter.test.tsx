// Progress and Meter capabilities React adds over the primitive: value text from
// `format`/`locale`/`getValueLabel`, the compound parts, and the root's id.

import type { JSX } from "solid-js";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { GaugeValueLabelDetails } from "@bevelo/core";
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

const disposers: Array<() => void> = [];

function view(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  disposers.push(render(node, container));
  return container;
}

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.innerHTML = "";
});

function get(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`expected \`${selector}\``);
  return element;
}

describe("progress", () => {
  it("capability(progress.value-label) formats the value text with Intl options, a locale and getValueLabel", () => {
    const formatted = view(() => (
      <Progress value={1234.5} max={2000} format={{ maximumFractionDigits: 1 }} locale="de-DE" showValue />
    ));
    expect(get(formatted, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("1.234,5");
    expect(get(formatted, "[data-part='value']").textContent).toBe("1.234,5");

    const calls: Array<[number, GaugeValueLabelDetails]> = [];
    const [value, setValue] = createSignal(3);
    const labelled = view(() => (
      <Progress
        value={value()}
        max={12}
        getValueLabel={(current, details) => {
          calls.push([current, details]);
          return `${current} of ${details.max} files`;
        }}
      />
    ));
    expect(get(labelled, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("3 of 12 files");
    expect(calls.at(-1)).toEqual([3, { min: 0, max: 12, formatted: "3", percent: 25 }]);
    setValue(6);
    expect(get(labelled, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("6 of 12 files");

    const custom = view(() => <Progress value={45} max={60} format={(minutes) => `${60 - minutes} min left`} />);
    expect(get(custom, "[role='progressbar']").getAttribute("aria-valuetext")).toBe("15 min left");
  });

  it("capability(progress.parts) composes label, readout, track and a sized indicator from children", () => {
    const [value, setValue] = createSignal(18);
    const root = view(() => (
      <Progress value={value()} label="Battery" showLabel>
        <ProgressLabel>Battery</ProgressLabel>
        <ProgressValue>
          {(state) => (state.status === "complete" ? "Charged" : `${state.text} charged`)}
        </ProgressValue>
        <ProgressTrack>
          <ProgressIndicator data-variant="low" />
        </ProgressTrack>
      </Progress>
    ));
    const bar = get(root, "[role='progressbar'] [data-part='track'] > [data-part='bar']");
    expect(get(root, "[data-part='label']").textContent).toBe("Battery");
    expect(get(root, "[data-part='label']").getAttribute("aria-hidden")).toBe("true");
    expect(get(root, "[data-part='value']").textContent).toBe("18% charged");
    expect(bar.style.width).toBe("18%");
    expect(bar.getAttribute("data-variant")).toBe("low");
    setValue(100);
    expect(get(root, "[data-part='value']").textContent).toBe("Charged");
    expect(get(root, "[data-part='bar']").style.width).toBe("100%");
  });

  it("capability(progress.id) puts the host's id on the progressbar root", () => {
    const root = view(() => <Progress value={10} id="upload-progress" />);
    expect(get(root, "[role='progressbar']").id).toBe("upload-progress");
  });
});

describe("meter", () => {
  it("capability(meter.value-label) formats the value text with Intl options, a locale and getValueLabel", () => {
    const formatted = view(() => <Meter value={0.42} max={1} format={{ style: "percent" }} locale="en-US" />);
    expect(get(formatted, "[role='meter']").getAttribute("aria-valuetext")).toBe("42%");

    const calls: Array<[number, GaugeValueLabelDetails]> = [];
    const labelled = view(() => (
      <Meter
        value={30}
        max={120}
        getValueLabel={(value, details) => {
          calls.push([value, details]);
          return `${details.formatted} of ${details.max} GB`;
        }}
      />
    ));
    expect(get(labelled, "[role='meter']").getAttribute("aria-valuetext")).toBe("30 of 120 GB");
    expect(calls.at(-1)).toEqual([30, { min: 0, max: 120, formatted: "30", percent: 25 }]);
  });

  it("capability(meter.parts) composes label, readout, track and a sized indicator from children", () => {
    const root = view(() => (
      <Meter value={91} label="Disk" showLabel>
        <MeterLabel>Disk</MeterLabel>
        <MeterValue>{(state) => `${state.text} used`}</MeterValue>
        <MeterTrack>
          <MeterIndicator />
        </MeterTrack>
      </Meter>
    ));
    expect(get(root, "[role='meter'] [data-part='label']").textContent).toBe("Disk");
    expect(get(root, "[data-part='value']").textContent).toBe("91% used");
    expect(get(root, "[data-part='track'] > [data-part='bar']").style.width).toBe("91%");
  });

  it("capability(meter.id) puts the host's id on the meter root", () => {
    const root = view(() => <Meter value={10} id="disk-meter" />);
    expect(get(root, "[role='meter']").id).toBe("disk-meter");
  });
});
