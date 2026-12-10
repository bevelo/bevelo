// Interaction verification for the strict element path: the elements table
// proves registration, but not that property-carried data renders, that the
// machine answers a press, or that an overlay opens. These do.
import { definePrimitive, flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiAccordionElement } from "../src/elements/accordion";
import { UiTabsElement } from "../src/elements/tabs";
import { UiSelectElement } from "../src/elements/select";
import { UiMenuElement } from "../src/elements/menu";
import { UiDialogElement } from "../src/elements/dialog";
import { defineStrictElement, partChild, portalContainerOf } from "../src/strict/element";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

describe("strict element interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.querySelector("[data-portal]")?.remove();
    for (const node of document.querySelectorAll("[data-portal]")) node.remove();
  });

  it("accordion renders property-carried items and opens on click", () => {
    const element = mount(new UiAccordionElement());
    (element as unknown as { items: unknown }).items = [
      { value: "a", label: "Alpha", content: [{ tag: "p", children: ["A body"] }] },
      { value: "b", label: "Beta", content: [{ tag: "p", children: ["B body"] }] },
    ];
    flush();
    const triggers = element.querySelectorAll('[data-part="trigger"]');
    expect(triggers.length).toBe(2);
    (triggers[0] as HTMLElement).click();
    flush();
    expect(element.textContent).toContain("A body");
  });

  it("tabs renders items, selects on click and reports", () => {
    const element = mount(new UiTabsElement());
    (element as unknown as { items: unknown }).items = [
      { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
      { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
    ];
    flush();
    const reports: unknown[] = [];
    element.addEventListener("bevelo-change", (event) => reports.push((event as CustomEvent).detail));
    const tabs = element.querySelectorAll('[data-part="tab"]');
    expect(tabs.length).toBe(2);
    (tabs[1] as HTMLElement).click();
    flush();
    expect(reports).toEqual(["two"]);
    expect(element.textContent).toContain("Second");
  });

  it("select opens the portalled panel on trigger press", () => {
    const element = mount(new UiSelectElement());
    (element as unknown as { options: unknown }).options = [
      { value: "x", label: "Xray" },
      { value: "y", label: "Yankee" },
    ];
    flush();
    const trigger = element.querySelector('[data-part="button"]') as HTMLElement;
    expect(trigger).not.toBeNull();
    trigger.click();
    flush();
    const panel = document.querySelector('[data-portal="bevelo-select"] [data-part="listbox"]');
    expect(panel).not.toBeNull();
    expect(panel?.textContent).toContain("Xray");
    const options = document.querySelectorAll('[data-part="option"]');
    (options[0] as HTMLElement).click();
    flush();
    expect(element.textContent).toContain("Xray");
  });

  it("menu renders the tree when opened and reports a selection", () => {
    const element = mount(new UiMenuElement());
    (element as unknown as { items: unknown }).items = [
      { id: "copy", kind: "item", label: "Copy" },
      { id: "paste", kind: "item", label: "Paste" },
    ];
    flush();
    const selections: unknown[] = [];
    element.addEventListener("bevelo-select", (event) => selections.push((event as CustomEvent).detail));
    element.api.open();
    flush();
    const tree = document.querySelector('[data-portal="bevelo-menu"]');
    expect(tree?.textContent).toContain("Copy");
    const item = document.querySelector('[data-menu-key="copy"]') as HTMLElement;
    expect(item).not.toBeNull();
    item.click();
    flush();
    expect(selections.length).toBeGreaterThan(0);
  });

  it("isolates multiple <bevelo-dialog> instances without portal collisions", () => {
    const first = mount(new UiDialogElement());
    first.setAttribute("label", "First Dialog");
    const second = mount(new UiDialogElement());
    second.setAttribute("label", "Second Dialog");
    flush();

    const firstPortal = portalContainerOf(first);
    const secondPortal = portalContainerOf(second);
    expect(firstPortal).toBeDefined();
    expect(secondPortal).toBeDefined();
    expect(firstPortal).not.toBe(secondPortal);

    first.api.open();
    flush();
    const firstPanel = firstPortal!.querySelector('[role="dialog"]')!;
    const secondPanel = secondPortal!.querySelector('[role="dialog"]')!;
    expect(firstPanel.hasAttribute("hidden")).toBe(false);
    expect(secondPanel.hasAttribute("hidden")).toBe(true);

    second.api.open();
    flush();
    expect(secondPanel.hasAttribute("hidden")).toBe(false);
  });

  it("runs host listeners before kit listeners and lets preventDefault veto the kit handler", () => {
    const calls: string[] = [];
    const testPrimitive = definePrimitive<Record<string, never>, { clicks: number }, { inc(): void }>({
      name: "web-host-first-test",
      state: () => ({ clicks: 0 }),
      api: ({ get, set }) => ({
        inc() {
          calls.push("kit");
          set({ clicks: get().clicks + 1 });
        },
      }),
      slots: () => ({
        root: {
          tag: "button",
          on: (_s, _o, ctx) => ({
            click: () => ctx.api.inc(),
          }),
        },
      }),
    });

    const instance = testPrimitive();
    const child = partChild(instance, "root", ["Tap"], {
      key: "stable-root",
      onClick: (event: Event) => {
        calls.push("host");
        event.preventDefault();
      },
    });
    expect(child?.key).toBe("stable-root");
    expect(child?.attrs["key"]).toBeUndefined();
    const clickHandler = child?.on?.["click"];
    if (clickHandler === undefined) {
      throw new Error("expected part click listener");
    }
    const event = new MouseEvent("click", { cancelable: true });
    clickHandler(event);
    expect(calls).toEqual(["host"]);
    expect(instance.get().clicks).toBe(0);
    instance.dispose();
    void defineStrictElement;
  });
});
