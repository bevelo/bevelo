import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Badge, InlineBadge } from "../src/badge";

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

describe("InlineBadge", () => {
  it("renders one element, the component's own span", () => {
    const host = mount(createElement(InlineBadge, { label: "Live" }));
    expect(host.children.length).toBe(1);
    const element = host.children[0] as HTMLElement;
    expect(element.tagName.toLowerCase()).toBe("span");
    expect(element.getAttribute("data-slot")).toBe("badge");
  });

  it("carries the component's state attributes", () => {
    const host = mount(createElement(InlineBadge, { label: "Live", variant: "secondary", dot: true }));
    const element = host.children[0] as HTMLElement;
    expect(element.getAttribute("data-variant")).toBe("secondary");
    const dot = element.querySelector('[data-slot="badge-dot"]');
    expect(dot).not.toBeNull();
  });

  it("renders its label as text", () => {
    const host = mount(createElement(InlineBadge, { label: "12 new" }));
    expect(host.textContent).toContain("12 new");
  });

  it("is valid inside a paragraph", () => {
    const host = mount(createElement("p", null, "Inbox ", createElement(InlineBadge, { label: "3" })));
    const paragraph = host.children[0] as HTMLElement;
    // The wrapper Badge would put a <div> here, which a <p> may not contain.
    expect(paragraph.querySelector("div")).toBeNull();
    expect(paragraph.querySelector('[data-slot="badge"]')).not.toBeNull();
  });

  it("updates when props change, without gaining a node", () => {
    const host = mount(createElement(InlineBadge, { label: "Live" }));
    act(() => {
      root?.render(createElement(InlineBadge, { label: "Down", variant: "destructive" }));
    });
    expect(host.children.length).toBe(1);
    expect(host.textContent).toContain("Down");
    expect((host.children[0] as HTMLElement).getAttribute("data-variant")).toBe("destructive");
  });

  it("keeps the wrapper Badge able to hold React children", () => {
    const host = mount(createElement(Badge, { label: "x" }, createElement("b", null, "Bold")));
    // The container path still portals host JSX into the component's slot.
    expect(host.querySelector("b")?.textContent).toBe("Bold");
  });
});
