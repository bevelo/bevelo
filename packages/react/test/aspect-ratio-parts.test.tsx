import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { AspectRatio } from "../src/aspect-ratio";
import { AspectRatioFrame, AspectRatioRoot } from "../src/aspect-ratio-parts";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("AspectRatio composition", () => {
  it("the whole component keeps its ratio style", () => {
    const host = mount(createElement(AspectRatio, { ratio: 16 / 9 }));
    const frame = host.querySelector('[data-part="frame"]') as HTMLElement | null;
    expect(frame).not.toBeNull();
    expect(frame?.style.aspectRatio !== "" || frame?.getAttribute("style")?.includes("16")).toBe(true);
  });

  it("the composition root renders the frame part", () => {
    const host = mount(
      createElement(AspectRatioRoot, { ratio: 1 }, createElement(AspectRatioFrame, null)),
    );
    expect(host.querySelector('[data-part="frame"]')).not.toBeNull();
  });

  it("a part keeps the component's own style attribute", () => {
    const host = mount(
      createElement(AspectRatioRoot, { ratio: 16 / 9 }, createElement(AspectRatioFrame, { "data-testid": "f" })),
    );
    const frame = host.querySelector('[data-testid="f"]') as HTMLElement | null;
    expect(frame).not.toBeNull();
    expect(frame?.getAttribute("style")).toContain("aspect-ratio");
  });
});
