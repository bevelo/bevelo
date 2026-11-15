import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { menu } from "../src/components/menu";
import type { MenuItem } from "../src/components/menu";
import { flush } from "../src/signal";

type Options = Parameters<typeof menu>[0];
type Instance = ReturnType<typeof menu>;

const settle = (): void => flush();

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = menu(options);
  instances.push(instance);
  return instance;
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

function trigger(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "Open";
  document.body.append(button);
  return button;
}

function key(target: EventTarget, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function press(target: EventTarget): PointerEvent {
  const event = new PointerEvent("pointerdown", {
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function hover(target: Element): void {
  target.dispatchEvent(new PointerEvent("pointerenter", { bubbles: false }));
}

function leave(target: Element): void {
  target.dispatchEvent(new PointerEvent("pointerleave", { bubbles: false }));
}

/** A clock a test advances by hand, so hover intent needs no waiting. */
function clock(): {
  schedule: (run: () => void, delayMs: number) => { cancel(): void };
  run(): void;
  delay(): number | undefined;
} {
  let pending: { run: () => void; delayMs: number } | undefined;
  return {
    schedule(run, delayMs) {
      pending = { run, delayMs };
      return {
        cancel() {
          if (pending && pending.run === run) {
            pending = undefined;
          }
        },
      };
    },
    run() {
      const next = pending;
      pending = undefined;
      next?.run();
    },
    delay() {
      return pending?.delayMs;
    },
  };
}

const items: MenuItem[] = [
  { id: "undo", label: "Undo", shortcut: "Ctrl+Z" },
  { id: "redo", label: "Redo", disabled: true },
  { id: "divider", label: "", kind: "separator" },
  {
    id: "view",
    label: "View",
    kind: "submenu",
    children: [
      { id: "zoom-in", label: "Zoom in" },
      { id: "zoom-out", label: "Zoom out" },
    ],
  },
  {
    id: "format",
    label: "Format",
    kind: "group",
    children: [
      { id: "bold", label: "Bold", kind: "checkbox", checked: true },
      { id: "italic", label: "Italic", kind: "checkbox" },
      { id: "size-small", label: "Small", kind: "radio", checked: true },
      { id: "size-large", label: "Large", kind: "radio" },
    ],
  },
];

/** The same commands without a `checked` prop: an item without one keeps its
 * own state, which is what the toggle tests pin. */
const toggleItems: MenuItem[] = [
  { id: "bold", label: "Bold", kind: "checkbox" },
  { id: "italic", label: "Italic", kind: "checkbox" },
  { id: "size-small", label: "Small", kind: "radio" },
  { id: "size-large", label: "Large", kind: "radio" },
];

function menuitemsOf(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
}

function submenuPanel(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-menu-panel="' + id + '"]');
}

function itemByValue(root: Element, id: string): HTMLElement {
  const element = root.querySelector<HTMLElement>('[data-value="' + id + '"]');
  if (!element) {
    throw new Error("missing item " + id);
  }
  return element;
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
});

describe("menu rendering", () => {
  it("renders a closed, hidden menu panel under the layer root", () => {
    const instance = mount({ label: "Edit" });
    const panel = instance.element;
    expect(panel.tagName).toBe("DIV");
    expect(panel.getAttribute("role")).toBe("menu");
    expect(panel.getAttribute("aria-label")).toBe("Edit");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    // The panel slot is the only child while closed; the items appear on open.
    expect(panel.children).toHaveLength(1);
    expect(panel.firstElementChild?.getAttribute("data-slot")).toBe("panel-content");
    expect(panel.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
    expect(panel.style.position).toBe("fixed");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("renders command items, a separator and a labelled group when open", () => {
    const instance = mount({ defaultOpen: true, items });
    const panel = instance.element;
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);

    expect(panel.querySelector('[role="separator"]')).not.toBeNull();
    const group = panel.querySelector('[role="group"]');
    expect(group?.getAttribute("aria-label")).toBe("Format");

    const undo = itemByValue(panel, "undo");
    expect(undo.getAttribute("role")).toBe("menuitem");
    expect(undo.textContent).toContain("Undo");
    expect(undo.textContent).toContain("Ctrl+Z");
    expect(menuitemsOf(panel)).toHaveLength(7);
  });

  it("renders checkbox and radio items with aria-checked from the item", () => {
    const instance = mount({ defaultOpen: true, items });
    const panel = instance.element;
    expect(itemByValue(panel, "bold").getAttribute("role")).toBe("menuitemcheckbox");
    expect(itemByValue(panel, "bold").getAttribute("aria-checked")).toBe("true");
    expect(itemByValue(panel, "italic").getAttribute("aria-checked")).toBe("false");
    expect(itemByValue(panel, "size-small").getAttribute("role")).toBe("menuitemradio");
    expect(itemByValue(panel, "size-small").getAttribute("aria-checked")).toBe("true");
    expect(itemByValue(panel, "size-large").getAttribute("aria-checked")).toBe("false");
  });

  it("renders submenu triggers with aria-haspopup and aria-expanded", () => {
    const instance = mount({ defaultOpen: true, items });
    const view = itemByValue(instance.element, "view");
    expect(view.getAttribute("aria-haspopup")).toBe("menu");
    expect(view.getAttribute("aria-expanded")).toBe("false");
    expect(view.getAttribute("data-state")).toBe("closed");
    expect(submenuPanel("view")).toBeNull();
  });

  it("keeps a disabled item visible and announces it as disabled", () => {
    const instance = mount({ defaultOpen: true, items });
    const redo = itemByValue(instance.element, "redo");
    expect(redo.getAttribute("aria-disabled")).toBe("true");
    expect(redo.getAttribute("data-disabled")).toBe("");
    expect(redo.getAttribute("data-state")).toBe("disabled");
  });

  it("establishes exactly one roving tab stop on the first enabled item", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    const stops = menuitemsOf(instance.element).filter(
      (item) => item.getAttribute("tabindex") === "0",
    );
    expect(stops).toHaveLength(1);
    expect(stops[0]?.getAttribute("data-value")).toBe("undo");
    expect(itemByValue(instance.element, "redo").getAttribute("tabindex")).not.toBe("0");
  });
});

/** The smallest list whose first row is stable across renders. */
function aboutItemsForFocus(): MenuItem[] {
  return [
    { id: "copy", label: "Copy" },
    { id: "paste", label: "Paste" },
  ];
}

describe("menu keyboard", () => {
  it("moves focus with the arrow keys and skips disabled items", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("undo");

    key(document.activeElement as Element, "ArrowDown");
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("view");

    key(document.activeElement as Element, "ArrowUp");
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("undo");
  });

  it("jumps to the ends with Home and End", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    key(document.activeElement as Element, "End");
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("size-large");
    key(document.activeElement as Element, "Home");
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("undo");
  });

  it("moves focus to the next item whose label starts with the typed letter", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    const event = key(document.activeElement as Element, "v");
    settle();
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.getAttribute("data-value")).toBe("view");
  });

  it("opens a submenu from the keyboard and focuses its first item", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    key(itemByValue(instance.element, "view"), "ArrowRight");
    settle();

    const panel = submenuPanel("view");
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute("role")).toBe("menu");
    expect(panel?.getAttribute("aria-label")).toBe("View");
    expect(panel?.getAttribute("data-placement")).toBe("right-start");
    expect(panel?.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
    expect(itemByValue(instance.element, "view").getAttribute("aria-expanded")).toBe("true");
    expect(instance.api.openPath()).toEqual(["view"]);

    const subItems = menuitemsOf(panel as HTMLElement);
    expect(subItems).toHaveLength(2);
    expect(subItems.filter((item) => item.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(document.activeElement?.getAttribute("data-value")).toBe("zoom-in");
  });

  it("closes the submenu with Left and returns focus to its trigger", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    key(itemByValue(instance.element, "view"), "ArrowRight");
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("zoom-in");

    key(document.activeElement as Element, "ArrowLeft");
    settle();
    expect(submenuPanel("view")).toBeNull();
    expect(itemByValue(instance.element, "view").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement?.getAttribute("data-value")).toBe("view");
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });

  it("activates the focused item with Enter and closes the menu", () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const instance = mount({ defaultOpen: true, items, onSelect, onOpenChange });
    settle();
    key(document.activeElement as Element, "Enter");
    settle();
    expect(onSelect).toHaveBeenCalledWith("undo");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("activates the focused item with Space", () => {
    const onSelect = vi.fn();
    mount({ defaultOpen: true, items, onSelect });
    settle();
    key(document.activeElement as Element, " ");
    settle();
    expect(onSelect).toHaveBeenCalledWith("undo");
  });

  it("closes the panel on Tab without claiming the key", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ defaultOpen: true, items, onOpenChange });
    settle();
    const event = key(document.activeElement as Element, "Tab");
    settle();
    // Focus has to be free to leave the overlay, so the key is not prevented.
    expect(event.defaultPrevented).toBe(false);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("closes on Shift+Tab too", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    const event = key(document.activeElement as Element, "Tab", { shiftKey: true });
    settle();
    expect(event.defaultPrevented).toBe(false);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("closes the whole menu from a submenu item's Tab", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    key(itemByValue(instance.element, "view"), "ArrowRight");
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("zoom-in");
    const event = key(document.activeElement as Element, "Tab");
    settle();
    expect(event.defaultPrevented).toBe(false);
    expect(submenuPanel("view")).toBeNull();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("focuses the first item again after a close and reopen", () => {
    const instance = mount({ defaultOpen: true, items: aboutItemsForFocus() });
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("copy");

    key(document.activeElement as Element, "Escape");
    settle();
    instance.api.open();
    settle();
    // The panel's items are re-created on open; the focus pass has to run after
    // this flush's patch, not before it.
    expect(document.activeElement?.getAttribute("data-value")).toBe("copy");
  });

  it("leaves a disabled item unactivatable from the keyboard", () => {
    const onSelect = vi.fn();
    const instance = mount({ defaultOpen: true, items, onSelect });
    settle();
    key(itemByValue(instance.element, "redo"), "Enter");
    settle();
    expect(onSelect).not.toHaveBeenCalled();
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });
});

describe("menu selection", () => {
  it("reports the item id and keeps the panel open when closeOnSelect is false", () => {
    const onSelect = vi.fn();
    const instance = mount({ defaultOpen: true, items, onSelect, closeOnSelect: false });
    click(itemByValue(instance.element, "undo"));
    settle();
    expect(onSelect).toHaveBeenCalledWith("undo");
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });

  it("toggles an uncontrolled checkbox item and reports aria-checked", () => {
    const onSelect = vi.fn();
    const instance = mount({ defaultOpen: true, items: toggleItems, onSelect, closeOnSelect: false });
    expect(itemByValue(instance.element, "bold").getAttribute("aria-checked")).toBe("false");
    click(itemByValue(instance.element, "bold"));
    settle();
    expect(itemByValue(instance.element, "bold").getAttribute("aria-checked")).toBe("true");
    expect(onSelect).toHaveBeenCalledWith("bold");

    click(itemByValue(instance.element, "bold"));
    settle();
    expect(itemByValue(instance.element, "bold").getAttribute("aria-checked")).toBe("false");
    expect(instance.api.isChecked("bold")).toBe(false);
  });

  it("checks one uncontrolled radio item and unchecks its siblings", () => {
    const instance = mount({ defaultOpen: true, items: toggleItems, closeOnSelect: false });
    click(itemByValue(instance.element, "size-large"));
    settle();
    expect(itemByValue(instance.element, "size-large").getAttribute("aria-checked")).toBe("true");
    expect(itemByValue(instance.element, "size-small").getAttribute("aria-checked")).toBe("false");
    expect(instance.api.isChecked("size-large")).toBe(true);
    expect(instance.api.isChecked("size-small")).toBe(false);
  });

  it("keeps the checked state across a close and reopen", () => {
    const instance = mount({ defaultOpen: true, items, closeOnSelect: false });
    click(itemByValue(instance.element, "italic"));
    settle();
    instance.api.close();
    settle();
    instance.api.open();
    settle();
    expect(itemByValue(instance.element, "italic").getAttribute("aria-checked")).toBe("true");
  });

  it("does nothing when a disabled item is clicked", () => {
    const onSelect = vi.fn();
    const instance = mount({ defaultOpen: true, items, onSelect });
    click(itemByValue(instance.element, "redo"));
    settle();
    expect(onSelect).not.toHaveBeenCalled();
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });
});

describe("menu checked state is controlled when the host supplies it", () => {
  it("keeps a controlled checkbox unchecked when the host does not update it", () => {
    const onSelect = vi.fn();
    const instance = mount({
      defaultOpen: true,
      items: [{ id: "bold", label: "Bold", kind: "checkbox", checked: false }],
      onSelect,
      closeOnSelect: false,
    });
    settle();
    click(itemByValue(instance.element, "bold"));
    settle();
    expect(onSelect).toHaveBeenCalledWith("bold");
    // The host said unchecked and did not write a new value: the internal copy
    // must not win over it.
    expect(itemByValue(instance.element, "bold").getAttribute("aria-checked")).toBe("false");
    expect(instance.api.isChecked("bold")).toBe(false);
  });

  it("renders the host's checked value when it writes one back", () => {
    const instance = mount({
      defaultOpen: true,
      items: [{ id: "bold", label: "Bold", kind: "checkbox", checked: false }],
      closeOnSelect: false,
    });
    settle();
    instance.update({
      defaultOpen: true,
      closeOnSelect: false,
      items: [{ id: "bold", label: "Bold", kind: "checkbox", checked: true }],
    });
    settle();
    expect(itemByValue(instance.element, "bold").getAttribute("aria-checked")).toBe("true");
    expect(instance.api.isChecked("bold")).toBe(true);
  });

  it("leaves controlled radio siblings alone when one is activated", () => {
    const instance = mount({
      defaultOpen: true,
      closeOnSelect: false,
      items: [
        { id: "size-small", label: "Small", kind: "radio", checked: true },
        { id: "size-large", label: "Large", kind: "radio", checked: false },
      ],
    });
    settle();
    click(itemByValue(instance.element, "size-large"));
    settle();
    // Only the host may move a controlled radio group.
    expect(itemByValue(instance.element, "size-small").getAttribute("aria-checked")).toBe("true");
    expect(itemByValue(instance.element, "size-large").getAttribute("aria-checked")).toBe("false");
    expect(instance.api.isChecked("size-small")).toBe(true);
  });
});

describe("menu dismissal", () => {
  it("closes on Escape and claims the key", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ defaultOpen: true, items, onOpenChange });
    settle();
    const event = key(document.body, "Escape");
    settle();
    expect(event.defaultPrevented).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("closes one level per Escape press", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    key(itemByValue(instance.element, "view"), "ArrowRight");
    settle();
    expect(submenuPanel("view")).not.toBeNull();

    key(document.body, "Escape");
    settle();
    expect(submenuPanel("view")).toBeNull();
    expect(instance.element.getAttribute("data-state")).toBe("open");

    key(document.body, "Escape");
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("closes the whole menu when a press lands outside every panel", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    key(itemByValue(instance.element, "view"), "ArrowRight");
    settle();
    expect(submenuPanel("view")).not.toBeNull();

    press(document.body);
    settle();
    expect(submenuPanel("view")).toBeNull();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("closes only the submenu when a press lands on another command", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    key(itemByValue(instance.element, "view"), "ArrowRight");
    settle();

    const event = press(itemByValue(instance.element, "undo"));
    settle();
    // Declined, so the press still reaches the command under the pointer.
    expect(event.defaultPrevented).toBe(false);
    expect(submenuPanel("view")).toBeNull();
    expect(instance.element.getAttribute("data-state")).toBe("open");
  });

  it("closes on a press outside the panel", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    press(document.body);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("leaves a press on the anchor to the host", () => {
    const anchor = trigger();
    const instance = mount({ defaultOpen: true, items, anchor: () => anchor });
    settle();
    press(anchor);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");

    const outside = document.createElement("div");
    document.body.append(outside);
    press(outside);
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("stops responding to dismissal after dispose", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    const panel = instance.element;
    instance.dispose();
    press(document.body);
    key(document.body, "Escape");
    settle();
    expect(panel.getAttribute("data-state")).toBe("open");
  });
});

describe("menu typeahead", () => {
  /** Labels chosen so a prefix and its last letter point at different rows. */
  const aboutItems: MenuItem[] = [
    { id: "copy", label: "Copy" },
    { id: "about", label: "About" },
    { id: "bold", label: "Bold" },
  ];

  function pressed(): string | undefined {
    return document.activeElement?.getAttribute("data-value") ?? undefined;
  }

  it("accumulates a prefix instead of restarting at every letter", () => {
    mount({ defaultOpen: true, items: aboutItems });
    settle();
    expect(pressed()).toBe("copy");

    key(document.activeElement as Element, "a");
    settle();
    expect(pressed()).toBe("about");

    key(document.activeElement as Element, "b");
    settle();
    // "ab" is still About; a single-letter search would have jumped to Bold.
    expect(pressed()).toBe("about");
  });

  it("restarts from the last character when the extension matches nothing", () => {
    mount({ defaultOpen: true, items: aboutItems });
    settle();

    key(document.activeElement as Element, "a");
    settle();
    expect(pressed()).toBe("about");

    key(document.activeElement as Element, "c");
    settle();
    // "ac" matches nothing, so this is a fresh search for "c" and lands on Copy.
    expect(pressed()).toBe("copy");
  });

  it("expires the prefix through the injected scheduler", () => {
    const fake = clock();
    mount({ defaultOpen: true, items: aboutItems, schedule: fake.schedule });
    settle();

    key(document.activeElement as Element, "a");
    settle();
    expect(pressed()).toBe("about");
    expect(fake.delay()).toBe(500);

    fake.run();
    key(document.activeElement as Element, "b");
    settle();
    // The buffer expired, so "b" is a fresh search for Bold, not "ab" for About.
    expect(pressed()).toBe("bold");
  });

  it("clears the prefix when an arrow moves the highlight", () => {
    mount({ defaultOpen: true, items: aboutItems });
    settle();

    key(document.activeElement as Element, "a");
    settle();
    expect(pressed()).toBe("about");

    key(document.activeElement as Element, "ArrowDown");
    settle();
    expect(pressed()).toBe("bold");

    key(document.activeElement as Element, "b");
    settle();
    // A fresh "b" search keeps Bold; a stale "ab" would have gone back to About.
    expect(pressed()).toBe("bold");
  });

  it("drops the prefix when the menu closes and reopens", () => {
    const instance = mount({ defaultOpen: true, items: aboutItems });
    settle();

    key(document.activeElement as Element, "a");
    settle();
    expect(pressed()).toBe("about");

    key(document.activeElement as Element, "Escape");
    settle();
    instance.api.open();
    settle();
    expect(pressed()).toBe("copy");

    key(document.activeElement as Element, "b");
    settle();
    // A fresh "b" search lands on Bold; a surviving "ab" would land on About.
    expect(pressed()).toBe("bold");
  });
});

describe("menu hover intent", () => {
  it("opens a submenu after the injected delay, not before", () => {
    const fake = clock();
    const instance = mount({
      defaultOpen: true,
      items,
      schedule: fake.schedule,
      hoverDelay: 150,
    });
    settle();
    hover(itemByValue(instance.element, "view"));
    settle();
    expect(submenuPanel("view")).toBeNull();
    expect(fake.delay()).toBe(150);

    fake.run();
    settle();
    const panel = submenuPanel("view");
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute("data-placement")).toBe("right-start");
    expect(itemByValue(instance.element, "view").getAttribute("aria-expanded")).toBe("true");
  });

  it("cancels a pending submenu open when the pointer leaves first", () => {
    const fake = clock();
    const instance = mount({ defaultOpen: true, items, schedule: fake.schedule });
    settle();
    const view = itemByValue(instance.element, "view");
    hover(view);
    leave(view);
    fake.run();
    settle();
    expect(submenuPanel("view")).toBeNull();
  });

  it("closes an open submenu when another command is hovered", () => {
    const fake = clock();
    const instance = mount({ defaultOpen: true, items, schedule: fake.schedule });
    settle();
    hover(itemByValue(instance.element, "view"));
    fake.run();
    settle();
    expect(submenuPanel("view")).not.toBeNull();

    hover(itemByValue(instance.element, "undo"));
    settle();
    expect(submenuPanel("view")).toBeNull();
  });
});

describe("menu controlled value and api", () => {
  it("reports opens without applying them when the host controls the value", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ open: false, items, onOpenChange });
    instance.api.open();
    settle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("follows the host value through update", () => {
    const instance = mount({ open: false, items });
    instance.update({ open: true, items });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("open");
    instance.update({ open: false, items });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("opens, closes and toggles through the api", () => {
    const instance = mount({ items });
    expect(instance.api.isOpen()).toBe(false);
    instance.api.open();
    settle();
    expect(instance.api.isOpen()).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("open");
    instance.api.toggle();
    settle();
    expect(instance.api.isOpen()).toBe(false);
    instance.api.close();
    settle();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("positions the panel against the anchor and follows a placement change", () => {
    const anchor = trigger();
    anchor.getBoundingClientRect = () => rect(100, 100, 80, 20);
    const instance = mount({ anchor: () => anchor, items });
    instance.element.getBoundingClientRect = () => rect(0, 0, 120, 40);
    instance.api.open();
    settle();
    expect(instance.element.getAttribute("data-placement")).toBe("bottom-start");
    expect(instance.element.style.transform).toBe("translate(100px, 128px)");

    instance.update({ anchor: () => anchor, items, placement: "top-start" });
    settle();
    expect(instance.element.getAttribute("data-placement")).toBe("top-start");
    expect(instance.element.style.transform).toBe("translate(100px, 52px)");
  });

  it("clears the placement when the anchor disappears", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    expect(instance.element.hasAttribute("data-placement")).toBe(false);
    expect(instance.element.style.transform).toBe("");
  });

  it("updates the rendered items when the list changes", () => {
    const instance = mount({ defaultOpen: true, items });
    settle();
    instance.update({ defaultOpen: true, items: [{ id: "paste", label: "Paste" }] });
    settle();
    expect(menuitemsOf(instance.element)).toHaveLength(1);
    expect(itemByValue(instance.element, "paste").textContent).toContain("Paste");
    expect(instance.element.querySelector('[role="group"]')).toBeNull();
  });
});