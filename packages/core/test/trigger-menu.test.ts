import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { triggerMenu } from "../src/components/trigger-menu";
import type { MenuItem } from "../src/components/menu";
import { flush } from "../src/signal";
import { PRESENCE_TIMEOUT } from "../src/platform";

type Options = Parameters<typeof triggerMenu>[0];
type Instance = ReturnType<typeof triggerMenu>;

const settle = (): void => flush();

/** Waits for the hosted menu's deferred removal: the panel stays in the
 * document while its exit runs, and jsdom's fallback for "when is it done" is
 * the documented timer. */
async function settleExit(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PRESENCE_TIMEOUT + 20));
  flush();
}

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = triggerMenu(options);
  instances.push(instance);
  document.body.append(instance.element);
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

const items: MenuItem[] = [
  { id: "copy", label: "Copy", shortcut: "Ctrl+C" },
  { id: "paste", label: "Paste", shortcut: "Ctrl+V" },
  { id: "archived", label: "Archived", disabled: true },
];

function buttonOf(instance: Instance): HTMLButtonElement {
  const button = instance.element.querySelector("button");
  if (!button) {
    throw new Error("missing trigger button");
  }
  return button;
}

function panelOf(instance: Instance): HTMLElement | null {
  return instance.element.querySelector<HTMLElement>('[role="menu"]');
}

function itemByValue(root: Element, id: string): HTMLElement {
  const element = root.querySelector<HTMLElement>('[data-value="' + id + '"]');
  if (!element) {
    throw new Error("missing item " + id);
  }
  return element;
}

function key(target: EventTarget, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function hover(target: Element): void {
  target.dispatchEvent(new PointerEvent("pointerenter", { bubbles: false }));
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

/** A submenu gives the forwarded hoverDelay something to schedule. */
const submenuItems: MenuItem[] = [
  { id: "copy", label: "Copy" },
  {
    id: "more",
    label: "More",
    kind: "submenu",
    children: [
      { id: "one", label: "One" },
      { id: "two", label: "Two" },
    ],
  },
];

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
});

describe("trigger-menu rendering", () => {
  it("renders a closed trigger button and a hidden menu", () => {
    const instance = mount({ triggerLabel: "Actions", items });
    const button = buttonOf(instance);
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toBe("Actions");
    // The generated id follows the kit's one format (see core/src/id.ts).
    expect(button.id).toMatch(/^ui-kit-trigger-menu-\d+$/);

    const panel = panelOf(instance);
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute("aria-label")).toBe("Actions");
    expect(panel?.getAttribute("data-state")).toBe("closed");
    expect(panel?.hasAttribute("hidden")).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("renders the menu open when defaultOpen is set", () => {
    const instance = mount({ triggerLabel: "Actions", items, defaultOpen: true, label: "Edit" });
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("open");
    const panel = panelOf(instance) as HTMLElement;
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.getAttribute("aria-label")).toBe("Edit");
    expect(panel.querySelectorAll('[role^="menuitem"]')).toHaveLength(3);
  });

  it("focuses the first command when mounted with defaultOpen", async () => {
    const instance = mount({ triggerLabel: "Actions", items, defaultOpen: true });
    settle();
    // The panel is moved into the wrapper after it applies its focus, and the
    // wrapper is only in the document once the host appends it; the component
    // re-asserts focus on the next microtask, before the frame paints.
    await Promise.resolve();
    expect(document.activeElement?.getAttribute("data-value")).toBe("copy");
    expect(instance.api.isOpen()).toBe(true);
  });

  it("keeps focus where the host put it when the panel starts closed", async () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    anchor.focus();
    const instance = mount({ triggerLabel: "Actions", items });
    settle();
    await Promise.resolve();
    expect(instance.api.isOpen()).toBe(false);
    expect(document.activeElement).toBe(anchor);
  });

  it("hosts the menu inside the wrapper's host div", () => {
    const instance = mount({ triggerLabel: "Actions", items });
    const host = instance.element.querySelector("[data-menu-host]");
    expect(host?.contains(panelOf(instance))).toBe(true);
  });
});

describe("trigger-menu toggling", () => {
  it("opens on click and reports the change", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ triggerLabel: "Actions", items, onOpenChange });
    click(buttonOf(instance));
    settle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("true");
    expect(panelOf(instance)?.getAttribute("data-state")).toBe("open");
    expect(instance.api.isOpen()).toBe(true);
  });

  it("closes on a second click", async () => {
    const onOpenChange = vi.fn();
    const instance = mount({ triggerLabel: "Actions", items, onOpenChange });
    click(buttonOf(instance));
    settle();
    click(buttonOf(instance));
    settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(instance)?.hasAttribute("data-ending-style")).toBe(true);
    await settleExit();
    expect(panelOf(instance)?.hasAttribute("hidden")).toBe(true);
  });

  it("opens with Enter and Space", () => {
    const instance = mount({ triggerLabel: "Actions", items });
    const enter = key(buttonOf(instance), "Enter");
    settle();
    expect(enter.defaultPrevented).toBe(true);
    expect(instance.api.isOpen()).toBe(true);

    key(buttonOf(instance), "Enter");
    settle();
    expect(instance.api.isOpen()).toBe(false);

    const space = key(buttonOf(instance), " ");
    settle();
    expect(space.defaultPrevented).toBe(true);
    expect(instance.api.isOpen()).toBe(true);
  });

  it("opens, closes and toggles through the api", () => {
    const instance = mount({ triggerLabel: "Actions", items });
    instance.api.open();
    settle();
    expect(instance.api.isOpen()).toBe(true);
    instance.api.close();
    settle();
    expect(instance.api.isOpen()).toBe(false);
    instance.api.toggle();
    settle();
    expect(instance.api.isOpen()).toBe(true);
  });
});

describe("trigger-menu dismissal", () => {
  it("closes on Escape and returns focus to the trigger", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ triggerLabel: "Actions", items, onOpenChange });
    click(buttonOf(instance));
    settle();
    const focused = document.activeElement as Element;
    expect(focused.getAttribute("data-value")).toBe("copy");

    const event = key(focused, "Escape");
    settle();
    expect(event.defaultPrevented).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(buttonOf(instance));
  });

  it("closes on a press outside the wrapper", () => {
    const instance = mount({ triggerLabel: "Actions", items, defaultOpen: true });
    settle();
    const outside = document.createElement("div");
    document.body.append(outside);
    outside.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
    );
    settle();
    expect(instance.api.isOpen()).toBe(false);
  });
});

describe("trigger-menu selection", () => {
  it("reports the selected id, closes and returns focus to the trigger", () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const instance = mount({ triggerLabel: "Actions", items, onSelect, onOpenChange });
    click(buttonOf(instance));
    settle();
    click(itemByValue(instance.element, "copy"));
    settle();
    expect(onSelect).toHaveBeenCalledWith("copy");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(instance.api.isOpen()).toBe(false);
    expect(document.activeElement).toBe(buttonOf(instance));
  });

  it("does not report a disabled item", () => {
    const onSelect = vi.fn();
    const instance = mount({ triggerLabel: "Actions", items, onSelect, defaultOpen: true });
    settle();
    click(itemByValue(instance.element, "archived"));
    settle();
    expect(onSelect).not.toHaveBeenCalled();
    expect(instance.api.isOpen()).toBe(true);
  });

  it("keeps the panel anchored to the trigger", () => {
    const instance = mount({ triggerLabel: "Actions", items });
    const button = buttonOf(instance);
    button.getBoundingClientRect = () => rect(100, 50, 80, 24);
    const panel = panelOf(instance) as HTMLElement;
    panel.getBoundingClientRect = () => rect(0, 0, 120, 60);
    click(button);
    settle();
    expect(panel.getAttribute("data-placement")).toBe("bottom-start");
    expect(panel.style.transform).toBe("translate(100px, 82px)");
  });
});

describe("trigger-menu forwarded props", () => {
  it("keeps the panel open after a choice when closeOnSelect is false", () => {
    const onSelect = vi.fn();
    const instance = mount({
      triggerLabel: "Actions",
      items,
      onSelect,
      closeOnSelect: false,
    });
    click(buttonOf(instance));
    settle();
    click(itemByValue(instance.element, "copy"));
    settle();
    expect(onSelect).toHaveBeenCalledWith("copy");
    expect(instance.api.isOpen()).toBe(true);
    expect(panelOf(instance)?.getAttribute("data-state")).toBe("open");
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("true");
  });

  it("does not open from a disabled trigger and announces aria-disabled", () => {
    const instance = mount({ triggerLabel: "Actions", items, disabled: true });
    expect(buttonOf(instance).getAttribute("aria-disabled")).toBe("true");
    expect(buttonOf(instance).getAttribute("data-disabled")).toBe("");

    click(buttonOf(instance));
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("false");

    key(buttonOf(instance), "Enter");
    settle();
    expect(instance.api.isOpen()).toBe(false);

    instance.api.open();
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(panelOf(instance)?.hasAttribute("hidden")).toBe(true);
  });

  it("forwards hoverDelay and the scheduler to the hosted menu", () => {
    const fake = clock();
    const instance = mount({
      triggerLabel: "Actions",
      items: submenuItems,
      schedule: fake.schedule,
      hoverDelay: 250,
      defaultOpen: true,
    });
    settle();

    hover(itemByValue(instance.element, "more"));
    settle();
    expect(document.querySelector('[data-menu-panel="more"]')).toBeNull();
    expect(fake.delay()).toBe(250);

    fake.run();
    settle();
    expect(document.querySelector('[data-menu-panel="more"]')).not.toBeNull();
    expect(itemByValue(instance.element, "more").getAttribute("aria-expanded")).toBe("true");
  });

  it("forwards the scheduler to the hosted menu's typeahead", () => {
    const fake = clock();
    const instance = mount({
      triggerLabel: "Actions",
      items,
      schedule: fake.schedule,
      defaultOpen: true,
    });
    settle();
    const panel = panelOf(instance) as HTMLElement;
    key(panel, "p");
    settle();
    expect(document.activeElement?.getAttribute("data-value")).toBe("paste");
    // The hosted menu armed its prefix expiry on the injected clock.
    expect(fake.delay()).toBe(500);
  });
});

describe("trigger-menu controlled value", () => {
  it("reports clicks without applying them when the host controls the value", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ triggerLabel: "Actions", items, open: false, onOpenChange });
    click(buttonOf(instance));
    settle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("false");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("follows the host value through update", () => {
    const instance = mount({ triggerLabel: "Actions", items, open: false });
    instance.update({ triggerLabel: "Actions", items, open: true });
    settle();
    expect(instance.api.isOpen()).toBe(true);
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("true");
    instance.update({ triggerLabel: "Actions", items, open: false });
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(buttonOf(instance).getAttribute("aria-expanded")).toBe("false");
  });

  it("patches the hosted menu when the items change", () => {
    const instance = mount({
      triggerLabel: "Actions",
      items,
      defaultOpen: true,
    });
    settle();
    instance.update({
      triggerLabel: "Actions",
      items: [{ id: "rename", label: "Rename" }],
      defaultOpen: true,
    });
    settle();
    expect(instance.element.querySelectorAll('[role^="menuitem"]')).toHaveLength(1);
    expect(itemByValue(instance.element, "rename").textContent).toContain("Rename");
  });
});

describe("trigger-menu lifecycle", () => {
  it("stops toggling after dispose", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ triggerLabel: "Actions", items, onOpenChange });
    const button = buttonOf(instance);
    instance.dispose();
    click(button);
    settle();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("exposes the hosted menu instance and keeps its label in sync", () => {
    const instance = mount({ triggerLabel: "Actions", items });
    const hosted = instance.api.menu();
    expect(hosted).toBeDefined();
    expect(hosted?.props().label).toBe("Actions");
    instance.update({ triggerLabel: "Actions", items, label: "Commands" });
    settle();
    expect(hosted?.props().label).toBe("Commands");
    expect(panelOf(instance)?.getAttribute("aria-label")).toBe("Commands");
  });
});
