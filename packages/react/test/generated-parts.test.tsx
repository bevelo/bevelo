import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import * as MeterParts from "../src/meter-parts";
import * as SkeletonParts from "../src/skeleton-parts";
import * as StepsParts from "../src/steps-parts";
import * as TimelineParts from "../src/timeline-parts";

let root: Root | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

describe("generated composition surfaces", () => {
  it("Meter parts render the parts the component describes", () => {
    const { MeterRoot, MeterTrack, MeterBar, MeterLabel } = MeterParts;
    const host = mount(
      createElement(MeterRoot as never, { value: 30, min: 0, max: 100, label: "Disk", showLabel: true },
        createElement(MeterLabel as never, null),
        createElement(MeterTrack as never, null),
        createElement(MeterBar as never, null),
      ),
    );
    expect(host.querySelector('[data-part="track"]')).not.toBeNull();
    expect(host.querySelector('[data-part="bar"]')).not.toBeNull();
  });

  it("Skeleton parts render the line the component describes", () => {
    const { SkeletonRoot, SkeletonLine } = SkeletonParts;
    const host = mount(
      createElement(SkeletonRoot as never, { lines: 2 } as never,
        createElement(SkeletonLine as never, null),
      ),
    );
    expect(host.querySelector('[data-part="line"]')).not.toBeNull();
  });

  it("Steps parts render each step", () => {
    const { StepsRoot, StepsStep, StepsLabel } = StepsParts;
    const host = mount(
      createElement(StepsRoot as never, {
        current: "a",
        items: [{ id: "a", label: "One" }, { id: "b", label: "Two" }],
      } as never, createElement(StepsStep as never, { index: 0 } as never, createElement(StepsLabel as never, null))),
    );
    expect(host.querySelector('[data-part="step"]')).not.toBeNull();
  });

  it("Timeline parts render each item", () => {
    const { TimelineRoot, TimelineItem, TimelineTitle } = TimelineParts;
    const host = mount(
      createElement(TimelineRoot as never, {
        items: [{ id: "a", title: "Deployed" }],
      } as never, createElement(TimelineItem as never, { index: 0 } as never, createElement(TimelineTitle as never, null))),
    );
    expect(host.querySelector('[data-part="item"]')).not.toBeNull();
  });
});
