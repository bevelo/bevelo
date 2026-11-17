import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Badge } from "../src/badge";
import { Button } from "../src/button";
import { Kbd } from "../src/kbd";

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
});
