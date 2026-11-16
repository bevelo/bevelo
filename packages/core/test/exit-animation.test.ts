// The exit-animation contract, from the outside.
//
// The ported stylesheets select `[data-starting-style]` and `[data-ending-style]`
// to mean "this layer is on its way in or out". A layer that mounts and unmounts
// in the same flush never gives CSS that interval, so the kit defers what a
// closing layer does to the document and reports the wait as two attributes.
//
// These tests read the behaviour the way an adapter and a stylesheet see it: the
// DOM attributes, the node's presence, and the dismissal that must not wait for
// the animation. Time is controlled by the test (fake timers), because jsdom has
// no `getAnimations`, no computed styles and no real frame clock — the fallback
// the contract documents.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { alertDialog } from "../src/components/alert-dialog";
import { dialog } from "../src/components/dialog";
import { drawer } from "../src/components/drawer";
import { hoverCard } from "../src/components/hover-card";
import { menu } from "../src/components/menu";
import { popover } from "../src/components/popover";
import { toast } from "../src/components/toast";
import { tooltip } from "../src/components/tooltip";
import { flush } from "../src/signal";
import {
  layerRoot,
  layers,
  PRESENCE_TIMEOUT,
  setInertOuter,
  setLayerRoot,
} from "../src/platform";

type Disposable = { dispose(): void };

const instances: Disposable[] = [];

function track<T extends Disposable>(instance: T): T {
  instances.push(instance);
  return instance;
}

/** One painted frame. jsdom's `requestAnimationFrame` (vitest turns
 * `pretendToBeVisual` on) is faked by the fake-timer clock, and the presence
 * helper clears an entry style a frame *and a task* later, so a couple of
 * frames is the honest unit. */
async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  flush();
}

/** The exit's own wait: the documented timer fallback, with a little slack. */
const EXIT = PRESENCE_TIMEOUT + 20;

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
  // Dispose while the fake clock is still installed: every pending exit and
  // entry timer is cancelled by the component's own cleanup.
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  vi.useRealTimers();
  layerRoot().replaceChildren();
  setInertOuter(false);
  setLayerRoot(undefined);
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  document.body.style.paddingRight = "";
  delete (window as { matchMedia?: unknown }).matchMedia;
});

function panelOf(slot: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
}

describe("closing defers only the removal", () => {
  it("keeps a closing dialog in the document with data-ending-style, then hides it", async () => {
    vi.useFakeTimers();
    const instance = track(dialog({ defaultOpen: true, label: "Settings" }));
    flush();
    const panel = panelOf("dialog-content");
    expect(panel).not.toBeNull();
    const node = panel as HTMLElement;

    instance.api.close();
    flush();

    // Still present, still painted, and already dismissed: the stylesheet has the
    // node and the attribute its exit rule selects.
    expect(node.isConnected).toBe(true);
    expect(node.getAttribute("data-state")).toBe("closed");
    expect(node.hasAttribute("data-ending-style")).toBe(true);
    expect(node.hasAttribute("hidden")).toBe(false);
    // Out of the keyboard order and the a11y tree while it fades.
    expect(node.hasAttribute("inert")).toBe(true);

    // The dismissal itself did not wait: no layer, no scroll lock.
    expect(layers()).toHaveLength(0);
    expect(document.documentElement.style.overflow).toBe("");

    await advance(EXIT);

    // The node is still the component's root — it stays mounted — but it is back
    // to the closed representation the view describes.
    expect(node.isConnected).toBe(true);
    expect(node.hasAttribute("hidden")).toBe(true);
    expect(node.hasAttribute("data-ending-style")).toBe(false);
    expect(node.hasAttribute("inert")).toBe(false);
    expect(node.getAttribute("data-state")).toBe("closed");
  });

  it("gives the backdrop the same exit as the panel it sits behind", async () => {
    vi.useFakeTimers();
    const instance = track(dialog({ defaultOpen: true, modal: true }));
    flush();
    const backdrop = document.querySelector<HTMLElement>("[data-dialog-backdrop]");
    expect(backdrop).not.toBeNull();
    const node = backdrop as HTMLElement;

    instance.api.close();
    flush();
    expect(node.hasAttribute("data-ending-style")).toBe(true);
    expect(node.hasAttribute("hidden")).toBe(false);

    await advance(EXIT);
    expect(node.hasAttribute("hidden")).toBe(true);
    expect(node.hasAttribute("data-ending-style")).toBe(false);
  });

  it("does not hang when the environment cannot report animations (jsdom)", async () => {
    // The premise of the fallback: no Web Animations API here.
    expect(typeof (document.body as { getAnimations?: unknown }).getAnimations).toBe("undefined");

    vi.useFakeTimers();
    const instance = track(popover({ defaultOpen: true, label: "Filters" }));
    flush();
    const node = panelOf("popover-content") as HTMLElement;

    instance.api.close();
    flush();
    expect(node.hasAttribute("data-ending-style")).toBe(true);

    // Not gone yet: the removal is deferred, not skipped.
    await advance(EXIT - 50);
    expect(node.hasAttribute("hidden")).toBe(false);
    expect(node.hasAttribute("data-ending-style")).toBe(true);

    // Gone once the documented timeout the test advanced has passed.
    await advance(100);
    expect(node.hasAttribute("hidden")).toBe(true);
    expect(node.hasAttribute("data-ending-style")).toBe(false);
  });

  it("reopening during the exit cancels it and keeps the layer open", async () => {
    vi.useFakeTimers();
    const instance = track(dialog({ defaultOpen: true }));
    flush();
    const node = panelOf("dialog-content") as HTMLElement;

    instance.api.close();
    flush();
    expect(node.hasAttribute("data-ending-style")).toBe(true);

    instance.api.open();
    flush();
    expect(node.getAttribute("data-state")).toBe("open");
    expect(node.hasAttribute("data-ending-style")).toBe(false);
    expect(node.hasAttribute("hidden")).toBe(false);

    // The abandoned exit's timer must not hide the reopened panel.
    await advance(EXIT * 2);
    expect(node.hasAttribute("hidden")).toBe(false);
    expect(node.getAttribute("data-state")).toBe("open");
  });

  it("keeps a closing toast's node until its exit settles, then removes it", async () => {
    vi.useFakeTimers();
    const instance = track(toast({ messages: [{ id: "saved", title: "Saved" }] }));
    flush();
    const item = document.querySelector<HTMLElement>('[data-id="saved"]');
    expect(item).not.toBeNull();
    const node = item as HTMLElement;

    instance.api.dismiss("saved");
    flush();
    expect(node.isConnected).toBe(true);
    expect(node.getAttribute("data-state")).toBe("closed");
    expect(node.hasAttribute("data-ending-style")).toBe(true);
    expect(node.hasAttribute("inert")).toBe(true);

    await advance(EXIT);
    expect(document.querySelector('[data-id="saved"]')).toBeNull();
  });
});

describe("opening marks the entry, then clears it", () => {
  it("sets data-starting-style for one painted frame", async () => {
    vi.useFakeTimers();
    const instance = track(dialog({}));
    flush();
    const node = panelOf("dialog-content") as HTMLElement;
    expect(node.hasAttribute("data-starting-style")).toBe(false);

    instance.api.open();
    flush();
    expect(node.getAttribute("data-state")).toBe("open");
    expect(node.hasAttribute("data-starting-style")).toBe(true);
    expect(node.hasAttribute("data-ending-style")).toBe(false);
    expect(node.hasAttribute("hidden")).toBe(false);

    await advance(64);
    // The attribute is the "before" style a transition starts from; it cannot
    // outlive the frame that painted it, or the layer keeps its entry look.
    expect(node.hasAttribute("data-starting-style")).toBe(false);
    expect(node.getAttribute("data-state")).toBe("open");
    expect(node.hasAttribute("hidden")).toBe(false);
  });

  it("leaves the attributes off a layer that mounts open", async () => {
    vi.useFakeTimers();
    const instance = track(dialog({ defaultOpen: true }));
    flush();
    const node = panelOf("dialog-content") as HTMLElement;
    // There was no transition to play: the panel was in the first paint.
    expect(node.hasAttribute("data-starting-style")).toBe(false);
    expect(node.hasAttribute("data-ending-style")).toBe(false);
    expect(node.getAttribute("data-state")).toBe("open");

    instance.api.close();
    flush();
  });
});

describe("reduced motion", () => {
  it("collapses the exit to the next frame", async () => {
    vi.useFakeTimers();
    stubReducedMotion(true);
    const instance = track(dialog({ defaultOpen: true }));
    flush();
    const node = panelOf("dialog-content") as HTMLElement;

    instance.api.close();
    flush();
    expect(node.hasAttribute("data-ending-style")).toBe(true);

    // One frame, not the 200 ms timeout.
    await advance(64);
    expect(node.hasAttribute("hidden")).toBe(true);
    expect(node.hasAttribute("data-ending-style")).toBe(false);
  });

  it("still removes the attributes when nothing ever styled them", async () => {
    vi.useFakeTimers();
    stubReducedMotion(false);
    const instance = track(tooltip({ defaultOpen: true, label: "Help", closeDelay: 0 }));
    flush();
    const node = panelOf("tooltip-content") as HTMLElement;

    instance.api.hide();
    // hide() waits out `closeDelay` on the injected clock; nothing here pins one,
    // so the close is one task later.
    await advance(1);
    flush();
    expect(node.hasAttribute("data-ending-style")).toBe(true);

    await advance(EXIT);
    expect(node.hasAttribute("hidden")).toBe(true);
    expect(node.hasAttribute("data-ending-style")).toBe(false);
    expect(node.hasAttribute("inert")).toBe(false);
  });
});

describe("every overlay family shares the contract", () => {
  /** Mounted open, so the exit is what each case is about. */
  interface Family {
    readonly name: string;
    readonly slot: string;
    mount(): { close(): void };
  }

  const families: readonly Family[] = [
    {
      name: "dialog",
      slot: "dialog-content",
      mount: () => {
        const instance = track(dialog({ defaultOpen: true }));
        flush();
        return { close: () => instance.api.close() };
      },
    },
    {
      name: "alert-dialog",
      slot: "alert-dialog-content",
      mount: () => {
        const instance = track(alertDialog({ defaultOpen: true }));
        flush();
        return { close: () => instance.api.close() };
      },
    },
    {
      name: "drawer",
      slot: "drawer-content",
      mount: () => {
        const instance = track(drawer({ defaultOpen: true }));
        flush();
        return { close: () => instance.api.close() };
      },
    },
    {
      name: "popover",
      slot: "popover-content",
      mount: () => {
        const instance = track(popover({ defaultOpen: true }));
        flush();
        return { close: () => instance.api.close() };
      },
    },
    {
      name: "tooltip",
      slot: "tooltip-content",
      mount: () => {
        // An immediate clock: the hide delay is not what this suite measures.
        const instance = track(
          tooltip({ defaultOpen: true, schedule: (run) => (run(), { cancel() {} }) }),
        );
        flush();
        return { close: () => instance.api.hide() };
      },
    },
    {
      name: "hover-card",
      slot: "hover-card-content",
      mount: () => {
        const instance = track(
          hoverCard({ defaultOpen: true, schedule: (run) => (run(), { cancel() {} }) }),
        );
        flush();
        return { close: () => instance.api.hide() };
      },
    },
    {
      name: "menu",
      slot: "menu-content",
      mount: () => {
        const instance = track(menu({ defaultOpen: true }));
        flush();
        return { close: () => instance.api.close() };
      },
    },
  ];

  for (const family of families) {
    it(`${family.name}: marks the exit, then settles into the closed layer`, async () => {
      vi.useFakeTimers();
      const { close } = family.mount();
      const node = panelOf(family.slot);
      expect(node, family.name).not.toBeNull();
      const layer = node as HTMLElement;
      expect(layer.getAttribute("data-state")).toBe("open");
      expect(layer.hasAttribute("hidden")).toBe(false);

      close();
      flush();
      expect(layer.getAttribute("data-state"), family.name).toBe("closed");
      expect(layer.hasAttribute("data-ending-style"), family.name).toBe(true);
      expect(layer.hasAttribute("hidden"), family.name).toBe(false);
      expect(layer.hasAttribute("inert"), family.name).toBe(true);

      await advance(EXIT);
      expect(layer.hasAttribute("hidden"), family.name).toBe(true);
      expect(layer.hasAttribute("data-ending-style"), family.name).toBe(false);
      expect(layer.hasAttribute("inert"), family.name).toBe(false);
    });
  }
});
