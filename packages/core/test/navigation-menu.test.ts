import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { navigationMenu } from "../src/components/navigation-menu";
import type { NavigationMenuItem } from "../src/components/navigation-menu";
import { flush } from "../src/signal";

type Options = Parameters<typeof navigationMenu>[0];
type Instance = ReturnType<typeof navigationMenu>;

const settle = (): void => flush();

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = navigationMenu(options);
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

function buttonOf(root: Element, id: string): HTMLButtonElement {
  const button = root.querySelector<HTMLButtonElement>('[data-value="' + id + '"]');
  if (!button) {
    throw new Error("missing button " + id);
  }
  return button;
}

function panelOf(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-menu-panel="' + id + '"]');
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

function leave(target: Element): void {
  target.dispatchEvent(new PointerEvent("pointerleave", { bubbles: false }));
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

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
});

describe("navigation-menu rendering", () => {
  it("renders a labelled landmark with a horizontal menubar", () => {
    const instance = mount({ items, label: "Main" });
    const nav = instance.element;
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("aria-label")).toBe("Main");
    expect(nav.getAttribute("data-orientation")).toBe("horizontal");
    expect(nav.getAttribute("data-state")).toBe("closed");

    const bar = nav.querySelector("ul");
    expect(bar?.getAttribute("role")).toBe("menubar");
    expect(bar?.getAttribute("aria-orientation")).toBe("horizontal");
    expect(bar?.children).toHaveLength(3);
    expect(bar?.children[0]?.getAttribute("role")).toBe("none");
  });

  it("renders one trigger per section with aria-expanded and aria-controls", () => {
    const instance = mount({ items });
    const docs = buttonOf(instance.element, "docs");
    expect(docs.tagName).toBe("BUTTON");
    expect(docs.getAttribute("role")).toBe("menuitem");
    expect(docs.getAttribute("aria-expanded")).toBe("false");
    expect(docs.getAttribute("data-state")).toBe("closed");
    expect(docs.textContent).toBe("Docs");

    const controls = docs.getAttribute("aria-controls");
    expect(controls).toBeTruthy();
    expect(panelOf("docs")?.id).toBe(controls);
  });

  it("renders every panel as a hidden region labelled by its trigger", () => {
    const instance = mount({ items });
    for (const id of ["docs", "pricing", "about"]) {
      const panel = panelOf(id);
      expect(panel).not.toBeNull();
      expect(panel?.getAttribute("role")).toBe("region");
      expect(panel?.getAttribute("aria-labelledby")).toBe(buttonOf(instance.element, id).id);
      expect(panel?.hasAttribute("hidden")).toBe(true);
      expect(panel?.children).toHaveLength(0);
      expect(panel?.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
    }
  });

  it("renders the open panel's content and hides closed ones", () => {
    const instance = mount({ items, openId: "docs" });
    const open = panelOf("docs") as HTMLElement;
    expect(open.getAttribute("data-state")).toBe("open");
    expect(open.hasAttribute("hidden")).toBe(false);
    expect(open.querySelectorAll("a")).toHaveLength(2);
    expect(buttonOf(instance.element, "docs").getAttribute("aria-expanded")).toBe("true");
    expect(panelOf("pricing")?.hasAttribute("hidden")).toBe(true);
  });
});

describe("navigation-menu pointer", () => {
  it("opens a section on click and reports it", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ items, onOpenChange });
    const docs = buttonOf(instance.element, "docs");
    docs.getBoundingClientRect = () => rect(20, 10, 60, 30);
    const panel = panelOf("docs") as HTMLElement;
    panel.getBoundingClientRect = () => rect(0, 0, 200, 100);

    click(docs);
    settle();
    expect(onOpenChange).toHaveBeenCalledWith("docs");
    expect(instance.api.openId()).toBe("docs");
    expect(docs.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.getAttribute("data-placement")).toBe("bottom-start");
    expect(panel.style.transform).toBe("translate(20px, 48px)");
  });

  it("closes when its own trigger is clicked again", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ items, onOpenChange });
    const docs = buttonOf(instance.element, "docs");
    click(docs);
    settle();
    click(docs);
    settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(undefined);
    expect(instance.api.openId()).toBeUndefined();
    expect(docs.getAttribute("aria-expanded")).toBe("false");
  });

  it("switches directly to another section", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ items, onOpenChange });
    click(buttonOf(instance.element, "docs"));
    settle();
    click(buttonOf(instance.element, "pricing"));
    settle();
    expect(onOpenChange).toHaveBeenLastCalledWith("pricing");
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    expect(panelOf("pricing")?.hasAttribute("hidden")).toBe(false);
  });

  it("opens on hover only after the injected delay", () => {
    const fake = clock();
    const instance = mount({ items, schedule: fake.schedule, hoverDelay: 200 });
    const docs = buttonOf(instance.element, "docs");
    hover(docs);
    settle();
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);
    expect(fake.delay()).toBe(200);

    fake.run();
    settle();
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(false);
    expect(instance.api.openId()).toBe("docs");
  });

  it("cancels a pending hover open when the pointer leaves first", () => {
    const fake = clock();
    const instance = mount({ items, schedule: fake.schedule });
    const docs = buttonOf(instance.element, "docs");
    hover(docs);
    leave(docs);
    fake.run();
    settle();
    expect(instance.api.openId()).toBeUndefined();
  });

  it("closes on an outside press and keeps a press inside the bar", () => {
    const instance = mount({ items });
    click(buttonOf(instance.element, "docs"));
    settle();
    const inside = press(buttonOf(instance.element, "pricing"));
    settle();
    expect(inside.defaultPrevented).toBe(false);
    expect(instance.api.openId()).toBe("docs");

    const outside = document.createElement("div");
    document.body.append(outside);
    press(outside);
    settle();
    expect(instance.api.openId()).toBeUndefined();
  });
});

describe("navigation-menu keyboard", () => {
  it("keeps exactly one roving tab stop in the bar", () => {
    const instance = mount({ items });
    settle();
    const stops = [...instance.element.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(
      (item) => item.getAttribute("tabindex") === "0",
    );
    expect(stops).toHaveLength(1);
    expect(stops[0]?.getAttribute("data-value")).toBe("docs");
  });

  it("moves focus with Left and Right and jumps with Home and End", () => {
    const instance = mount({ items });
    settle();
    const docs = buttonOf(instance.element, "docs");
    docs.focus();
    key(docs, "ArrowRight");
    settle();
    expect(document.activeElement).toBe(buttonOf(instance.element, "pricing"));
    key(document.activeElement as Element, "End");
    settle();
    expect(document.activeElement).toBe(buttonOf(instance.element, "about"));
    key(document.activeElement as Element, "Home");
    settle();
    expect(document.activeElement).toBe(buttonOf(instance.element, "docs"));
  });

  it("opens the focused panel with Down and moves focus into it", () => {
    const instance = mount({ items });
    settle();
    key(buttonOf(instance.element, "docs"), "ArrowDown");
    settle();
    expect(instance.api.openId()).toBe("docs");
    expect(panelOf("docs")?.querySelector("a")).toBe(document.activeElement);
  });

  it("opens with Enter and with Space", () => {
    const instance = mount({ items });
    settle();
    key(buttonOf(instance.element, "docs"), "Enter");
    settle();
    expect(instance.api.openId()).toBe("docs");

    key(document.activeElement as Element, "Escape");
    settle();
    expect(instance.api.openId()).toBeUndefined();

    const pricing = buttonOf(instance.element, "pricing");
    pricing.focus();
    key(pricing, " ");
    settle();
    expect(instance.api.openId()).toBe("pricing");
  });

  it("closes on Escape and returns focus to the trigger", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ items, onOpenChange });
    settle();
    key(buttonOf(instance.element, "docs"), "ArrowDown");
    settle();
    expect(document.activeElement?.tagName).toBe("A");

    const event = key(document.activeElement as Element, "Escape");
    settle();
    expect(event.defaultPrevented).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(undefined);
    expect(instance.api.openId()).toBeUndefined();
    expect(document.activeElement).toBe(buttonOf(instance.element, "docs"));
  });

  it("moves on Up/Down and opens on Right when vertical", () => {
    const instance = mount({ items, orientation: "vertical" });
    settle();
    expect(instance.element.getAttribute("data-orientation")).toBe("vertical");
    const docs = buttonOf(instance.element, "docs");
    docs.focus();
    key(docs, "ArrowDown");
    settle();
    expect(document.activeElement).toBe(buttonOf(instance.element, "pricing"));
    key(document.activeElement as Element, "ArrowRight");
    settle();
    expect(instance.api.openId()).toBe("pricing");
  });
});

describe("navigation-menu controlled value and lifecycle", () => {
  it("reports clicks without applying them when the host controls the value", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ items, openId: undefined, onOpenChange });
    click(buttonOf(instance.element, "docs"));
    settle();
    expect(onOpenChange).toHaveBeenCalledWith("docs");
    expect(instance.api.openId()).toBe("docs");
  });

  it("follows the host value through update", () => {
    const instance = mount({ items, openId: "docs" });
    settle();
    instance.update({ items, openId: undefined });
    settle();
    expect(instance.api.openId()).toBeUndefined();
    expect(panelOf("docs")?.hasAttribute("hidden")).toBe(true);

    instance.update({ items, openId: "pricing" });
    settle();
    expect(instance.api.openId()).toBe("pricing");
    expect(panelOf("pricing")?.hasAttribute("hidden")).toBe(false);
  });

  it("releases the panel layer and removes its panels on dispose", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ items, openId: "docs", onOpenChange });
    settle();
    instance.dispose();
    // The kit owns the panel's place in the layer root, so disposing the
    // component takes it away instead of leaving an orphan overlay behind.
    expect(panelOf("docs")).toBeNull();
    press(document.body);
    key(document.body, "Escape");
    settle();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("patches the bar when the items change", () => {
    const instance = mount({ items });
    settle();
    instance.update({ items: [{ id: "home", label: "Home" }] });
    settle();
    expect(instance.element.querySelectorAll('[role="menuitem"]')).toHaveLength(1);
    expect(buttonOf(instance.element, "home").textContent).toBe("Home");
  });
});