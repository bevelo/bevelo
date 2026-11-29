import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { Button, InlineButton } from "../src/button";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("InlineButton", () => {
  it("renders one element, the component's own button", () => {
    const host = mount(createElement(InlineButton, { label: "Save" }));
    expect(host.children.length).toBe(1);
    const el = host.children[0] as HTMLElement;
    expect(el.tagName.toLowerCase()).toBe("button");
    expect(el.getAttribute("data-slot")).toBe("button");
    expect(el.textContent).toContain("Save");
  });

  it("is valid inside a paragraph", () => {
    const host = mount(createElement("p", null, "Press ", createElement(InlineButton, { label: "here" }), " to continue"));
    const p = host.children[0] as HTMLElement;
    expect(p.querySelector("div")).toBeNull();
    expect(p.querySelector("button")).not.toBeNull();
  });

  it("fires the press callback", () => {
    const onClick = vi.fn();
    const host = mount(createElement(InlineButton, { label: "Go", onClick }));
    const el = host.querySelector("button") as HTMLElement;
    act(() => { el.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("honours disabled", () => {
    const host = mount(createElement(InlineButton, { label: "Nope", disabled: true }));
    const el = host.querySelector("button") as HTMLElement;
    expect(el.hasAttribute("disabled")).toBe(true);
    expect(el.getAttribute("aria-disabled")).toBe("true");
    expect(el.getAttribute("data-disabled")).toBe("");
    // The inline surface has no content slot; a JSX child is still rendered by
    // React, it just has no [data-slot=content] element around it.
    expect(el.querySelector("[data-slot=content]")).toBeNull();
  });

  it("the wrapper Button portals host JSX into its content slot", () => {
    const host = mount(createElement(Button, { label: "x" }, createElement("b", null, "Bold")));
    const slot = host.querySelector("button [data-slot=content]");
    expect(slot).not.toBeNull();
    expect(slot?.querySelector("b")?.textContent).toBe("Bold");
  });

  it("Button is the same single node, with description children", () => {
    const host = mount(
      createElement(Button, {
        label: "x",
        children: [{ tag: "b", children: ["Bold"] }],
      }),
    );
    expect(host.children.length).toBe(1);
    expect(host.querySelector("button")?.getAttribute("data-slot")).toBe("button");
    expect(host.querySelector("b")?.textContent).toBe("Bold");
  });
});
