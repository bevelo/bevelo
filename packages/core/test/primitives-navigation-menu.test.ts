// The navigation menu's primitive: the open value, the hover clock, the roving
// tab stop and the keyboard contract, with no element of its own.
//
// Focus is a request the adapter performs (`focusToken`/`focusTarget`), so the
// assertions here are about what the primitive recorded, not where the DOM's
// activeElement went; the wrapper tests cover the move.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { navigationMenuPrimitive } from "../src/primitives/navigation-menu";
import type { NavigationMenuItem } from "../src/primitives/navigation-menu";

type Instance = ReturnType<typeof navigationMenuPrimitive>;

const items: NavigationMenuItem[] = [
  {
    id: "docs",
    label: "Docs",
    content: [{ tag: "a", attrs: { href: "#guides" }, children: ["Guides"] }],
  },
  { id: "pricing", label: "Pricing", content: [{ tag: "p", children: ["Plans"] }] },
  { id: "about", label: "About" },
];

let instances: Instance[] = [];

function make(options: Parameters<typeof navigationMenuPrimitive>[0] = {}): Instance {
  const instance = navigationMenuPrimitive({ items, ...options });
  instances.push(instance);
  return instance;
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
});

function clock(): {
  schedule: (run: () => void, delayMs: number) => { cancel(): void };
  run(): void;
  delay(): number | undefined;
  cancelled(): boolean;
} {
  let pending: { run: () => void; delayMs: number; cancelled: boolean } | undefined;
  return {
    schedule(run, delayMs) {
      pending = { run, delayMs, cancelled: false };
      return {
        cancel() {
          if (pending !== undefined) {
            pending.cancelled = true;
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
    cancelled() {
      return pending?.cancelled === true;
    },
  };
}

const keydown = (key: string): KeyboardEvent =>
  new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });

describe("navigation-menu primitive: the open value", () => {
  it("renders a labelled landmark with a closed menubar", () => {
    const instance = make({ label: "Main" });
    const root = instance.part("root");
    expect(root?.tag).toBe("nav");
    expect(root?.attrs).toMatchObject({
      "aria-label": "Main",
      "data-orientation": "horizontal",
      "data-state": "closed",
      "data-slot": "navigation-menu",
    });
    expect(instance.part("list")?.attrs).toMatchObject({
      role: "menubar",
      "aria-orientation": "horizontal",
    });
    expect(instance.part("trigger", { index: 0 })?.attrs).toMatchObject({
      role: "menuitem",
      "aria-expanded": "false",
      "data-value": "docs",
      tabindex: "0",
    });
    expect(instance.part("trigger", { index: 1 })?.attrs.tabindex).toBe("-1");
    expect(instance.part("panel", { index: 0 })?.attrs.hidden).toBe(true);
    expect(instance.part("viewport")?.attrs.hidden).toBe(true);
  });

  it("opens, switches and closes, reporting real transitions once", () => {
    const onOpenChange = vi.fn();
    const instance = make({ onOpenChange });
    instance.api.open("docs");
    expect(onOpenChange.mock.calls.map(([id]) => id)).toEqual(["docs"]);
    expect(instance.api.openId()).toBe("docs");
    expect(instance.api.visibleOpenId()).toBe("docs");
    expect(instance.part("trigger", { index: 0 })?.attrs["aria-expanded"]).toBe("true");
    expect(instance.part("panel", { index: 0 })?.attrs.hidden).toBeUndefined();
    expect(instance.part("viewport")?.attrs["data-state"]).toBe("open");

    instance.api.open("pricing");
    expect(onOpenChange.mock.calls.map(([id]) => id)).toEqual(["docs", "pricing"]);
    expect(instance.part("panel", { index: 0 })?.attrs.hidden).toBe(true);
    expect(instance.part("panel", { index: 1 })?.attrs.hidden).toBeUndefined();

    instance.api.toggle("pricing");
    expect(onOpenChange).toHaveBeenLastCalledWith(
      undefined,
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(instance.api.openId()).toBeUndefined();
    expect(instance.part("viewport")?.attrs.hidden).toBe(true);
  });

  it("keeps the root open while the viewport stays closed for a missing section", () => {
    const instance = make({ openId: "nope" });
    expect(instance.part("root")?.attrs["data-state"]).toBe("open");
    expect(instance.part("viewport")?.attrs["data-state"]).toBe("closed");
    expect(instance.part("viewport")?.attrs.hidden).toBe(true);
  });

  it("reports a controlled host's gesture without applying it", () => {
    const onOpenChange = vi.fn();
    const instance = make({ openId: "docs", onOpenChange });
    instance.api.open("pricing");
    expect(onOpenChange).toHaveBeenCalledWith(
      "pricing",
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(instance.api.openId()).toBe("docs");
    instance.update({ items, openId: "pricing" });
    expect(instance.api.openId()).toBe("pricing");
    expect(instance.part("panel", { index: 1 })?.attrs.hidden).toBeUndefined();
  });

  it("closes a controlled menu when the host passes an empty id", () => {
    const instance = make({ openId: "docs" });
    instance.update({ items, openId: "" });
    expect(instance.api.openId()).toBeUndefined();
    expect(instance.part("root")?.attrs["data-state"]).toBe("closed");
    expect(instance.part("root")?.attrs["data-open"]).toBeUndefined();
    expect(instance.part("trigger", { index: 0 })?.attrs["aria-expanded"]).toBe("false");
  });

  it("closes a controlled menu when the host's id goes away, and stays controlled", () => {
    const onOpenChange = vi.fn();
    const instance = make({ openId: "docs", onOpenChange });
    instance.update({ items, openId: undefined });
    expect(instance.api.openId()).toBeUndefined();
    expect(instance.part("root")?.attrs["data-state"]).toBe("closed");
    instance.api.open("pricing");
    expect(onOpenChange).toHaveBeenLastCalledWith("pricing", expect.objectContaining({ reason: "imperative" }));
    expect(instance.api.openId()).toBeUndefined();
  });
});

describe("navigation-menu primitive: hover intent", () => {
  it("runs a pointer open on the injected clock", () => {
    const fake = clock();
    const onOpenChange = vi.fn();
    const instance = make({ schedule: fake.schedule, hoverDelay: 200, onOpenChange });
    instance.api.hover("docs");
    expect(fake.delay()).toBe(200);
    expect(instance.api.openId()).toBeUndefined();
    fake.run();
    expect(instance.api.openId()).toBe("docs");
    expect(onOpenChange).toHaveBeenCalledWith(
      "docs",
      expect.objectContaining({ reason: "trigger-hover" }),
    );
  });

  it("cancels a pending open when the pointer leaves first", () => {
    const fake = clock();
    const instance = make({ schedule: fake.schedule });
    instance.api.hover("docs");
    instance.api.leave("docs");
    expect(fake.cancelled()).toBe(true);
    fake.run();
    expect(instance.api.openId()).toBeUndefined();
  });

  it("opens immediately when the delay is zero", () => {
    const instance = make({ hoverDelay: 0 });
    instance.api.hover("pricing");
    expect(instance.api.openId()).toBe("pricing");
  });
});

describe("navigation-menu primitive: the keyboard and the tab stop", () => {
  it("opens on the axis key and asks for the panel", () => {
    const instance = make();
    const event = keydown("ArrowDown");
    instance.part("trigger", { index: 0 })?.on.keydown?.(event);
    expect(event.defaultPrevented).toBe(true);
    expect(instance.api.openId()).toBe("docs");
    const state = instance.get();
    expect(state.focusKind).toBe("panel");
    expect(state.focusTarget).toBe("docs");
    expect(state.focusToken).toBe(1);
  });

  it("opens on Enter and Space with the panel focus", () => {
    const instance = make();
    instance.part("trigger", { index: 2 })?.on.keydown?.(keydown("Enter"));
    expect(instance.api.openId()).toBe("about");
    instance.api.close();
    instance.part("trigger", { index: 1 })?.on.keydown?.(keydown(" "));
    expect(instance.api.openId()).toBe("pricing");
  });

  it("moves the roving stop with the axis arrows and Home/End", () => {
    const instance = make();
    instance.part("trigger", { index: 0 })?.on.keydown?.(keydown("ArrowRight"));
    let state = instance.get();
    expect(state.tabStop).toBe("pricing");
    expect(state.focusTarget).toBe("pricing");
    expect(state.focusKind).toBe("trigger");
    expect(instance.part("trigger", { index: 1 })?.attrs.tabindex).toBe("0");
    expect(instance.part("trigger", { index: 0 })?.attrs.tabindex).toBe("-1");

    instance.part("trigger", { index: 1 })?.on.keydown?.(keydown("End"));
    expect(instance.get().tabStop).toBe("about");
    instance.part("trigger", { index: 2 })?.on.keydown?.(keydown("Home"));
    expect(instance.get().tabStop).toBe("docs");

    // The perpendicular arrow is the open key for a horizontal bar, not a move.
    instance.api.focusTrigger("docs");
    const own = instance.get().tabStop;
    instance.part("trigger", { index: 0 })?.on.keydown?.(keydown("ArrowUp"));
    expect(instance.get().tabStop).toBe(own);
  });

  it("moves on Up/Down and opens on Right when vertical", () => {
    const instance = make({ orientation: "vertical" });
    instance.part("trigger", { index: 0 })?.on.keydown?.(keydown("ArrowDown"));
    expect(instance.get().tabStop).toBe("pricing");
    instance.part("trigger", { index: 1 })?.on.keydown?.(keydown("ArrowRight"));
    expect(instance.api.openId()).toBe("pricing");
    expect(instance.part("root")?.attrs["data-orientation"]).toBe("vertical");
    expect(instance.part("list")?.attrs["aria-orientation"]).toBe("vertical");
  });

  it("records a pointer focus as the tab stop", () => {
    const instance = make();
    instance.part("trigger", { index: 2 })?.on.focus?.(new FocusEvent("focus"));
    expect(instance.get().tabStop).toBe("about");
    // A focus is not a request to move focus again.
    expect(instance.get().focusToken).toBe(0);
  });

  it("closes on Escape with the trigger focus and on an outside press without it", () => {
    const instance = make();
    instance.api.open("docs");
    instance.api.dismiss("escape");
    expect(instance.api.openId()).toBeUndefined();
    expect(instance.get()).toMatchObject({
      focusKind: "restore",
      focusTarget: "docs",
      focusToken: 1,
    });
    instance.api.open("docs");
    instance.api.dismiss("outside");
    expect(instance.api.openId()).toBeUndefined();
    expect(instance.get().focusKind).toBe("restore");
    // An outside press closes without moving focus, so the token does not move.
    expect(instance.get().focusToken).toBe(1);
  });
});

describe("navigation-menu primitive: ids", () => {
  it("builds button and panel ids from the host id or a seed", () => {
    const host = make({ id: "main" });
    expect(host.api.buttonId("docs")).toBe("main-docs");
    expect(host.api.panelId("docs")).toBe("main-docs-panel");
    expect(host.part("panel", { index: 0 })?.attrs.id).toBe("main-docs-panel");
    expect(host.part("trigger", { index: 0 })?.attrs["aria-controls"]).toBe(
      "main-docs-panel",
    );
    const seeded = make({ idSeed: "R2" });
    expect(seeded.api.buttonId("about")).toBe("bevelo-navigation-menu-R2-about");
  });
});
