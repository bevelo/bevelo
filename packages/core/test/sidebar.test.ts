import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sidebar } from "../src/components/sidebar";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof sidebar>[0] = {}) {
  const instance = sidebar(options);
  document.body.append(instance.element);
  settle();
  return instance;
}

const nav = (element: Element): HTMLElement =>
  element.querySelector("[data-slot=sidebar-nav]") as HTMLElement;

describe("sidebar", () => {
  it("renders a labelled nav landmark that is open by default", () => {
    const instance = mount({ label: "Workspace" });
    expect(instance.element.tagName).toBe("ASIDE");
    expect(instance.element.getAttribute("data-slot")).toBe("sidebar");
    expect(instance.element.getAttribute("data-state")).toBe("expanded");
    expect(nav(instance.element).getAttribute("aria-label")).toBe("Workspace");
    expect(nav(instance.element).hasAttribute("hidden")).toBe(false);
    expect(instance.api.isOpen()).toBe(true);
  });

  it("takes the nav out of the tree when offcanvas collapses", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    instance.api.toggle();
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.element.getAttribute("data-state")).toBe("collapsed");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    const element = nav(instance.element);
    expect(element.hasAttribute("hidden")).toBe(true);
    expect(element.hasAttribute("inert")).toBe(true);
  });

  it("keeps an icon-collapsed sidebar on screen and reachable", () => {
    const instance = mount({ collapsible: "icon" });
    instance.api.close();
    settle();
    expect(instance.element.getAttribute("data-collapsible")).toBe("icon");
    expect(instance.element.getAttribute("data-state")).toBe("collapsed");
    expect(nav(instance.element).hasAttribute("hidden")).toBe(false);
    expect(nav(instance.element).hasAttribute("inert")).toBe(false);
  });

  it("follows a controlled value without reporting it back", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ open: false, onOpenChange });
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.element.getAttribute("data-state")).toBe("collapsed");
    expect(onOpenChange).not.toHaveBeenCalled();
    instance.update({ open: true, onOpenChange });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("expanded");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("opens a closed uncontrolled sidebar and reports once", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ defaultOpen: false, onOpenChange });
    expect(instance.api.isOpen()).toBe(false);
    instance.api.open();
    settle();
    expect(instance.api.isOpen()).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    instance.api.open();
    settle();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });

  it("reports its side and holds the host's content in a slot", () => {
    const instance = mount({ side: "right", children: [{ tag: "a", children: ["Docs"] }] });
    expect(instance.element.getAttribute("data-side")).toBe("right");
    expect(instance.slots?.content).toBe(instance.element.querySelector("[data-slot=content]"));
    expect(nav(instance.element).querySelector("a")?.textContent).toBe("Docs");
  });

  it("drops an empty landmark name rather than announcing blank", () => {
    expect(nav(mount({ label: "" }).element).hasAttribute("aria-label")).toBe(false);
  });
});
