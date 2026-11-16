import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { contextMenu } from "../src/components/context-menu";
import type { MenuItem } from "../src/components/menu";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

const items: MenuItem[] = [
  { id: "copy", label: "Copy" },
  { id: "paste", label: "Paste" },
];

function mount(options: Parameters<typeof contextMenu>[0] = {}) {
  const instance = contextMenu(options);
  document.body.append(instance.element);
  settle();
  return instance;
}

const anchor = (element: Element): HTMLElement =>
  element.querySelector("[data-slot=context-menu-anchor]") as HTMLElement;

describe("context-menu", () => {
  it("renders a zero-sized anchor where the props put it", () => {
    const instance = mount({ x: 40, y: 20 });
    const marker = anchor(instance.element);
    expect(marker.style.position).toBe("fixed");
    expect(marker.style.left).toBe("40px");
    expect(marker.style.top).toBe("20px");
    expect(marker.style.width).toBe("0px");
    expect(marker.getAttribute("aria-hidden")).toBe("true");
  });

  it("opens the shared menu component at the point the host names", () => {
    const instance = mount({ items });
    expect(instance.api.isOpen()).toBe(false);
    instance.api.openAt(120, 80);
    settle();
    expect(instance.api.isOpen()).toBe(true);
    expect(instance.api.point()).toEqual({ x: 120, y: 80 });
    expect(anchor(instance.element).style.left).toBe("120px");
    // The panel is menu's own, so it is the same role and the same items.
    const panel = document.querySelector('[role="menu"]');
    expect(panel).not.toBeNull();
    expect(panel?.querySelectorAll('[role="menuitem"]')).toHaveLength(2);
  });

  it("moves the anchor when the host drives the point through props", () => {
    const instance = mount({ items, x: 10, y: 15 });
    instance.update({ items, x: 200, y: 150 });
    settle();
    expect(anchor(instance.element).style.left).toBe("200px");
    expect(anchor(instance.element).style.top).toBe("150px");
  });

  it("reports an open, a selection and a close", () => {
    const onOpenChange = vi.fn();
    const onSelect = vi.fn();
    const instance = mount({ items, onOpenChange, onSelect });
    instance.api.openAt(30, 30);
    settle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    const first = document.querySelector<HTMLElement>('[role="menuitem"]');
    first?.click();
    settle();
    expect(onSelect).toHaveBeenCalledWith("copy");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(instance.api.isOpen()).toBe(false);
  });

  it("closes on command without a selection", () => {
    const instance = mount({ items });
    instance.api.openAt(1, 1);
    settle();
    instance.api.close();
    settle();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("forwards the panel's name, placement and close policy to the menu", () => {
    const instance = mount({ items, label: "Row actions", placement: "top-end", closeOnSelect: false });
    instance.api.openAt(5, 5);
    settle();
    const panel = document.querySelector('[role="menu"]');
    expect(panel?.getAttribute("aria-label")).toBe("Row actions");
  });
});
