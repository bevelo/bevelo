import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createRovingFocusRegistry } from "../src/bindings/roving-focus";
import { createRovingFocus } from "../src/engines/roving";
import type { RovingFocusOptions } from "../src/engines/roving";

afterEach(() => {
  document.body.innerHTML = "";
});

interface ItemOptions {
  readonly disabled?: readonly number[];
  readonly ariaDisabled?: readonly number[];
  readonly tag?: "button" | "div";
  readonly tabindex?: readonly number[];
}

function group(count: number, options: ItemOptions = {}): HTMLElement {
  const root = document.createElement("div");
  for (let index = 0; index < count; index += 1) {
    const item = document.createElement(options.tag ?? "button");
    item.textContent = "item-" + index;
    item.dataset.index = String(index);
    if (options.disabled?.includes(index)) {
      item.setAttribute("disabled", "");
    }
    if (options.ariaDisabled?.includes(index)) {
      item.setAttribute("aria-disabled", "true");
    }
    if (options.tabindex?.includes(index)) {
      item.setAttribute("tabindex", "0");
    }
    root.append(item);
  }
  document.body.append(root);
  return root;
}

const items = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("[data-index]"),
];
const stops = (root: Element): HTMLElement[] =>
  items(root).filter((item) => item.getAttribute("tabindex") === "0");
const stopIndex = (root: Element): number => {
  const index = stops(root)[0];
  return index ? items(root).indexOf(index) : -1;
};
const activeIndex = (root: Element): number =>
  items(root).indexOf(document.activeElement as HTMLElement);

const press = (target: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

const pressActive = (root: Element, key: string): boolean => {
  const active = document.activeElement;
  const target = active instanceof Element && root.contains(active) ? active : root;
  return press(target, key);
};

function engine(root: HTMLElement, options: RovingFocusOptions = {}) {
  return createRovingFocus(root, options);
}

describe("roving focus tab stop", () => {
  it("starts on the first enabled item and marks every other item as skipped", () => {
    const root = group(3);
    engine(root);
    expect(stops(root)).toHaveLength(1);
    expect(stopIndex(root)).toBe(0);
    expect(items(root).map((item) => item.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
  });

  it("skips disabled items when choosing the initial tab stop", () => {
    const root = group(4, { disabled: [0], ariaDisabled: [1] });
    engine(root);
    expect(stopIndex(root)).toBe(2);
  });

  it("prefers a chosen item over the first enabled one", () => {
    const selected = group(3);
    items(selected)[2]?.setAttribute("aria-selected", "true");
    engine(selected);
    expect(stopIndex(selected)).toBe(2);

    const pressed = group(3);
    items(pressed)[1]?.setAttribute("aria-pressed", "true");
    engine(pressed);
    expect(stopIndex(pressed)).toBe(1);

    const current = group(3);
    items(current)[2]?.setAttribute("aria-current", "page");
    engine(current);
    expect(stopIndex(current)).toBe(2);
  });

  it("keeps the last focused item across a refresh", () => {
    const root = group(4);
    const roving = engine(root);
    roving.focus(2);
    items(root)[0]?.setAttribute("tabindex", "-1");
    roving.refresh();
    expect(stopIndex(root)).toBe(2);
    expect(activeIndex(root)).toBe(2);
  });

  it("falls back to the chosen item when the focused item disappears", () => {
    const root = group(3);
    const roving = engine(root);
    roving.focus(0);
    items(root)[2]?.setAttribute("aria-checked", "true");
    roving.refresh();
    expect(stopIndex(root)).toBe(0);

    items(root)[0]?.remove();
    roving.refresh();
    expect(stopIndex(root)).toBe(1);
  });
});

describe("roving focus movement", () => {
  it("moves horizontally with the left and right arrows", () => {
    const root = group(3);
    engine(root);
    items(root)[0]?.focus();
    expect(pressActive(root, "ArrowRight")).toBe(true);
    expect(activeIndex(root)).toBe(1);
    expect(stopIndex(root)).toBe(1);
    pressActive(root, "ArrowLeft");
    expect(activeIndex(root)).toBe(0);
    // Up/down belong to a vertical group and are ignored here.
    expect(pressActive(root, "ArrowDown")).toBe(false);
    expect(activeIndex(root)).toBe(0);
  });

  it("moves vertically in a vertical group", () => {
    const root = group(3);
    engine(root, { orientation: "vertical" });
    items(root)[0]?.focus();
    expect(pressActive(root, "ArrowDown")).toBe(true);
    expect(activeIndex(root)).toBe(1);
    pressActive(root, "ArrowUp");
    expect(activeIndex(root)).toBe(0);
    expect(pressActive(root, "ArrowRight")).toBe(false);
  });

  it("follows the reading direction in RTL", () => {
    const root = group(3);
    root.style.direction = "rtl";
    engine(root);
    items(root)[0]?.focus();
    pressActive(root, "ArrowLeft");
    expect(activeIndex(root)).toBe(1);
    pressActive(root, "ArrowRight");
    expect(activeIndex(root)).toBe(0);
  });

  it("reads RTL from a dir ancestor when no computed direction exists", () => {
    const wrapper = document.createElement("div");
    wrapper.setAttribute("dir", "rtl");
    document.body.append(wrapper);
    const root = document.createElement("div");
    const first = document.createElement("button");
    const second = document.createElement("button");
    first.dataset.index = "0";
    second.dataset.index = "1";
    root.append(first, second);
    wrapper.append(root);
    engine(root);
    first.focus();
    pressActive(root, "ArrowLeft");
    expect(activeIndex(root)).toBe(1);
  });

  it("jumps to the first and last enabled item with Home and End", () => {
    const root = group(5, { disabled: [0, 4] });
    engine(root);
    items(root)[1]?.focus();
    expect(pressActive(root, "End")).toBe(true);
    expect(activeIndex(root)).toBe(3);
    pressActive(root, "Home");
    expect(activeIndex(root)).toBe(1);
    // Home is already at the first enabled item; it does not wrap to the last.
    expect(pressActive(root, "Home")).toBe(true);
    expect(activeIndex(root)).toBe(1);
  });

  it("skips disabled items while moving", () => {
    const root = group(4, { disabled: [1], ariaDisabled: [2] });
    engine(root);
    items(root)[0]?.focus();
    pressActive(root, "ArrowRight");
    expect(activeIndex(root)).toBe(3);
    pressActive(root, "ArrowLeft");
    expect(activeIndex(root)).toBe(0);
  });

  it("clamps at the ends when loop is off", () => {
    const root = group(3);
    engine(root);
    items(root)[0]?.focus();
    pressActive(root, "ArrowLeft");
    expect(activeIndex(root)).toBe(0);
    expect(stopIndex(root)).toBe(0);
    items(root)[2]?.focus();
    pressActive(root, "ArrowRight");
    expect(activeIndex(root)).toBe(2);
  });

  it("wraps at the ends when loop is on", () => {
    const root = group(3);
    engine(root, { loop: true });
    items(root)[0]?.focus();
    pressActive(root, "ArrowLeft");
    expect(activeIndex(root)).toBe(2);
    pressActive(root, "ArrowRight");
    expect(activeIndex(root)).toBe(0);
  });

  it("moves from the tab stop when nothing has focus yet", () => {
    const root = group(3);
    engine(root);
    expect(document.activeElement).toBe(document.body);
    expect(press(root, "ArrowRight")).toBe(true);
    expect(activeIndex(root)).toBe(1);
    (document.activeElement as HTMLElement | null)?.blur();
    press(root, "ArrowLeft");
    expect(activeIndex(root)).toBe(0);
  });

  it("ignores keys it does not own", () => {
    const root = group(3);
    engine(root);
    items(root)[0]?.focus();
    for (const key of ["a", "Tab", "Escape", "Enter", " "]) {
      expect(pressActive(root, key)).toBe(false);
    }
    expect(activeIndex(root)).toBe(0);
  });

  it("reports keyboard moves through onFocus, not pointer focus", () => {
    const root = group(3);
    const onFocus = vi.fn();
    engine(root, { onFocus });
    items(root)[0]?.focus();
    pressActive(root, "ArrowRight");
    expect(onFocus).toHaveBeenCalledTimes(1);
    const [item, event] = onFocus.mock.calls[0] as [HTMLElement, KeyboardEvent];
    expect(item).toBe(items(root)[1]);
    expect(event).toBeInstanceOf(KeyboardEvent);
    expect(event.key).toBe("ArrowRight");

    items(root)[2]?.focus();
    expect(onFocus).toHaveBeenCalledTimes(1);
  });
});

describe("roving focus lifecycle", () => {
  it("focuses a specific item by index", () => {
    const root = group(3);
    const roving = engine(root);
    roving.focus(1);
    expect(activeIndex(root)).toBe(1);
    expect(stopIndex(root)).toBe(1);
    roving.focus(9);
    expect(activeIndex(root)).toBe(1);
    roving.focus(0);
    expect(activeIndex(root)).toBe(0);
  });

  it("refuses to focus a disabled item by index", () => {
    const root = group(3, { disabled: [1] });
    const roving = engine(root);
    roving.focus(1);
    expect(activeIndex(root)).toBe(-1);
    expect(stopIndex(root)).toBe(0);
  });

  it("uses a custom selector when items are not direct children", () => {
    const root = document.createElement("div");
    const wrapper = document.createElement("div");
    const first = document.createElement("span");
    const second = document.createElement("span");
    first.setAttribute("role", "tab");
    second.setAttribute("role", "tab");
    first.dataset.index = "0";
    second.dataset.index = "1";
    const ignored = document.createElement("button");
    ignored.dataset.index = "2";
    wrapper.append(first, second);
    root.append(wrapper, ignored);
    document.body.append(root);

    engine(root, { itemSelector: '[role="tab"]' });
    expect(stops(root)).toHaveLength(1);
    expect(stopIndex(root)).toBe(0);
    expect(ignored.hasAttribute("tabindex")).toBe(false);

    first.focus();
    pressActive(root, "ArrowRight");
    expect(activeIndex(root)).toBe(1);
  });

  it("defaults to the container's direct element children", () => {
    const root = document.createElement("div");
    const direct = document.createElement("button");
    direct.dataset.index = "0";
    const wrapper = document.createElement("div");
    const nested = document.createElement("button");
    nested.dataset.index = "1";
    wrapper.append(nested);
    root.append(direct, wrapper);
    document.body.append(root);
    engine(root);
    expect(direct.getAttribute("tabindex")).toBe("0");
    expect(wrapper.getAttribute("tabindex")).toBe("-1");
    expect(nested.hasAttribute("tabindex")).toBe(false);
  });

  it("has no tab stop when every item is disabled, and arrows do nothing", () => {
    const root = group(2, { disabled: [0, 1] });
    engine(root);
    expect(stops(root)).toHaveLength(0);
    expect(items(root).every((item) => item.getAttribute("tabindex") === "-1")).toBe(true);
    expect(press(root, "ArrowRight")).toBe(true);
    expect(activeIndex(root)).toBe(-1);
  });

  it("stops handling keys and reports the tab stop", () => {
    const root = group(3);
    const roving = engine(root);
    roving.focus(1);
    const stop = roving.stop();
    expect(stop).toBe(items(root)[1]);
    items(root)[1]?.focus();
    pressActive(root, "ArrowRight");
    expect(activeIndex(root)).toBe(1);
    expect(stopIndex(root)).toBe(1);
  });

  it("destroys: removes the listener and every tabindex it wrote", () => {
    const root = group(3);
    const roving = engine(root);
    roving.focus(1);
    roving.destroy();
    expect(items(root).every((item) => !item.hasAttribute("tabindex"))).toBe(true);
    items(root)[0]?.focus();
    expect(pressActive(root, "ArrowRight")).toBe(false);
    expect(activeIndex(root)).toBe(0);
    // Idempotent: a second destroy changes nothing.
    roving.destroy();
    expect(items(root).every((item) => !item.hasAttribute("tabindex"))).toBe(true);
  });
});

describe("createRovingFocusRegistry", () => {
  it("focuses the active value only when the request changed", () => {
    const registry = createRovingFocusRegistry(0);
    const node = document.createElement("button");
    document.body.appendChild(node);
    registry.refFor("a")(node);
    registry.sync(0, "a");
    expect(document.activeElement).not.toBe(node);
    registry.sync(1, "a");
    expect(document.activeElement).toBe(node);
    node.remove();
  });

  it("evicts an item's callback when its element unmounts", () => {
    const registry = createRovingFocusRegistry(0);
    const first = registry.refFor("a");
    const node = document.createElement("button");
    first(node);
    first(null);
    // After the unmount the registry holds nothing for the value: asking for
    // the ref again creates a fresh callback instead of accumulating the old
    // one forever in a long-lived list.
    expect(registry.refFor("a")).not.toBe(first);
  });

  it("keeps the callback stable while the element is mounted", () => {
    const registry = createRovingFocusRegistry(0);
    const first = registry.refFor("a");
    first(document.createElement("button"));
    expect(registry.refFor("a")).toBe(first);
  });
});

describe("page keys with itemTargetOnly", () => {
  it("moves from a link inside an item to the next item on Page Down", () => {
    const root = document.createElement("div");
    const items: HTMLElement[] = [];
    for (let index = 0; index < 3; index += 1) {
      const item = document.createElement("article");
      item.tabIndex = -1;
      const link = document.createElement("a");
      link.href = "#" + index;
      link.textContent = "link-" + index;
      item.append(link);
      root.append(item);
      items.push(item);
    }
    document.body.append(root);
    const roving = createRovingFocus(root, { itemSelector: "article", itemTargetOnly: true, pageKeys: true });
    const link = items[0]!.querySelector("a")!;
    link.focus();
    const event = new KeyboardEvent("keydown", { key: "PageDown", bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(document.activeElement).toBe(items[1]);
    expect(event.defaultPrevented).toBe(true);
    roving.destroy();
  });
});
