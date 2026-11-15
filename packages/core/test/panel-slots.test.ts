// The panel-slot contract: besides the content slot, an overlay whose panel body
// is a composition seam exposes one element for the host's own parts, inside the
// panel, and records it on `instance.slots.panel`.
//
// These tests pin the core half, the same way slots.test.ts pins the content
// slot: the slot exists, it is inside the panel (not the root), it is empty until
// a host fills it, the component keeps rendering what it renders itself when the
// slot is empty, and a host's node survives the panel closing and reopening. What
// a React adapter portals into the slot is that adapter's test's business.
//
// The components whose panel is generated from a prop and nothing else (select,
// combobox, listbox: items only) deliberately do NOT offer it - a slot with no
// place for host content is a trap.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { colorPicker } from "../src/components/color-picker";
import { command } from "../src/components/command";
import { combobox } from "../src/components/combobox";
import { datePicker } from "../src/components/date-picker";
import { dialog } from "../src/components/dialog";
import { listbox } from "../src/components/listbox";
import { menu } from "../src/components/menu";
import { popover } from "../src/components/popover";
import { select } from "../src/components/select";
import type { Slots } from "../src/component";
import { layerRoot, setInertOuter, setLayerRoot } from "../src/platform";
import { flush } from "../src/signal";

interface Instance {
  readonly element: HTMLElement;
  readonly slots: Slots | undefined;
  dispose(): void;
}

const instances: Instance[] = [];

/** Mounts, attaches the root when the component is not portalled, and tracks it. */
function mount<T extends Instance>(create: () => T, open = true): T {
  const instance = create();
  instances.push(instance);
  if (instance.element.parentElement === null) {
    document.body.append(instance.element);
  }
  flush();
  if (open) {
    (instance as unknown as { api?: { open?: () => void } }).api?.open?.();
    flush();
  }
  return instance;
}

/** Disposes the mounted instances and wipes both the body and the layer root. */
function resetWorld(): void {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  layerRoot().replaceChildren();
  setInertOuter(false);
  setLayerRoot(undefined);
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  document.body.style.paddingRight = "";
}

afterEach(resetWorld);

function slotOf(instance: { readonly slots: Slots | undefined }): HTMLElement {
  const slot = instance.slots?.panel;
  if (!(slot instanceof HTMLElement)) {
    throw new Error("the component did not expose a panel slot");
  }
  return slot;
}

/** The panel a slot sits in: every panel root is a dialog or a menu. */
function panelAround(slot: HTMLElement): HTMLElement {
  const panel = slot.closest<HTMLElement>('[role="dialog"], [role="menu"]');
  if (panel === null) {
    throw new Error("the panel slot is not inside a panel");
  }
  return panel;
}

/** A node the host owns; core must keep it where the host put it. */
function hostContent(text: string): HTMLElement {
  const node = document.createElement("div");
  node.setAttribute("data-host-part", "");
  node.textContent = text;
  return node;
}

function press(target: EventTarget): void {
  target.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
  );
}

const commandGroups = [
  { id: "file", label: "File", items: [{ id: "new", label: "New file" }] },
];

const menuItems = [
  { id: "copy", label: "Copy" },
  { id: "paste", label: "Paste" },
];

/** Every component that offers the slot, mounted open, with what it renders itself. */
const offering: readonly {
  readonly name: string;
  readonly mount: () => Instance;
  /** Marks the element the component renders itself, so the test can prove it stays. */
  readonly ownContent: string;
}[] = [
  {
    name: "dialog",
    mount: () =>
      mount(() =>
        dialog({
          defaultOpen: true,
          label: "Details",
          description: "Supporting text",
          children: [{ tag: "p", attrs: { "data-part": "body" }, children: ["Body"] }],
        }),
      ),
    ownContent: "[data-part=body]",
  },
  {
    name: "popover",
    mount: () =>
      mount(() =>
        popover({
          defaultOpen: true,
          label: "Filters",
          children: [{ tag: "p", attrs: { "data-part": "body" }, children: ["Body"] }],
        }),
      ),
    ownContent: "[data-part=body]",
  },
  {
    name: "color-picker",
    mount: () => mount(() => colorPicker({ label: "Accent", presets: ["#ff0000"] })),
    ownContent: "[data-square]",
  },
  {
    name: "command",
    mount: () => mount(() => command({ defaultOpen: true, label: "Search", groups: commandGroups })),
    ownContent: "[role=listbox]",
  },
  {
    name: "menu",
    mount: () => mount(() => menu({ defaultOpen: true, label: "Edit", items: menuItems })),
    ownContent: "[role=menuitem]",
  },
  {
    name: "date-picker",
    mount: () => mount(() => datePicker({ defaultOpen: true, label: "Due date" })),
    ownContent: "[role=grid]",
  },
];

describe("panel slots: the contract", () => {
  it("renders [data-slot=panel-content] in the panel body and exposes it on instance.slots", () => {
    for (const { name, mount: create } of offering) {
      const instance = create();
      const slot = slotOf(instance);
      const panel = panelAround(slot);

      expect(slot.getAttribute("data-slot"), name).toBe("panel-content");
      expect(slot.isConnected, name).toBe(true);
      expect(panel.hasAttribute("hidden"), name).toBe(false);
      // The slot is the panel's child, not the root: filling it cannot move the
      // panel or change its role.
      expect(slot, name).not.toBe(panel);
      expect(slot.parentElement, name).toBe(panel);
      expect(instance.slots?.panel, name).toBe(slot);

      // Empty by default: the component renders nothing of its own inside it.
      expect(slot.childNodes.length, name).toBe(0);

      resetWorld();
    }
  });

  it("owns no box, so an empty slot cannot shift the panel's layout", () => {
    for (const { name, mount: create } of offering) {
      const instance = create();
      const slot = slotOf(instance);
      expect(slot.style.display, name).toBe("contents");
      expect(slot.getAttribute("role"), name).toBeNull();
      expect(slot.hasAttribute("aria-hidden"), name).toBe(false);

      resetWorld();
    }
  });

  it("keeps the content slot and the panel slot distinct on an overlay with both", () => {
    const instance = mount(() => dialog({ defaultOpen: true }));
    flush();
    expect(instance.slots?.content).toBeInstanceOf(HTMLElement);
    expect(instance.slots?.panel).toBeInstanceOf(HTMLElement);
    expect(instance.slots?.content).not.toBe(instance.slots?.panel);
  });

  it("keeps the component's own panel content when the slot is empty and when it is filled", () => {
    for (const { name, mount: create, ownContent } of offering) {
      const instance = create();
      const slot = slotOf(instance);
      expect(panelAround(slot).querySelector(ownContent), name).not.toBeNull();

      slot.append(hostContent("host"));
      flush();
      // The component re-rendered; neither the host's node nor its own content
      // went anywhere.
      expect(slotOf(instance).querySelector("[data-host-part]"), name).not.toBeNull();
      expect(panelAround(slotOf(instance)).querySelector(ownContent), name).not.toBeNull();

      resetWorld();
    }
  });
});

describe("panel slots: host content survives the panel", () => {
  it("keeps a dialog's host part across a close/open cycle and leaves its role and name alone", () => {
    const instance = mount(() => dialog({ defaultOpen: true, label: "Details", modal: true }));
    const slot = slotOf(instance);
    const panel = panelAround(slot);
    const node = hostContent("custom");
    slot.append(node);

    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-label")).toBe("Details");
    expect(panel.getAttribute("aria-modal")).toBe("true");

    instance.api.close();
    flush();
    instance.api.open();
    flush();

    const reopened = slotOf(instance);
    expect(reopened).toBe(slot);
    expect(panelAround(reopened)).toBe(panel);
    expect(reopened.firstChild).toBe(node);
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-label")).toBe("Details");
    expect(panel.getAttribute("aria-modal")).toBe("true");
  });

  it("keeps a popover's host part across a close/open cycle, and still dismisses outside", () => {
    const instance = mount(() => popover({ defaultOpen: true, label: "Filters" }));
    const slot = slotOf(instance);
    const node = hostContent("custom");
    slot.append(node);

    instance.api.close();
    flush();
    expect(slotOf(instance)).toBe(slot);
    expect(instance.api.isOpen()).toBe(false);

    instance.api.open();
    flush();
    expect(slotOf(instance)).toBe(slot);
    expect(slotOf(instance).firstChild).toBe(node);
    expect(panelAround(slotOf(instance)).getAttribute("role")).toBe("dialog");

    // A host part is not a dismissal surface of its own: an outside press still
    // closes the panel while one is in the slot.
    press(document.body);
    flush();
    expect(instance.api.isOpen()).toBe(false);
    expect(slotOf(instance).firstChild).toBe(node);
  });

  it("keeps a color-picker's host part across a close/open cycle", () => {
    const instance = mount(() => colorPicker({ label: "Accent" }));
    const slot = slotOf(instance);
    const node = hostContent("custom");
    slot.append(node);
    const panel = panelAround(slot);
    const role = panel.getAttribute("role");
    const name = panel.getAttribute("aria-label");

    instance.api.close();
    flush();
    instance.api.open();
    flush();

    expect(slotOf(instance)).toBe(slot);
    expect(slotOf(instance).firstChild).toBe(node);
    expect(panelAround(slotOf(instance))).toBe(panel);
    expect(panel.getAttribute("role")).toBe(role);
    expect(panel.getAttribute("aria-label")).toBe(name);
  });

  it("keeps a menu's host part across a close/open cycle", () => {
    const instance = mount(() => menu({ defaultOpen: true, label: "Edit", items: menuItems }));
    const slot = slotOf(instance);
    const node = hostContent("custom");
    slot.append(node);

    instance.api.close();
    flush();
    instance.api.open();
    flush();

    expect(slotOf(instance)).toBe(slot);
    expect(slotOf(instance).firstChild).toBe(node);
    expect(panelAround(slotOf(instance)).getAttribute("role")).toBe("menu");
  });

  it("keeps a command's host part across a close/open cycle and its field wiring", () => {
    const instance = mount(() => command({ defaultOpen: true, label: "Search", groups: commandGroups }));
    const slot = slotOf(instance);
    const node = hostContent("custom");
    slot.append(node);
    const input = document.querySelector<HTMLInputElement>("input[role=combobox]");
    const controls = input?.getAttribute("aria-controls");

    instance.api.close();
    flush();
    instance.api.open();
    flush();

    const field = document.querySelector<HTMLInputElement>("input[role=combobox]");
    expect(slotOf(instance).firstChild).toBe(node);
    expect(field).toBe(input);
    expect(field?.getAttribute("aria-controls")).toBe(controls);
    expect(document.getElementById(controls ?? "")?.getAttribute("role")).toBe("listbox");
  });
});

describe("panel slots: panels that take no host content", () => {
  it("offers no panel slot from select", () => {
    const instance = mount(() => select({ options: [{ value: "a", label: "A" }] }), false);
    instance.api.open();
    flush();
    expect(instance.slots?.panel).toBeUndefined();
    expect(document.querySelector("[data-slot=panel-content]")).toBeNull();
  });

  it("offers no panel slot from combobox", () => {
    const instance = mount(() => combobox({ options: [{ value: "a", label: "A" }] }), false);
    instance.api.open();
    flush();
    expect(instance.slots?.panel).toBeUndefined();
    expect(document.querySelector("[data-slot=panel-content]")).toBeNull();
  });

  it("offers no panel slot from listbox, which has no panel", () => {
    const instance = mount(() => listbox({ options: [{ value: "a", label: "A" }] }), false);
    flush();
    expect(instance.slots?.panel).toBeUndefined();
    expect(document.querySelector("[data-slot=panel-content]")).toBeNull();
  });
});
