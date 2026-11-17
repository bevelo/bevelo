import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Badge } from "../src/badge";
import { Button } from "../src/button";
import { Kbd } from "../src/kbd";
import { Meter } from "../src/meter";
import { Progress } from "../src/progress";
import { Separator } from "../src/separator";
import { Skeleton } from "../src/skeleton";
import { Spinner } from "../src/spinner";
import { Timeline } from "../src/timeline";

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

describe("the element each wrapper renders", () => {
  it("Kbd renders a kbd element directly (direct mode)", () => {
    const host = mount(createElement(Kbd, { keys: ["K"] }));
    expect(host.innerHTML).toMatch(/^<kbd/u);
    expect(host.querySelector("div")).toBeNull();
  });

  it("Button still renders a button inside its container (container mode)", () => {
    const host = mount(createElement(Button, { label: "Save" }));
    // The container remains because a button has a content slot: React nodes the
    // host passes have to land somewhere, and only the container path can portal
    // them into the component's slot element.
    expect(host.firstElementChild?.tagName.toLowerCase()).toBe("div");
    expect(host.querySelector("button")?.textContent).toContain("Save");
  });

  it("Badge keeps its container, because it has a slot", () => {
    const host = mount(createElement(Badge, { label: "Live" }));
    expect(host.firstElementChild?.tagName.toLowerCase()).toBe("div");
  });

  // The five display-only wrappers that take the option. Each is placed inline or
  // in a compact row, and each has no interaction of its own — no machine and no
  // listener on its element — which is the condition the option requires.
  const DIRECT: readonly [name: string, element: () => React.ReactElement, tag: string][] = [
    ["Spinner", () => createElement(Spinner, { label: "Loading" }), "span"],
    ["Skeleton", () => createElement(Skeleton, {}), "div"],
    ["Separator", () => createElement(Separator, {}), "div"],
    ["Progress", () => createElement(Progress, { value: 40, label: "Done" }), "div"],
    ["Meter", () => createElement(Meter, { value: 40, label: "Usage" }), "div"],
    ["Timeline", () => createElement(Timeline, { items: [{ id: "a", title: "Deployed" }] }), "ol"],
  ];

  for (const [name, make, tag] of DIRECT) {
    it(name + " renders its own element with no container", () => {
      const host = mount(make());
      expect(host.children.length).toBe(1);
      // A container is a div with no data-slot; the component's own root carries
      // one. Asserting the node count is the real claim, the tag is context.
      expect(host.children[0]?.tagName.toLowerCase()).toBe(tag);
      expect(host.children[0]?.hasAttribute("data-slot")).toBe(true);
    });
  }
});
