import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { badge, dialog } from "@ui-kit/core";
import { createReactComponent } from "../src/component";
import { Kbd } from "../src/kbd";
import { Separator } from "../src/separator";

// The direct path: React renders the component's own root element instead of a
// container holding it. These tests pin the four things the option promises —
// one node, the component's attributes on it, the host's channels reaching the
// same node, and children surviving — plus the two combinations it refuses.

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

describe("element: direct", () => {
  it("renders one node, not a container around the component", () => {
    const host = mount(createElement(Kbd, { keys: ["K"] }));
    // The host's div is the only ancestor: no wrapper element between it and the
    // component's own <kbd>.
    expect(host.children.length).toBe(1);
    expect(host.children[0]?.tagName.toLowerCase()).toBe("kbd");
  });

  it("carries the component's own attributes and text", () => {
    const host = mount(createElement(Kbd, { keys: ["Ctrl", "K"], label: "Control K" }));
    const element = host.children[0] as HTMLElement;
    expect(element.getAttribute("aria-label")).toBe("Control K");
    expect(element.textContent).toContain("Ctrl");
    expect(element.textContent).toContain("K");
  });

  it("writes the host's channels onto the component's own element", () => {
    const host = mount(
      createElement(Kbd, {
        keys: ["K"],
        className: "host-name",
        "data-testid": "kb",
        "data-kind": "shortcut",
      } as never),
    );
    const element = host.children[0] as HTMLElement;
    expect(element.classList.contains("host-name")).toBe(true);
    expect(element.getAttribute("data-testid")).toBe("kb");
    expect(element.getAttribute("data-kind")).toBe("shortcut");
  });

  it("keeps the host's className as React writes it, without duplicating", () => {
    const host = mount(createElement(Kbd, { keys: ["K"], className: "one two" } as never));
    const element = host.children[0] as HTMLElement;
    const tokens = element.className.split(/\s+/u).filter(Boolean);
    expect(tokens.filter((token) => token === "one").length).toBe(1);
    expect(tokens.filter((token) => token === "two").length).toBe(1);
  });

  it("is valid inside a paragraph, which the container path is not", () => {
    const host = mount(
      createElement("p", null, "Press ", createElement(Kbd, { keys: ["K"] }), " to search"),
    );
    const paragraph = host.children[0] as HTMLElement;
    // A <p> may contain a <kbd>; it may not contain the <div> the default path
    // renders, which is the whole reason this option exists.
    expect(paragraph.querySelector("div")).toBeNull();
    expect(paragraph.querySelector("kbd")).not.toBeNull();
  });

  it("updates the element when props change, without a second node", () => {
    const host = mount(createElement(Kbd, { keys: ["K"] }));
    expect(host.children.length).toBe(1);
    act(() => {
      root?.render(createElement(Kbd, { keys: ["J"], label: "J key" }));
    });
    expect(host.children.length).toBe(1);
    const element = host.children[0] as HTMLElement;
    expect(element.textContent).toContain("J");
    expect(element.getAttribute("aria-label")).toBe("J key");
  });

  it("refuses a portal-rooted component rather than rendering a node React does not own", () => {
    // A dialog's root is portalled: the renderer moves it under the platform's
    // layer root, which React does not own. Asking React to render that node
    // would produce two parents for it, so the option is refused where it is
    // used rather than failing later in the commit.
    const DirectDialog = createReactComponent(dialog, { element: "direct" });
    expect(() => {
      mount(createElement(DirectDialog as never, { label: "Probe", defaultOpen: true }));
    }).toThrow(/portalled/u);
  });

  it("refuses a component with a content slot, because the slot would have two nodes", () => {
    // A badge offers a content slot. React cannot render the instance's own
    // element, so a direct badge would have two slot nodes and the host's
    // children would land in the one React is not rendering.
    const DirectBadge = createReactComponent(badge, { element: "direct" });
    expect(() => {
      mount(createElement(DirectBadge as never, { label: "Live" }));
    }).toThrow(/content slot/u);
  });

  it("renders a component with no slot and no state of its own", () => {
    // Separator: no slot, no machine, one attribute set. The direct path's whole
    // case in one component.
    const host = mount(createElement(Separator, {}));
    expect(host.children.length).toBe(1);
    expect((host.children[0] as HTMLElement).tagName.toLowerCase()).toBe("div");
  });
});
