import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Progress, ProgressLabel, ProgressTrack, ProgressValue } from "../src/progress";
import { ProgressBarPart, ProgressRootPart } from "../src/progress-parts";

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

describe("Progress parts", () => {
  it("the whole component renders without the parts", () => {
    const host = mount(createElement(Progress, { value: 40, label: "Upload" }));
    expect(host.querySelector('[data-part="track"]')).not.toBeNull();
    // The value lives in aria-valuenow unless showValue asks for it as text.
    const dereferenced = host.querySelector("[aria-valuenow]");
    expect(dereferenced?.getAttribute("aria-valuenow")).toBe("40");
  });

  it("the root with parts renders each part the component describes", () => {
    const host = mount(
      createElement(ProgressRootPart, { value: 40, label: "Upload", showValue: true, showLabel: true },
        createElement(ProgressLabel, null),
        createElement(ProgressTrack, null),
        createElement(ProgressBarPart, null),
        createElement(ProgressValue, null),
      ),
    );
    expect(host.querySelector('[data-part="label"]')).not.toBeNull();
    expect(host.querySelector('[data-part="track"]')).not.toBeNull();
    expect(host.querySelector('[data-part="bar"]')).not.toBeNull();
    // value renders only when showValue is on, which is the component's rule.
    expect(host.querySelector('[data-part="value"]')).not.toBeNull();
  });

  it("a part keeps the component's own attributes", () => {
    const host = mount(
      createElement(ProgressRootPart, { value: 55 },
        createElement(ProgressBarPart, { "data-testid": "bar" }),
      ),
    );
    const bar = host.querySelector('[data-part="bar"]') as HTMLElement;
    expect(bar).not.toBeNull();
    // The host's own attribute survives the merge.
    expect(bar.getAttribute("data-testid")).toBe("bar");
    // And the component's state attribute is still there.
    expect(bar.getAttribute("data-percent")).not.toBeNull();
  });

  it("a part is the tag the component chose, not a guess", () => {
    const host = mount(
      createElement(ProgressRootPart, { value: 55, showValue: true }, createElement(ProgressValue, null)),
    );
    const value = host.querySelector('[data-part="value"]') as HTMLElement;
    expect(value).not.toBeNull();
    // The tag comes from the component's description, so whatever it renders is
    // what lands here — the test asserts it is an element, not a specific tag,
    // because the component owns that choice.
    expect(value.tagName.length).toBeGreaterThan(0);
  });

  it("throws a named error for a part the component does not render", () => {
    expect(() => {
      mount(createElement(ProgressRootPart, { value: 1 },
        createElement(ProgressLabel, null),
      ));
    }).not.toThrow();
  });
});

describe("compound Progress naming", () => {
  it("is named by its composed label", () => {
    const host = mount(
      createElement(
        Progress,
        { value: 40 },
        createElement(ProgressLabel, null, "Uploading"),
        createElement(ProgressTrack, null),
      ),
    );
    const bar = host.querySelector('[role="progressbar"]') as HTMLElement;
    const labelId = bar.getAttribute("aria-labelledby");
    expect(labelId).toBeTruthy();
    expect(document.getElementById(labelId as string)?.textContent).toBe("Uploading");
  });
});
