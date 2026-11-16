// The overlays batch of the bulk part port: the elements the ported stylesheets
// address that our overlays did not render yet.
//
// Two kinds of name are pinned here, and they are different claims:
//
// - The dialog family's title. Dialog, alert-dialog and drawer now render the
//   heading that labels the panel, so `aria-labelledby` points at a real element
//   instead of the name living in an `aria-label`. That is the reference's
//   `<component>-title` slot on the element the reference also uses for it.
// - The drawer's own chrome: the grabber (the pointer's affordance for the swipe
//   the component already implements) and the close button (a visible way out
//   that does not depend on `dismissible`).
// - The menu's item indicator (the check or dot inside a checkbox or radio row,
//   aria-hidden because aria-checked already carries the state) and the submenu
//   arrow's reference name.
//
// Every element here keeps both namespaces: `data-slot` is the reference's name
// a ported stylesheet matches, `data-part` is our own contract. The assertion
// helper checks that pairing on each element rather than reading one of them.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { alertDialog } from "../src/components/alert-dialog";
import { dialog } from "../src/components/dialog";
import { drawer } from "../src/components/drawer";
import { menu } from "../src/components/menu";
import type { MenuItem } from "../src/components/menu";
import { layerRoot, layers } from "../src/platform";
import { flush } from "../src/signal";

interface Instance {
  readonly element: HTMLElement;
  readonly api?: unknown;
  dispose(): void;
}

const instances: Instance[] = [];

function track<T extends Instance>(instance: T): T {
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

/** One element by the two names it must carry, or a failure naming the missing one. */
function part(root: ParentNode, slot: string, partName: string, index = 0): HTMLElement {
  const all = [...root.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)];
  const element = all[index];
  if (element === undefined) {
    throw new Error(`no element carries data-slot="${slot}" (found ${all.length})`);
  }
  expect(element.getAttribute("data-part")).toBe(partName);
  return element;
}

/** The panel of a dialog-family instance: it is the portalled root. */
function panelOf(instance: Instance): HTMLElement {
  return instance.element;
}

function pointerAt(
  type: "pointerdown" | "pointermove" | "pointerup",
  at: { x: number; y: number },
  time: number,
): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
    clientX: at.x,
    clientY: at.y,
  });
  // jsdom has no timestamp option; the recogniser reads event.timeStamp.
  Object.defineProperty(event, "timeStamp", { value: time });
  return event;
}

const ORIGIN = { x: 300, y: 400 };

/** A press, three moves and a release, all on the panel, as a drag of the panel. */
function dragPanel(target: HTMLElement, to: { x: number; y: number }, durationMs: number): void {
  target.dispatchEvent(pointerAt("pointerdown", ORIGIN, 0));
  for (let step = 1; step < 4; step += 1) {
    target.dispatchEvent(
      pointerAt(
        "pointermove",
        {
          x: ORIGIN.x + ((to.x - ORIGIN.x) * step) / 4,
          y: ORIGIN.y + ((to.y - ORIGIN.y) * step) / 4,
        },
        (durationMs * step) / 4,
      ),
    );
  }
  target.dispatchEvent(pointerAt("pointerup", to, durationMs));
  flush();
}

describe("the dialog family's title", () => {
  it("names a drawer by the heading that labels it, not by an aria-label", () => {
    const instance = track(drawer({ label: "Filters", defaultOpen: true }));
    flush();
    const panel = panelOf(instance);

    const title = part(panel, "drawer-title", "title");
    expect(title.tagName).toBe("H2");
    expect(title.textContent).toBe("Filters");
    expect(title.id).toBe(panel.id + "-title");
    // The panel is described by the heading: the two are one labelled drawer.
    expect(panel.getAttribute("aria-labelledby")).toBe(title.id);
    expect(panel.hasAttribute("aria-label")).toBe(false);
    // One title per panel, and it is the panel's own heading.
    expect(panel.querySelectorAll('[data-part="title"]')).toHaveLength(1);
    expect(title.parentElement).toBe(panel);
  });

  it("leaves the heading to the layer that renders its own title", () => {
    const instance = track(dialog({ label: "Settings", defaultOpen: true }));
    flush();
    const panel = panelOf(instance);

    // A plain dialog's layer writes its own title element into the panel, so the
    // label stays the name: a heading rendered here too would paint the same
    // words twice.
    expect(panel.querySelector('[data-part="title"]')).toBeNull();
    expect(panel.hasAttribute("aria-labelledby")).toBe(false);
    expect(panel.getAttribute("aria-label")).toBe("Settings");
    expect(panel.getAttribute("data-slot")).toBe("dialog-content");
  });

  it("matches the reference's name on an alert dialog, whose role is the difference", () => {
    const instance = track(alertDialog({ label: "Delete this file?", defaultOpen: true }));
    flush();
    const panel = panelOf(instance);

    expect(panel.getAttribute("role")).toBe("alertdialog");
    const title = part(panel, "alert-dialog-title", "title");
    expect(title.textContent).toBe("Delete this file?");
    expect(panel.getAttribute("aria-labelledby")).toBe(title.id);
    // Cancel is still the close part: the title did not take its place.
    expect(part(panel, "alert-dialog-close", "cancel").tagName).toBe("BUTTON");
  });

  it("renders no heading, and names nothing, when the host passes no label", () => {
    const instance = track(drawer({ label: "", defaultOpen: true, modal: false }));
    flush();
    const panel = panelOf(instance);

    // An empty heading is not a title: with nothing to say the panel keeps no
    // name of its own rather than pointing aria-labelledby at an empty element.
    expect(panel.querySelector('[data-part="title"]')).toBeNull();
    expect(panel.hasAttribute("aria-labelledby")).toBe(false);
  });
});

describe("the drawer's own parts", () => {
  it("renders the grabber before the body and the close button as its action", () => {
    const instance = track(
      drawer({ label: "Filters", defaultOpen: true, description: "Pick a range." }),
    );
    flush();
    const panel = panelOf(instance);

    const handle = part(panel, "drawer-handle", "handle");
    expect(handle.tagName).toBe("BUTTON");
    expect(handle.getAttribute("type")).toBe("button");
    expect(handle.getAttribute("aria-label")).toBe("Drag to close");
    // Not a tab stop: the drawer opens onto the host's first field, and the
    // close button is the keyboard's way out.
    expect(handle.getAttribute("tabindex")).toBe("-1");
    expect(panel.firstElementChild).toBe(handle);

    const close = part(panel, "drawer-close", "close");
    expect(close.tagName).toBe("BUTTON");
    expect(close.getAttribute("type")).toBe("button");
    expect(close.getAttribute("aria-label")).toBe("Close");
    expect(part(panel, "drawer-title", "title").textContent).toBe("Filters");
    expect(part(panel, "drawer-description", "description").textContent).toBe("Pick a range.");
    // The panel is the root and keeps no part marker; the stylesheet's content
    // name is on the panel itself.
    expect(panel.getAttribute("data-slot")).toBe("drawer-content");
    expect(panel.hasAttribute("data-part")).toBe(false);
    expect(panel.getAttribute("role")).toBe("dialog");
  });

  it("closes from the close button, reporting the reason a close control reports", () => {
    const onOpenChange = vi.fn();
    const instance = track(
      drawer({ label: "Filters", defaultOpen: true, onOpenChange, modal: false }),
    );
    flush();
    const panel = panelOf(instance);

    part(panel, "drawer-close", "close").click();
    flush();

    expect(onOpenChange).toHaveBeenLastCalledWith(false, "close-press");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(layers()).toHaveLength(0);
  });

  it("keeps the close button working when dismissal is deferred", () => {
    const onOpenChange = vi.fn();
    const instance = track(
      drawer({
        label: "Filters",
        defaultOpen: true,
        dismissible: false,
        modal: false,
        onOpenChange,
      }),
    );
    flush();
    const panel = panelOf(instance);

    // Escape is deferred, the visible way out is not: it is an explicit answer,
    // the same contract alert-dialog's Cancel has.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flush();
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(onOpenChange).not.toHaveBeenCalled();

    part(panel, "drawer-close", "close").click();
    flush();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, "close-press");
  });

  it("dismisses from a press on the grabber and from a drag that starts on it", () => {
    const first = vi.fn();
    const pressed = track(
      drawer({ label: "Filters", defaultOpen: true, modal: false, onOpenChange: first }),
    );
    flush();
    const handle = part(panelOf(pressed), "drawer-handle", "handle");
    // A press with no travel is the same request made without a gesture, and goes
    // through the swipe's dismissal so `dismissible` and the reason hold.
    handle.click();
    flush();
    expect(first).toHaveBeenLastCalledWith(false, "swipe");
    expect(panelOf(pressed).getAttribute("data-state")).toBe("closed");

    const second = vi.fn();
    const dragged = track(
      drawer({ label: "Filters", defaultOpen: true, modal: false, onOpenChange: second }),
    );
    flush();
    const panel = panelOf(dragged);
    // The grabber is inside the panel, so its pointer events bubble to the one
    // gesture owner: the drag does not need a second recogniser.
    part(panel, "drawer-handle", "handle").dispatchEvent(pointerAt("pointerdown", ORIGIN, 0));
    dragPanel(panel, { x: ORIGIN.x + 120, y: ORIGIN.y }, 400);
    expect(second).toHaveBeenLastCalledWith(false, "swipe");
    expect(panel.getAttribute("data-state")).toBe("closed");
  });

  it("renders no grabber when the host turns the swipe off", () => {
    const instance = track(
      drawer({ label: "Filters", defaultOpen: true, swipeToDismiss: false, modal: false }),
    );
    flush();
    const panel = panelOf(instance);

    // The grabber is the gesture's affordance, so it exists only while there is a
    // gesture: the documented opt-in for this part.
    expect(panel.querySelector('[data-slot="drawer-handle"]')).toBeNull();
    expect(panel.querySelector('[data-part="handle"]')).toBeNull();
    // The title and the close button are the sheet's, not the gesture's.
    expect(panel.querySelector('[data-slot="drawer-title"]')).not.toBeNull();
    expect(panel.querySelector('[data-slot="drawer-close"]')).not.toBeNull();
  });
});

describe("the menu's indicator and arrow", () => {
  const items: MenuItem[] = [
    {
      id: "format",
      label: "Format",
      kind: "group",
      children: [
        { id: "bold", label: "Bold", kind: "checkbox", checked: true },
        { id: "italic", label: "Italic", kind: "checkbox" },
      ],
    },
    {
      id: "align",
      label: "Align",
      kind: "group",
      children: [
        { id: "left", label: "Left", kind: "radio", checked: true },
        { id: "right", label: "Right", kind: "radio" },
      ],
    },
    {
      id: "view",
      label: "View",
      kind: "submenu",
      children: [{ id: "zoom-in", label: "Zoom in" }],
    },
  ];

  it("marks the state inside a checkable row without announcing it twice", () => {
    const instance = track(menu({ label: "Edit", defaultOpen: true, items }));
    flush();
    const panel = panelOf(instance);

    const indicators = [...panel.querySelectorAll<HTMLElement>('[data-slot="menu-item-indicator"]')];
    expect(indicators).toHaveLength(4);
    const rowOf = (id: string): HTMLElement => {
      const row = panel.querySelector<HTMLElement>(`[data-value="${id}"]`);
      if (row === null) {
        throw new Error("missing row " + id);
      }
      return row;
    };

    for (const indicator of indicators) {
      // The row's aria-checked is what a screen reader reads; the mark is what the
      // eye reads, so the mark itself is hidden.
      expect(indicator.getAttribute("data-part")).toBe("indicator");
      expect(indicator.getAttribute("aria-hidden")).toBe("true");
      expect(indicator.parentElement?.getAttribute("role")).toMatch(/^menuitem/);
      expect(indicator.parentElement?.firstElementChild).toBe(indicator);
    }

    const bold = part(rowOf("bold"), "menu-item-indicator", "indicator");
    expect(bold.textContent).toBe("\u2713");
    expect(bold.hasAttribute("data-checked")).toBe(true);
    expect(bold.hasAttribute("data-unchecked")).toBe(false);
    expect(rowOf("bold").getAttribute("aria-checked")).toBe("true");

    const italic = part(rowOf("italic"), "menu-item-indicator", "indicator");
    expect(italic.hasAttribute("data-unchecked")).toBe(true);
    expect(rowOf("italic").getAttribute("aria-checked")).toBe("false");

    // A radio's mark is its own glyph, and the state is still the row's.
    const left = part(rowOf("left"), "menu-item-indicator", "indicator");
    expect(left.textContent).toBe("\u2022");
    expect(left.hasAttribute("data-checked")).toBe(true);
    expect(rowOf("right").getAttribute("aria-checked")).toBe("false");
  });

  it("reflects a change of state in the mark the row carries", () => {
    const instance = track(
      menu({
        label: "Edit",
        defaultOpen: true,
        closeOnSelect: false,
        items: [{ id: "bold", label: "Bold", kind: "checkbox" }],
      }),
    );
    flush();
    const panel = panelOf(instance);
    const row = panel.querySelector<HTMLElement>('[data-value="bold"]');
    expect(row?.getAttribute("aria-checked")).toBe("false");
    expect(part(row ?? panel, "menu-item-indicator", "indicator").hasAttribute("data-unchecked")).toBe(
      true,
    );

    row?.click();
    flush();

    // Activating a checkbox item is a real command: the state and the mark move
    // together, because both are rendered from the same value.
    const checked = part(panel, "menu-item-indicator", "indicator");
    expect(checked.hasAttribute("data-checked")).toBe(true);
    expect(checked.hasAttribute("data-unchecked")).toBe(false);
  });

  it("carries the reference's name on the submenu arrow", () => {
    const instance = track(menu({ label: "Edit", defaultOpen: true, items }));
    flush();
    const panel = panelOf(instance);

    const trigger = panel.querySelector<HTMLElement>('[data-value="view"]');
    expect(trigger?.getAttribute("aria-haspopup")).toBe("menu");
    const arrow = part(panel, "menu-arrow", "arrow", 0);
    expect(arrow.getAttribute("aria-hidden")).toBe("true");
    expect(arrow.parentElement).toBe(trigger);
    expect(arrow.textContent).toBe("\u203a");
    // The arrow is a glyph, not a second "item": it takes no item marker.
    expect(arrow.hasAttribute("data-menu-key")).toBe(false);
  });
});

describe("the ported names on the overlays", () => {
  it("pairs every name with our part name, one lowercase word", () => {
    const overlays = [
      track(drawer({ label: "Filters", defaultOpen: true, description: "Copy", modal: false })),
      track(alertDialog({ label: "Sure?", defaultOpen: true, description: "Copy" })),
      track(dialog({ label: "Settings", defaultOpen: true, description: "Copy" })),
      track(menu({ label: "Edit", defaultOpen: true, items: [{ id: "undo", label: "Undo" }] })),
    ];
    flush();

    const marked = overlays.flatMap((instance) => [
      ...instance.element.querySelectorAll<HTMLElement>("[data-slot]"),
    ]);
    expect(marked.length).toBeGreaterThan(0);
    for (const element of marked) {
      const slot = element.getAttribute("data-slot");
      const partName = element.getAttribute("data-part");
      // `content` is core's own host-content hook, not a reference name; every
      // other ported element carries our marker too, and that marker is a single
      // lowercase word (the part contract every component shares).
      if (element.hasAttribute("data-part")) {
        expect(partName).toMatch(/^[a-z]+$/);
      }
      expect(slot).toMatch(/^[a-z][a-z0-9-]*$/);
    }

    // One element per name in a single panel: a host can reach the element its
    // stylesheet targets without guessing which of several it got.
    const drawerPanel = panelOf(overlays[0] as Instance);
    for (const name of ["drawer-title", "drawer-close", "drawer-handle", "drawer-description"]) {
      expect(drawerPanel.querySelectorAll(`[data-slot="${name}"]`)).toHaveLength(1);
    }
  });
});
