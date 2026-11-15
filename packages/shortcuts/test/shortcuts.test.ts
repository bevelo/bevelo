import { afterEach, describe, expect, it } from "vite-plus/test";
import { pushLayer } from "@ui-kit/core/platform";
import { createShortcuts, formatShortcut, matchesShortcut } from "../src/index";
import type { Shortcuts, ShortcutPlatform } from "../src/index";

// Every instance and layer is torn down after each test: the layer stack and the
// document listeners are process-wide, so a leaked one changes the next test's
// answer instead of failing on its own.
const cleanups: (() => void)[] = [];
const instances: Shortcuts[] = [];

afterEach(() => {
  for (const shortcuts of instances.splice(0)) {
    shortcuts.dispose();
  }
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  document.body.innerHTML = "";
});

function create(options: { platform?: ShortcutPlatform } = {}): Shortcuts {
  const shortcuts = createShortcuts({ platform: options.platform ?? "mac" });
  instances.push(shortcuts);
  return shortcuts;
}

function key(value: string, init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent("keydown", {
    key: value,
    bubbles: true,
    cancelable: true,
    ...init,
  });
}

/** Dispatches on the document, which is the listener's own target. */
function press(value: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = key(value, init);
  document.dispatchEvent(event);
  return event;
}

/** Dispatches from inside a text field, so the event bubbles through it. */
function type(value: string, target: HTMLElement, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = key(value, init);
  target.dispatchEvent(event);
  return event;
}

function element(tag = "button"): HTMLElement {
  const node = document.createElement(tag);
  document.body.append(node);
  return node;
}

function layer(node: Element): void {
  const pushed = pushLayer(node as HTMLElement, { modal: true });
  cleanups.push(() => pushed.release());
}

describe("formatShortcut", () => {
  it("renders mod+k as Command on a Mac", () => {
    expect(formatShortcut("mod+k", { platform: "mac" })).toBe("⌘K");
  });

  it("renders mod+k as Ctrl elsewhere", () => {
    expect(formatShortcut("mod+k", { platform: "other" })).toBe("Ctrl+K");
  });

  it("keeps the written modifier order and platform labels", () => {
    expect(formatShortcut("shift+alt+p", { platform: "mac" })).toBe("⇧⌥P");
    expect(formatShortcut("shift+alt+p", { platform: "other" })).toBe("Shift+Alt+P");
    expect(formatShortcut("alt+shift+k", { platform: "mac" })).toBe("⌥⇧K");
  });

  it("upper-cases a bare letter and keeps punctuation", () => {
    expect(formatShortcut("k", { platform: "mac" })).toBe("K");
    expect(formatShortcut("mod+,", { platform: "mac" })).toBe("⌘,");
    expect(formatShortcut("mod+/", { platform: "other" })).toBe("Ctrl+/");
  });

  it("names named keys with their own label", () => {
    expect(formatShortcut("escape", { platform: "mac" })).toBe("Esc");
    expect(formatShortcut("escape", { platform: "other" })).toBe("Esc");
    expect(formatShortcut("ctrl+escape", { platform: "other" })).toBe("Ctrl+Esc");
  });

  it("uses glyphs for arrows on a Mac and names elsewhere", () => {
    expect(formatShortcut("mod+arrowup", { platform: "mac" })).toBe("⌘↑");
    expect(formatShortcut("mod+arrowup", { platform: "other" })).toBe("Ctrl+ArrowUp");
  });

  it("renders Space and function keys readably", () => {
    expect(formatShortcut("space", { platform: "mac" })).toBe("Space");
    expect(formatShortcut("f1", { platform: "other" })).toBe("F1");
  });

  it("returns an invalid chord unchanged instead of throwing", () => {
    expect(formatShortcut("", { platform: "mac" })).toBe("");
    expect(formatShortcut("mod", { platform: "mac" })).toBe("mod");
  });
});

describe("matchesShortcut", () => {
  it("matches mod+k with Meta on a Mac", () => {
    expect(matchesShortcut(key("k", { metaKey: true }), "mod+k", "mac")).toBe(true);
  });

  it("refuses Control for mod on a Mac", () => {
    expect(matchesShortcut(key("k", { ctrlKey: true }), "mod+k", "mac")).toBe(false);
  });

  it("matches mod+k with Control elsewhere", () => {
    expect(matchesShortcut(key("k", { ctrlKey: true }), "mod+k", "other")).toBe(true);
    expect(matchesShortcut(key("k", { metaKey: true }), "mod+k", "other")).toBe(false);
  });

  it("demands exactly the written modifiers", () => {
    const withExtraShift = key("k", { metaKey: true, shiftKey: true });
    expect(matchesShortcut(withExtraShift, "mod+k", "mac")).toBe(false);
    expect(matchesShortcut(key("k"), "mod+k", "mac")).toBe(false);
  });

  it("matches a shifted letter by its key", () => {
    expect(matchesShortcut(key("K", { metaKey: true, shiftKey: true }), "mod+shift+k", "mac")).toBe(
      true,
    );
  });

  it("does not match shift+1 when Shift produced a symbol", () => {
    // event.key is "!", not "1": a symbol that needs Shift cannot be a chord,
    // because the chord would have to require Shift and the shifted key at once.
    expect(matchesShortcut(key("!", { shiftKey: true }), "shift+1", "mac")).toBe(false);
  });

  it("matches named keys case-insensitively", () => {
    expect(matchesShortcut(key("Escape"), "escape", "mac")).toBe(true);
    expect(matchesShortcut(key("ArrowUp", { metaKey: true }), "mod+arrowup", "mac")).toBe(true);
  });

  it("matches space and unshifted punctuation", () => {
    expect(matchesShortcut(key(" "), "space", "mac")).toBe(true);
    expect(matchesShortcut(key(",", { metaKey: true }), "mod+,", "mac")).toBe(true);
  });

  it("never matches an invalid chord", () => {
    expect(matchesShortcut(key("k", { metaKey: true }), "", "mac")).toBe(false);
    expect(matchesShortcut(key("k", { metaKey: true }), "k+j", "mac")).toBe(false);
  });
});

describe("createShortcuts dispatch", () => {
  it("runs a registered handler and claims the event", () => {
    const shortcuts = create();
    const seen: KeyboardEvent[] = [];
    shortcuts.register("mod+k", (event) => {
      seen.push(event);
    });
    const event = press("k", { metaKey: true });
    expect(seen).toHaveLength(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it("stops after unregister", () => {
    const shortcuts = create();
    let calls = 0;
    const unregister = shortcuts.register("mod+k", () => {
      calls += 1;
    });
    press("k", { metaKey: true });
    unregister();
    unregister();
    press("k", { metaKey: true });
    expect(calls).toBe(1);
    expect(shortcuts.list()).toHaveLength(0);
  });

  it("dispose removes the listener", () => {
    const shortcuts = createShortcuts({ platform: "mac" });
    let calls = 0;
    shortcuts.register("mod+k", () => {
      calls += 1;
    });
    shortcuts.dispose();
    press("k", { metaKey: true });
    expect(calls).toBe(0);
    expect(shortcuts.list()).toHaveLength(0);
  });

  it("listens on the document supplied as target", () => {
    const other = document.implementation.createHTMLDocument("other");
    const shortcuts = createShortcuts({ target: other, platform: "other" });
    instances.push(shortcuts);
    let calls = 0;
    shortcuts.register("mod+k", () => {
      calls += 1;
    });
    other.dispatchEvent(key("k", { ctrlKey: true }));
    document.dispatchEvent(key("k", { ctrlKey: true }));
    expect(calls).toBe(1);
  });

  it("ignores an event that is already handled", () => {
    const shortcuts = create();
    let calls = 0;
    shortcuts.register("mod+k", () => {
      calls += 1;
    });
    const event = key("k", { metaKey: true });
    event.preventDefault();
    expect(shortcuts.handle(event)).toBe(false);
    expect(calls).toBe(0);
  });

  it("does not claim Escape unless it is registered", () => {
    const shortcuts = create();
    const unhandled = press("Escape");
    expect(unhandled.defaultPrevented).toBe(false);
    let calls = 0;
    shortcuts.register("escape", () => {
      calls += 1;
    });
    expect(press("Escape").defaultPrevented).toBe(true);
    expect(calls).toBe(1);
  });
});

describe("scopes and guards", () => {
  it("runs a scoped shortcut only while its scope is active", () => {
    const shortcuts = create();
    let calls = 0;
    shortcuts.register("mod+k", () => {
      calls += 1;
    }, { scope: "palette" });
    press("k", { metaKey: true });
    expect(calls).toBe(0);
    shortcuts.setScope("palette", true);
    press("k", { metaKey: true });
    expect(calls).toBe(1);
    shortcuts.setScope("palette", false);
    press("k", { metaKey: true });
    expect(calls).toBe(1);
  });

  it("runs an unscoped shortcut regardless of scopes", () => {
    const shortcuts = create();
    let calls = 0;
    shortcuts.register("mod+k", () => {
      calls += 1;
    });
    shortcuts.setScope("other", true);
    press("k", { metaKey: true });
    expect(calls).toBe(1);
  });

  it("lets when veto a shortcut at dispatch time", () => {
    const shortcuts = create();
    let allowed = false;
    let calls = 0;
    shortcuts.register("mod+k", () => {
      calls += 1;
    }, { when: () => allowed });
    expect(shortcuts.handle(key("k", { metaKey: true }))).toBe(false);
    allowed = true;
    expect(shortcuts.handle(key("k", { metaKey: true }))).toBe(true);
    expect(calls).toBe(1);
  });

  it("keeps a plain letter out of a text field", () => {
    const shortcuts = create();
    let calls = 0;
    shortcuts.register("k", () => {
      calls += 1;
    });
    const input = element("input");
    type("k", input);
    expect(calls).toBe(0);
    shortcuts.register("mod+k", () => {
      calls += 1;
    });
    type("k", input, { metaKey: true });
    expect(calls).toBe(1);
  });

  it("keeps a plain letter out of a contenteditable", () => {
    const shortcuts = create();
    let calls = 0;
    shortcuts.register("k", () => {
      calls += 1;
    });
    const editable = element("div");
    editable.setAttribute("contenteditable", "true");
    const child = document.createElement("span");
    editable.append(child);
    type("k", child);
    expect(calls).toBe(0);
  });

  it("pauses an element shortcut under a modal layer and resumes after", () => {
    const shortcuts = create();
    const page = element();
    let calls = 0;
    shortcuts.register("k", () => {
      calls += 1;
    }, { element: page });
    expect(shortcuts.handle(key("k"))).toBe(true);

    const modal = element("dialog");
    const pushed = pushLayer(modal, { modal: true });
    expect(shortcuts.list()[0]?.enabled).toBe(false);
    expect(shortcuts.handle(key("k"))).toBe(false);
    expect(calls).toBe(1);

    pushed.release();
    expect(shortcuts.list()[0]?.enabled).toBe(true);
    expect(shortcuts.handle(key("k"))).toBe(true);
    expect(calls).toBe(2);
  });

  it("keeps a shortcut live when its element is inside the top layer", () => {
    const shortcuts = create();
    const modal = element("dialog");
    const inside = document.createElement("button");
    modal.append(inside);
    layer(modal);
    shortcuts.register("k", () => {
      // The layer's dismissal machinery is not involved; only the top-layer check is.
    }, { element: inside });
    expect(shortcuts.list()[0]?.enabled).toBe(true);
    expect(shortcuts.handle(key("k"))).toBe(true);
  });
});

describe("collisions and repeats", () => {
  it("lets the first registration win on the same chord", () => {
    const shortcuts = create();
    const order: string[] = [];
    shortcuts.register("mod+k", () => {
      order.push("first");
    });
    shortcuts.register("mod+k", () => {
      order.push("second");
    });
    press("k", { metaKey: true });
    expect(order).toEqual(["first"]);
  });

  it("falls through to the next registration when the handler declines", () => {
    const shortcuts = create();
    const order: string[] = [];
    shortcuts.register("mod+k", () => {
      order.push("declined");
      return false;
    });
    shortcuts.register("mod+k", () => {
      order.push("accepted");
    });
    expect(shortcuts.handle(key("k", { metaKey: true }))).toBe(true);
    expect(order).toEqual(["declined", "accepted"]);
  });

  it("ignores auto-repeat so holding a key fires once", () => {
    const shortcuts = create();
    let calls = 0;
    shortcuts.register("mod+k", () => {
      calls += 1;
    });
    press("k", { metaKey: true });
    press("k", { metaKey: true, repeat: true });
    press("k", { metaKey: true, repeat: true });
    expect(calls).toBe(1);
  });
});

describe("introspection", () => {
  it("lists keys, id, description, scope and enabled", () => {
    const shortcuts = create();
    shortcuts.register("mod+k", () => {}, {
      id: "palette.open",
      description: "Open the command palette",
      scope: "palette",
    });
    const entries = shortcuts.list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      keys: "mod+k",
      id: "palette.open",
      description: "Open the command palette",
      scope: "palette",
      enabled: false,
    });
    shortcuts.setScope("palette", true);
    expect(shortcuts.list()[0]?.enabled).toBe(true);
  });

  it("reports only the fields a registration gave", () => {
    const shortcuts = create();
    shortcuts.register("mod+k", () => {});
    expect(shortcuts.list()).toEqual([{ keys: "mod+k", enabled: true }]);
  });

  it("renders aria-keyshortcuts for a registration id per platform", () => {
    const mac = create({ platform: "mac" });
    mac.register("mod+k", () => {}, { id: "palette.open" });
    mac.register("shift+alt+p", () => {}, { id: "print" });
    mac.register("escape", () => {}, { id: "close" });
    expect(mac.keyshortcutsFor("palette.open")).toBe("Meta+K");
    expect(mac.keyshortcutsFor("print")).toBe("Shift+Alt+P");
    expect(mac.keyshortcutsFor("close")).toBe("Escape");
    expect(mac.keyshortcutsFor("missing")).toBeUndefined();

    const other = create({ platform: "other" });
    other.register("mod+k", () => {}, { id: "palette.open" });
    expect(other.keyshortcutsFor("palette.open")).toBe("Control+K");
  });

  it("throws on an invalid chord instead of installing a dead binding", () => {
    const shortcuts = create();
    expect(() => shortcuts.register("", () => {})).toThrow(TypeError);
    expect(() => shortcuts.register("k+j", () => {})).toThrow(TypeError);
    expect(() => shortcuts.register("mod", () => {})).toThrow(TypeError);
  });

  it("refuses to register after dispose", () => {
    const shortcuts = createShortcuts({ platform: "mac" });
    shortcuts.dispose();
    expect(() => shortcuts.register("mod+k", () => {})).toThrow(/dispose/);
  });
});
