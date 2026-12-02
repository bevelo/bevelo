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
    const { MeterRootPart, MeterTrackPart, MeterBarPart, MeterLabelPart } = MeterParts;
    const host = mount(
      createElement(MeterRootPart as never, { value: 30, min: 0, max: 100, label: "Disk", showLabel: true },
        createElement(MeterLabelPart as never, null),
        createElement(MeterTrackPart as never, null),
        createElement(MeterBarPart as never, null),
      ),
    );
    expect(host.querySelector('[data-part="track"]')).not.toBeNull();
    expect(host.querySelector('[data-part="bar"]')).not.toBeNull();
  });

  it("Skeleton parts render the line the component describes", () => {
    const { SkeletonRootPart, SkeletonLinePart } = SkeletonParts;
    const host = mount(
      createElement(SkeletonRootPart as never, { lines: 2 } as never,
        createElement(SkeletonLinePart as never, null),
      ),
    );
    expect(host.querySelector('[data-part="line"]')).not.toBeNull();
  });

  it("Steps parts render each step", () => {
    const { StepsRootPart, StepsStepPart, StepsLabelPart } = StepsParts;
    const host = mount(
      createElement(StepsRootPart as never, {
        current: "a",
        items: [{ id: "a", label: "One" }, { id: "b", label: "Two" }],
      } as never, createElement(StepsStepPart as never, { index: 0 } as never, createElement(StepsLabelPart as never, null))),
    );
    expect(host.querySelector('[data-part="step"]')).not.toBeNull();
  });

  it("Timeline parts render each item", () => {
    const { TimelineRootPart, TimelineItemPart, TimelineTitlePart } = TimelineParts;
    const host = mount(
      createElement(TimelineRootPart as never, {
        items: [{ id: "a", title: "Deployed" }],
      } as never, createElement(TimelineItemPart as never, { index: 0 } as never, createElement(TimelineTitlePart as never, null))),
    );
    expect(host.querySelector('[data-part="item"]')).not.toBeNull();
  });
});
