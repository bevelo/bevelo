// The sidebar primitive: the open state, the landmark and the hidden/inert rule,
// without a view. The attributes asserted here are the ones the view-based
// component rendered; the controlled and report semantics are the machine's.

import { describe, expect, it, vi } from "vite-plus/test";
import { sidebarPrimitive } from "../src/primitives/sidebar";

const rootOf = (instance: ReturnType<typeof sidebarPrimitive>) => {
  const part = instance.part("root");
  if (part === undefined) {
    throw new Error("the sidebar has no root");
  }
  return part;
};

const navOf = (instance: ReturnType<typeof sidebarPrimitive>) => {
  const part = instance.part("nav");
  if (part === undefined) {
    throw new Error("the sidebar has no nav");
  }
  return part;
};

describe("sidebar primitive: structure", () => {
  it("renders an expanded, left, offcanvas aside with a named nav", () => {
    const instance = sidebarPrimitive({ label: "Workspace" });
    const root = rootOf(instance);
    expect(root.tag).toBe("aside");
    expect(root.attrs["data-slot"]).toBe("sidebar");
    expect(root.attrs["data-part"]).toBe("sidebar");
    expect(root.attrs["data-state"]).toBe("expanded");
    expect(root.attrs["data-side"]).toBe("left");
    expect(root.attrs["data-collapsible"]).toBe("offcanvas");

    const nav = navOf(instance);
    expect(nav.tag).toBe("nav");
    expect(nav.attrs["aria-label"]).toBe("Workspace");
    expect(nav.attrs["data-slot"]).toBe("sidebar-nav");
    expect(nav.attrs["data-part"]).toBe("nav");
    expect(nav.attrs["hidden"]).toBeUndefined();
    expect(nav.attrs["inert"]).toBeUndefined();
  });

  it("drops an empty landmark name rather than announcing blank", () => {
    expect(navOf(sidebarPrimitive({ label: "" })).attrs["aria-label"]).toBeUndefined();
  });

  it("publishes the surface as its own part, with the root's attributes", () => {
    const instance = sidebarPrimitive({ side: "right", collapsible: "icon" });
    const surface = instance.part("sidebar");
    expect(surface).toBeDefined();
    expect(surface?.tag).toBe("aside");
    expect(surface?.attrs["data-slot"]).toBe("sidebar");
    expect(surface?.attrs["data-side"]).toBe("right");
    expect(surface?.attrs["data-collapsible"]).toBe("icon");
  });
});

describe("sidebar primitive: open state", () => {
  it("starts open unless defaultOpen says otherwise", () => {
    expect(sidebarPrimitive().get().open).toBe(true);
    expect(sidebarPrimitive({ defaultOpen: false }).get().open).toBe(false);
    expect(rootOf(sidebarPrimitive({ defaultOpen: false })).attrs["data-state"]).toBe(
      "collapsed",
    );
  });

  it("toggles, reports once and hides an offcanvas nav", () => {
    const onOpenChange = vi.fn();
    const instance = sidebarPrimitive({ onOpenChange });
    instance.api.toggle();
    expect(instance.api.isOpen()).toBe(false);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(rootOf(instance).attrs["data-state"]).toBe("collapsed");
    expect(navOf(instance).attrs["hidden"]).toBe(true);
    expect(navOf(instance).attrs["inert"]).toBe(true);
  });

  it("keeps an icon-collapsed nav on screen and reachable", () => {
    const instance = sidebarPrimitive({ collapsible: "icon" });
    instance.api.close();
    expect(rootOf(instance).attrs["data-state"]).toBe("collapsed");
    expect(rootOf(instance).attrs["data-collapsible"]).toBe("icon");
    expect(navOf(instance).attrs["hidden"]).toBeUndefined();
    expect(navOf(instance).attrs["inert"]).toBeUndefined();
  });

  it("does not report a request that changes nothing", () => {
    const onOpenChange = vi.fn();
    const instance = sidebarPrimitive({ onOpenChange });
    instance.api.open();
    expect(onOpenChange).not.toHaveBeenCalled();
    instance.api.close();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    instance.api.close();
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });

  it("follows a controlled value without reporting it back", () => {
    const onOpenChange = vi.fn();
    const instance = sidebarPrimitive({ open: false, onOpenChange });
    expect(instance.api.isOpen()).toBe(false);
    expect(rootOf(instance).attrs["data-state"]).toBe("collapsed");
    expect(onOpenChange).not.toHaveBeenCalled();
    instance.update({ open: true, onOpenChange });
    expect(instance.api.isOpen()).toBe(true);
    expect(rootOf(instance).attrs["data-state"]).toBe("expanded");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("still reports a gesture while controlled, and keeps the host's value", () => {
    const onOpenChange = vi.fn();
    const instance = sidebarPrimitive({ open: false, onOpenChange });
    instance.api.toggle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    // The kernel refuses the write to a latched controlled field.
    expect(instance.api.isOpen()).toBe(false);
    expect(rootOf(instance).attrs["data-state"]).toBe("collapsed");
  });

  it("keeps the last value when the controlled prop goes away", () => {
    const instance = sidebarPrimitive({ open: false });
    instance.update({ open: undefined });
    expect(instance.api.isOpen()).toBe(false);
  });
});
