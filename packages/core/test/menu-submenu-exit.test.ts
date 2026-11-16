// A closing submenu keeps its node, the way every other layer in the kit does.
//
// The root panel always could: it stays mounted, so a presence helper owns its
// exit. A submenu panel is only mounted while it is open, so its exit is owned by
// the chain instead - the panel leaves the chain immediately (focus, aria and
// dismissal are synchronous) and stays in the tree, closed and inert, until its
// own animations settle. These tests read that from the outside: the attributes,
// the node's presence, and the clock a test advances, because jsdom has no
// getAnimations and the contract's fallback is a timer.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { menu } from "../src/components/menu";
import type { MenuItem } from "../src/components/menu";
import {
  layerRoot,
  layers,
  PRESENCE_TIMEOUT,
  setInertOuter,
  setLayerRoot,
} from "../src/platform";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof menu>;

const instances: Instance[] = [];

function track(instance: Instance): Instance {
  instances.push(instance);
  return instance;
}

/** The exit's own wait: the documented timer fallback, with a little slack. */
const EXIT = PRESENCE_TIMEOUT + 20;

/** One turn of the fake clock, then the render that turn scheduled. */
async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  flush();
}

/** Makes the document answer "reduce" to the media query the kit asks about. */
function stubReducedMotion(reduce: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

afterEach(() => {
  // Dispose while the fake clock is still installed, so every pending exit is
  // cancelled by the component's own cleanup rather than left running.
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  vi.useRealTimers();
  layerRoot().replaceChildren();
  setInertOuter(false);
  setLayerRoot(undefined);
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  delete (window as { matchMedia?: unknown }).matchMedia;
});

const items: MenuItem[] = [
  { id: "undo", label: "Undo" },
  {
    id: "view",
    label: "View",
    kind: "submenu",
    children: [
      {
        id: "zoom",
        label: "Zoom",
        kind: "submenu",
        children: [
          { id: "in", label: "Zoom in" },
          { id: "out", label: "Zoom out" },
        ],
      },
      { id: "reset", label: "Reset" },
    ],
  },
  {
    id: "format",
    label: "Format",
    kind: "submenu",
    children: [{ id: "bold", label: "Bold" }],
  },
];

function submenuPanel(key: string): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-menu-panel="' + key + '"]');
}

function itemByValue(root: ParentNode, id: string): HTMLElement {
  const element = root.querySelector<HTMLElement>('[data-value="' + id + '"]');
  if (!element) {
    throw new Error("missing item " + id);
  }
  return element;
}

function key(target: EventTarget, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

/** Opens the submenu of one row and returns its panel. The row names the panel:
 * a submenu panel is keyed by the path of the row that opened it. */
function openSubmenuAt(row: Element): HTMLElement {
  const panelKey = row.getAttribute("data-menu-key");
  if (panelKey === null) {
    throw new Error("not a menu row");
  }
  key(row, "ArrowRight");
  flush();
  const panel = submenuPanel(panelKey);
  if (!panel) {
    throw new Error("submenu did not open: " + panelKey);
  }
  return panel;
}

describe("a closing submenu keeps its node, then goes", () => {
  it("keeps the panel with data-ending-style until the clock advances", async () => {
    // The premise of the fallback: no Web Animations API in this environment.
    expect(typeof (document.body as { getAnimations?: unknown }).getAnimations).toBe("undefined");

    vi.useFakeTimers();
    const instance = track(menu({ defaultOpen: true, items }));
    flush();
    const panel = openSubmenuAt(itemByValue(instance.element, "view"));
    expect(panel.getAttribute("data-state")).toBe("open");

    // Left closes the level and hands focus back to the row that owns it.
    key(document.activeElement as Element, "ArrowLeft");
    flush();

    // Gone from the chain, still in the document: the stylesheet has the node and
    // the attribute its exit rule selects.
    expect(instance.api.openPath()).toEqual([]);
    expect(panel.isConnected).toBe(true);
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("data-ending-style")).toBe(true);
    expect(panel.hasAttribute("hidden")).toBe(false);
    // Out of the keyboard order and the accessibility tree while it fades.
    expect(panel.hasAttribute("inert")).toBe(true);

    // The dismissal itself did not wait: the row already says closed, focus is
    // back on it, and the submenu is not a layer any more (the root panel is the
    // only one left).
    expect(itemByValue(instance.element, "view").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement?.getAttribute("data-value")).toBe("view");
    expect(layers()).toHaveLength(1);

    // Not removed early: the wait is the documented timeout, so the node is still
    // there just before it elapses.
    await advance(EXIT - 50);
    expect(panel.isConnected).toBe(true);
    expect(panel.hasAttribute("data-ending-style")).toBe(true);

    await advance(100);
    expect(submenuPanel("view")).toBeNull();
    expect(panel.isConnected).toBe(false);
    // The root panel was never part of this: it is still open.
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });

  it("removes a closing submenu on the next frame under reduced motion", async () => {
    vi.useFakeTimers();
    stubReducedMotion(true);
    const instance = track(menu({ defaultOpen: true, items }));
    flush();
    const panel = openSubmenuAt(itemByValue(instance.element, "view"));

    key(document.activeElement as Element, "ArrowLeft");
    flush();
    expect(panel.hasAttribute("data-ending-style")).toBe(true);

    // One frame, not the two hundred milliseconds a stylesheet gets.
    await advance(64);
    expect(panel.isConnected).toBe(false);
    expect(submenuPanel("view")).toBeNull();
  });

  it("cancels the exit when the submenu reopens", async () => {
    vi.useFakeTimers();
    const instance = track(menu({ defaultOpen: true, items }));
    flush();
    const panel = openSubmenuAt(itemByValue(instance.element, "view"));

    key(document.activeElement as Element, "ArrowLeft");
    flush();
    expect(panel.hasAttribute("data-ending-style")).toBe(true);

    // The trigger has focus again, so Right reopens the same panel.
    key(document.activeElement as Element, "ArrowRight");
    flush();
    expect(instance.api.openPath()).toEqual(["view"]);
    expect(panel.isConnected).toBe(true);
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("data-ending-style")).toBe(false);
    expect(panel.hasAttribute("inert")).toBe(false);

    // The abandoned exit's timer must not remove the reopened panel.
    await advance(EXIT * 2);
    expect(submenuPanel("view")).toBe(panel);
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("data-ending-style")).toBe(false);
  });
});

describe("the chain stays whole", () => {
  it("removes every panel under a closing ancestor", async () => {
    vi.useFakeTimers();
    const instance = track(menu({ defaultOpen: true, items }));
    flush();
    const view = openSubmenuAt(itemByValue(instance.element, "view"));
    const zoom = openSubmenuAt(itemByValue(view, "zoom"));
    expect(instance.api.openPath()).toEqual(["view", "zoom"]);
    expect(zoom.getAttribute("data-state")).toBe("open");

    // Escape calms one level, then the root menu closes the whole chain.
    key(document.body, "Escape");
    flush();
    expect(instance.api.openPath()).toEqual(["view"]);

    instance.api.close();
    flush();

    // Every panel is leaving at once: the ancestor is not left fading alone and
    // the descendant is not orphaned on screen.
    expect(instance.api.openPath()).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(layers()).toHaveLength(0);
    for (const panel of [view, zoom]) {
      expect(panel.isConnected).toBe(true);
      expect(panel.getAttribute("data-state")).toBe("closed");
      expect(panel.hasAttribute("data-ending-style")).toBe(true);
    }

    await advance(EXIT);
    expect(submenuPanel("view")).toBeNull();
    expect(submenuPanel("view/zoom")).toBeNull();
    expect(document.querySelectorAll("[data-menu-panel]")).toHaveLength(0);
  });

  it("empties the chain when the host closes the menu through its value", async () => {
    vi.useFakeTimers();
    const instance = track(menu({ open: true, items }));
    flush();
    openSubmenuAt(itemByValue(instance.element, "view"));
    expect(instance.api.openPath()).toEqual(["view"]);

    // The host's value is the whole menu: closing it closes the chain, and a
    // later open must not find a submenu still marked open.
    instance.update({ open: false, items });
    flush();
    expect(instance.api.openPath()).toEqual([]);

    await advance(EXIT);
    expect(submenuPanel("view")).toBeNull();

    instance.update({ open: true, items });
    flush();
    expect(instance.api.openPath()).toEqual([]);
    expect(submenuPanel("view")).toBeNull();
  });

  it("does not resurrect a panel whose sibling opens during its exit", async () => {
    vi.useFakeTimers();
    const instance = track(menu({ defaultOpen: true, items }));
    flush();
    const view = openSubmenuAt(itemByValue(instance.element, "view"));
    key(document.activeElement as Element, "ArrowLeft");
    flush();
    expect(view.hasAttribute("data-ending-style")).toBe(true);

    // Another submenu opens while the old one is still fading out.
    openSubmenuAt(itemByValue(instance.element, "format"));
    const format = submenuPanel("format");
    expect(instance.api.openPath()).toEqual(["format"]);
    expect(format?.getAttribute("data-state")).toBe("open");

    // The old panel is still leaving, and is still closed: a chain that closes
    // cannot be reopened by a sibling opening.
    expect(view.isConnected).toBe(true);
    expect(view.getAttribute("data-state")).toBe("closed");
    expect(itemByValue(instance.element, "view").getAttribute("aria-expanded")).toBe("false");

    await advance(EXIT * 2);
    expect(submenuPanel("view")).toBeNull();
    expect(submenuPanel("format")?.getAttribute("data-state")).toBe("open");
    expect(instance.api.openPath()).toEqual(["format"]);
  });
});
