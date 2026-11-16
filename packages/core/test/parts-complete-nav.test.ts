// The navigation menu's structural parts.
//
// The ported stylesheet renders the bar's panels inside one shared viewport, so
// the gaps were never markup the panel could fill by itself: the bar needed a
// positioned box of its own, a wrapper around each trigger row, and an arrow
// under the open trigger. Two of the reference's five parts are deliberately
// absent here:
//
// - `link` and `link-icon`. The reference's link is a row the primitive builds
//   from its data model. Our content is the host's own children (a Node array,
//   not a list of destination records), so a link row is host-composed: naming
//   it would mean either taking the host's element over or emitting a dead slot
//   name that no rendered link carries. The test at the bottom pins that
//   decision: the links the host passes keep their own attributes, and the
//   component names none of them.
// - `item` is present, because the host does pass sections through `items`;
//   `viewport` and `indicator` are the bar's own chrome.
//
// Every element here keeps both namespaces: `data-slot` is the reference's name
// a ported stylesheet matches, `data-part` is our own contract.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { navigationMenu } from "../src/components/navigation-menu";
import type { NavigationMenuItem } from "../src/components/navigation-menu";
import { layerRoot } from "../src/platform";
import { flush } from "../src/signal";

interface Instance {
  readonly element: HTMLElement;
  readonly api?: unknown;
  dispose(): void;
}

const instances: Instance[] = [];

function mount<T extends Instance>(instance: T): T {
  document.body.append(instance.element);
  instances.push(instance);
  return instance;
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  layerRoot().replaceChildren();
  document.body.innerHTML = "";
});

/** The element carrying both names, or a failure naming the one that is missing. */
function part(root: ParentNode, slot: string, partName: string, index = 0): HTMLElement {
  const all = [...root.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)];
  const element = all[index];
  if (element === undefined) {
    throw new Error(`no element carries data-slot="${slot}" (found ${all.length})`);
  }
  expect(element.getAttribute("data-part")).toBe(partName);
  return element;
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

const items: NavigationMenuItem[] = [
  {
    id: "docs",
    label: "Docs",
    content: [
      { tag: "a", attrs: { href: "#guides" }, children: ["Guides"] },
      { tag: "a", attrs: { href: "#api" }, children: ["API"] },
    ],
  },
  { id: "pricing", label: "Pricing", content: [{ tag: "p", children: ["Plans"] }] },
  { id: "about", label: "About" },
];

function triggerOf(root: Element, id: string): HTMLButtonElement {
  const button = root.querySelector<HTMLButtonElement>('[data-value="' + id + '"]');
  if (!button) {
    throw new Error("missing trigger " + id);
  }
  return button;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function press(target: EventTarget): PointerEvent {
  const event = new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function key(target: EventTarget, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("navigation-menu item part", () => {
  it("wraps every trigger row in an item, named in both namespaces", () => {
    const instance = mount(navigationMenu({ items }));
    flush();
    const list = instance.element.querySelector("ul") as HTMLElement;
    expect(list.children).toHaveLength(3);
    for (let index = 0; index < 3; index += 1) {
      const item = part(list, "navigation-menu-item", "item", index);
      expect(item.tagName).toBe("LI");
      expect(item.getAttribute("role")).toBe("none");
      // The item holds the trigger it wraps, not an empty marker.
      expect(item.querySelector('[role="menuitem"]')).not.toBeNull();
      expect(item.getAttribute("data-state")).toBe("closed");
    }
    click(triggerOf(instance.element, "pricing"));
    flush();
    expect(part(list, "navigation-menu-item", "item", 1).getAttribute("data-state")).toBe("open");
    expect(part(list, "navigation-menu-item", "item", 0).getAttribute("data-state")).toBe("closed");
  });
});

describe("navigation-menu viewport part", () => {
  it("is one box for the whole bar, closed and empty while nothing is open", () => {
    const instance = mount(navigationMenu({ items }));
    flush();
    const viewports = [...instance.element.querySelectorAll<HTMLElement>('[data-slot="navigation-menu-viewport"]')];
    expect(viewports).toHaveLength(1);
    const viewport = part(instance.element, "navigation-menu-viewport", "viewport");
    expect(viewport.getAttribute("data-state")).toBe("closed");
    expect(viewport.hasAttribute("hidden")).toBe(true);
    expect(viewport.children).toHaveLength(0);
  });

  it("holds the open panel and sizes itself from that panel's box", () => {
    const instance = mount(navigationMenu({ items }));
    flush();
    const panel = document.querySelector<HTMLElement>('[data-menu-panel="docs"]') as HTMLElement;
    panel.getBoundingClientRect = () => rect(0, 0, 322, 140);

    click(triggerOf(instance.element, "docs"));
    flush();
    const viewport = part(instance.element, "navigation-menu-viewport", "viewport");
    expect(viewport.getAttribute("data-state")).toBe("open");
    expect(viewport.hasAttribute("hidden")).toBe(false);
    // The panel is the region the trigger controls, and it lives in the box.
    expect(panel.parentElement).toBe(viewport);
    expect(panel.getAttribute("role")).toBe("region");
    expect(panel.getAttribute("aria-labelledby")).toBe(triggerOf(instance.element, "docs").id);
    expect(viewport.style.getPropertyValue("--viewport-width")).toBe("322px");
    expect(viewport.style.getPropertyValue("--viewport-height")).toBe("140px");

    // Switching sections reuses the same box and re-measures the new panel.
    const pricing = document.querySelector<HTMLElement>('[data-menu-panel="pricing"]') as HTMLElement;
    pricing.getBoundingClientRect = () => rect(0, 0, 202, 96);
    click(triggerOf(instance.element, "pricing"));
    flush();
    expect(pricing.parentElement).toBe(viewport);
    expect(viewport.style.getPropertyValue("--viewport-width")).toBe("202px");
    expect(viewport.style.getPropertyValue("--viewport-height")).toBe("96px");
    // The panel that closed left the box for its portal home.
    expect(panel.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
  });

  it("is positioned against the open trigger, below its start edge", () => {
    const instance = mount(navigationMenu({ items }));
    flush();
    const trigger = triggerOf(instance.element, "docs");
    trigger.getBoundingClientRect = () => rect(40, 12, 70, 30);

    click(trigger);
    flush();
    const viewport = part(instance.element, "navigation-menu-viewport", "viewport");
    expect(viewport.getAttribute("data-placement")).toBe("bottom-start");
    // Anchored below the trigger (12 + 30 + the engine's 8px offset) and
    // aligned with its start edge.
    expect(viewport.style.transform).toBe("translate(40px, 50px)");
  });

  it("stays the layer element: inside presses keep it, outside presses and Escape close it", () => {
    const instance = mount(navigationMenu({ items }));
    flush();
    click(triggerOf(instance.element, "docs"));
    flush();
    const panel = document.querySelector<HTMLElement>('[data-menu-panel="docs"]') as HTMLElement;
    const link = panel.querySelector("a") as HTMLAnchorElement;

    // A press inside the panel belongs to the viewport, so it is not outside.
    press(link);
    flush();
    expect(instance.element.getAttribute("data-state")).toBe("open");

    const outside = document.createElement("div");
    document.body.append(outside);
    press(outside);
    flush();
    expect(instance.element.getAttribute("data-state")).toBe("closed");

    // Escape closes from inside the panel and gives focus back to the trigger.
    click(triggerOf(instance.element, "docs"));
    flush();
    (panel.querySelector("a") as HTMLAnchorElement).focus();
    const escape = key(document.activeElement as Element, "Escape");
    flush();
    expect(escape.defaultPrevented).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(document.activeElement).toBe(triggerOf(instance.element, "docs"));
  });
});

describe("navigation-menu indicator part", () => {
  it("is decorative, untabbable and carries the open trigger's box", () => {
    const instance = mount(navigationMenu({ items }));
    flush();
    const indicator = part(instance.element, "navigation-menu-indicator", "indicator");
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    expect(indicator.hasAttribute("tabindex")).toBe(false);
    expect(indicator.hasAttribute("data-visible")).toBe(false);

    const nav = instance.element;
    nav.getBoundingClientRect = () => rect(100, 40, 400, 30);
    const trigger = triggerOf(nav, "docs");
    trigger.getBoundingClientRect = () => rect(120, 45, 60, 30);

    click(trigger);
    flush();
    expect(indicator.hasAttribute("data-visible")).toBe(true);
    expect(indicator.style.getPropertyValue("--active-item-left")).toBe("20px");
    expect(indicator.style.getPropertyValue("--active-item-top")).toBe("5px");
    expect(indicator.style.getPropertyValue("--active-item-width")).toBe("60px");
    expect(indicator.style.getPropertyValue("--active-item-height")).toBe("30px");
    expect(indicator.style.getPropertyValue("--active-item-right")).toBe("80px");
    expect(indicator.style.getPropertyValue("--active-item-bottom")).toBe("35px");
    // The box is relative to the bar, which is the indicator's container.
    expect(indicator.style.getPropertyValue("--active-item-left")).not.toBe("120px");
  });
});

describe("navigation-menu host-composed link rows", () => {
  it("leaves the links in the host's content unmarked", () => {
    const instance = mount(navigationMenu({ items }));
    flush();
    click(triggerOf(instance.element, "docs"));
    flush();
    const panel = document.querySelector<HTMLElement>('[data-menu-panel="docs"]') as HTMLElement;
    const links = [...panel.querySelectorAll("a")];
    expect(links).toHaveLength(2);
    for (const link of links) {
      // Host children are rendered as given: the component adds no part to an
      // element it does not own, and there are no empty link parts either.
      expect(link.hasAttribute("data-part")).toBe(false);
      expect(link.hasAttribute("data-slot")).toBe(false);
      expect(link.getAttribute("href")).toBeTruthy();
    }
    expect(document.querySelectorAll('[data-slot="navigation-menu-link"]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-slot="navigation-menu-link-icon"]')).toHaveLength(0);
  });
});
