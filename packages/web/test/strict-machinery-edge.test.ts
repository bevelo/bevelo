// Edge paths in the strict element machinery: host callback properties with
// mapped reports, property overrides on attribute-bound options, SSR
// serialization skips, and hydration focus-path misses.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiDialogElement } from "../src/elements/dialog";
import { UiPopoverElement } from "../src/elements/popover";
import { UiTabsElement } from "../src/elements/tabs";
import { UiTooltipElement } from "../src/elements/tooltip";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("host callback properties", () => {
  it("invokes a host-assigned callback with the mapped report", () => {
    const element = mount(new UiDialogElement());
    const calls: unknown[] = [];
    (element as unknown as { onOpenChange: unknown }).onOpenChange = (...args: unknown[]) => {
      calls.push(args);
    };
    (element as unknown as { api: { open(): void } }).api.open();
    flush();
    expect(calls.length).toBeGreaterThan(0);
    const events: unknown[] = [];
    element.addEventListener("bevelo-open-change", (event) => events.push((event as CustomEvent).detail));
    (element as unknown as { api: { close(): void } }).api.close();
    flush();
    expect(events.length).toBeGreaterThan(0);
  });
});

describe("property overrides on attribute-bound options", () => {
  it("writes codec-accepted values through to the attribute", () => {
    const element = mount(new UiTooltipElement());
    element.setAttribute("label", "attribute");
    (element as unknown as { label: unknown }).label = "override";
    expect(element.getAttribute("label")).toBe("override");
    expect((element as unknown as { label: unknown }).label).toBe("override");
  });

  it("keeps codec-rejected values as property overrides", () => {
    const element = mount(new UiTooltipElement());
    (element as unknown as { open: unknown }).open = "yes";
    expect((element as unknown as { open: unknown }).open).toBe("yes");
    expect(element.hasAttribute("open")).toBe(false);
  });
});

describe("hydration focus restoration edge cases", () => {
  it("hydrates without throwing when the client tree has no node at the focused position", async () => {
    const { defineStrictElement } = await import("../src/strict/element");
    const { buttonPrimitive } = await import("@bevelo/core/primitives/button");
    document.body.innerHTML = '<bevelo-edge-probe hydrate><div><span><button type="button">deep</button></span></div></bevelo-edge-probe>';
    const host = document.body.querySelector("bevelo-edge-probe") as HTMLElement;
    const deep = host.querySelector("button") as HTMLButtonElement;
    deep.focus();
    expect(document.activeElement).toBe(deep);

    defineStrictElement(buttonPrimitive, {
      tag: "bevelo-edge-probe",
      bindings: { label: "text" },
      events: {},
      compose: ({ part }) => [part("root", ["flat"])],
    });
    flush();
    expect((host as unknown as { hydrated: boolean }).hydrated).toBe(true);
    expect(document.activeElement).not.toBe(deep);
  });

  it("preserves native Element prototype properties like children and id when primitives reserve those option names", () => {
    const popover = new UiPopoverElement();
    popover.id = "pop-native";
    document.body.append(popover);
    flush();
    expect(popover.id).toBe("pop-native");
    expect(typeof popover.children[Symbol.iterator]).toBe("function");
    expect([...popover.children]).toEqual([]);

    const tabs = new UiTabsElement();
    tabs.id = "tabs-native";
    document.body.append(tabs);
    flush();
    expect(tabs.id).toBe("tabs-native");
    expect(typeof tabs.children[Symbol.iterator]).toBe("function");
  });
});
