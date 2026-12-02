// The mention menu's primitive: the derivation, the active row, the dismissal
// offset and the insertion, with no element of its own.
//
// These tests run the same paths the wrapper tests run, one layer down: a field
// reports text and caret, and the primitive decides open, rows and highlight.
// The view-based component's own suite (./mention-menu.test.ts) still covers the
// DOM rendering of the legacy implementation.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { mentionMenuPrimitive } from "../src/primitives/mention-menu";
import type { MentionItem } from "../src/primitives/mention-menu";

type Instance = ReturnType<typeof mentionMenuPrimitive>;

const people: MentionItem[] = [
  { id: "hollis", label: "Hollis Grant", description: "@hollis" },
  { id: "ines", label: "Ines Moreau", description: "@ines", keywords: ["designer"] },
  { id: "kofi", label: "Kofi Mensah", description: "@kofi", icon: { tag: "svg", attrs: {} } },
  { id: "tomasz", label: "Tomasz Wojcik", description: "@tomasz", disabled: true },
];

let instances: Instance[] = [];

function make(options: Parameters<typeof mentionMenuPrimitive>[0] = {}): Instance {
  const instance = mentionMenuPrimitive({ items: people, label: "Message", ...options });
  instances.push(instance);
  return instance;
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
});

const keys = (event: KeyboardEvent): KeyboardEvent => event;
const key = (name: string): KeyboardEvent =>
  keys(new KeyboardEvent("keydown", { key: name, cancelable: true }));

describe("mention-menu primitive: deriving the match", () => {
  it("starts closed with the default text", () => {
    const instance = make({ defaultText: "@an" });
    expect(instance.get().text).toBe("@an");
    expect(instance.api.isOpen()).toBe(false);
    const root = instance.part("root");
    expect(root?.tag).toBe("div");
    expect(root?.attrs["data-state"]).toBe("closed");
    expect(root?.attrs["data-trigger"]).toBe("@");
    expect(instance.part("panel")).toBeUndefined();
  });

  it("opens when the trigger is typed at a word boundary", () => {
    const onOpenChange = vi.fn();
    const instance = make({ onOpenChange });
    instance.api.typeText("@", 1);
    expect(instance.api.isOpen()).toBe(true);
    expect(instance.api.activeItem()).toBe("hollis");
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    const input = instance.part("input");
    expect(input?.attrs["aria-expanded"]).toBe("true");
    expect(input?.attrs["aria-controls"]).toBe(instance.api.listboxId());
    expect(input?.attrs["aria-activedescendant"]).toBe(
      instance.api.optionId(0),
    );
    expect(instance.part("panel")?.attrs["role"]).toBe("listbox");
    expect(instance.part("panel")?.attrs["aria-label"]).toBe("Message suggestions");
  });

  it("does not open for a trigger typed mid-word", () => {
    const instance = make();
    instance.api.typeText("hi@there", 8);
    expect(instance.api.isOpen()).toBe(false);
  });

  it("filters as the query grows and keeps the host array position in the id", () => {
    const instance = make();
    instance.api.typeText("@m", 2);
    expect(instance.api.visible().map((entry) => entry.option.value)).toEqual([
      "ines",
      "kofi",
      "tomasz",
    ]);
    // Kofi is host index 2, Ines 1: the id is the array position, not the
    // visible order.
    expect(instance.part("item", { index: 0 })?.attrs.id).toBe(instance.api.optionId(1));
    expect(instance.part("item", { index: 1 })?.attrs.id).toBe(instance.api.optionId(2));
    expect(instance.part("list")?.attrs["data-count"]).toBe(3);
  });

  it("closes when the caret leaves the word, and on an empty derivation", () => {
    const instance = make();
    instance.api.typeText("hi @ho", 6);
    expect(instance.api.isOpen()).toBe(true);
    instance.api.syncCaret("hi @ho", 1);
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.part("panel")).toBeUndefined();
  });

  it("moves the highlight with the arrows and stops at the last enabled row", () => {
    const instance = make();
    instance.api.typeText("@", 1);
    instance.api.moveActive(1);
    expect(instance.api.activeItem()).toBe("ines");
    instance.api.moveActive(-1);
    instance.api.moveActive(-1);
    expect(instance.api.activeItem()).toBe("hollis");
    instance.api.moveActive(1);
    instance.api.moveActive(1);
    instance.api.moveActive(1);
    // Tomasz is disabled, so the last reachable row is Kofi.
    expect(instance.api.activeItem()).toBe("kofi");
  });

  it("claims the list keys only while open", () => {
    const instance = make();
    const closed = key("ArrowDown");
    instance.part("input")?.on.keydown?.(closed);
    expect(closed.defaultPrevented).toBe(false);
    instance.api.typeText("@", 1);
    const open = key("ArrowDown");
    instance.part("input")?.on.keydown?.(open);
    expect(open.defaultPrevented).toBe(true);
    expect(instance.api.activeItem()).toBe("ines");
  });
});

describe("mention-menu primitive: choosing and dismissing", () => {
  it("replaces the range, reports the selection and asks for the write", () => {
    const onSelect = vi.fn();
    const onTextChange = vi.fn();
    const onOpenChange = vi.fn();
    const instance = make({ onSelect, onTextChange, onOpenChange });
    instance.api.typeText("hi @h", 5);
    instance.api.moveActive(1);
    instance.api.moveActive(1);
    instance.api.choose("kofi");
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(onTextChange).toHaveBeenLastCalledWith("hi @Kofi Mensah ");
    expect(onSelect).toHaveBeenCalledTimes(1);
    const selection = onSelect.mock.calls[0]?.[0] as {
      item: MentionItem;
      text: string;
      range: { start: number; end: number };
      caret: number;
    };
    expect(selection.item.id).toBe("kofi");
    expect(selection.text).toBe("hi @Kofi Mensah ");
    expect(selection.range).toEqual({ start: 3, end: 5 });
    expect(selection.caret).toBe(16);
    const state = instance.get();
    expect(state.text).toBe("hi @Kofi Mensah ");
    expect(state.caret).toBe(16);
    expect(state.commitToken).toBe(1);
    expect(state.focusToken).toBe(1);
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.part("panel")).toBeUndefined();
  });

  it("does not choose a disabled row", () => {
    const onSelect = vi.fn();
    const instance = make({ onSelect });
    instance.api.typeText("@tomasz", 7);
    instance.api.choose("tomasz");
    expect(onSelect).not.toHaveBeenCalled();
    expect(instance.api.isOpen()).toBe(true);
  });

  it("uses the host's insertion", () => {
    const onSelect = vi.fn();
    const instance = make({
      onSelect,
      insert: (item, match) => match.trigger + item.id + " ",
    });
    instance.api.typeText("@h", 2);
    instance.api.choose("hollis");
    expect(onSelect.mock.calls[0]?.[0]).toMatchObject({ text: "@hollis " });
  });

  it("stays closed while the dismissed word is typed on, and reopens after it is deleted", () => {
    const instance = make();
    instance.api.typeText("@h", 2);
    const escape = key("Escape");
    instance.part("input")?.on.keydown?.(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.get().dismissed).toBe(0);
    instance.api.typeText("@ho", 3);
    expect(instance.api.isOpen()).toBe(false);
    instance.api.typeText("", 0);
    instance.api.typeText("@k", 2);
    expect(instance.api.isOpen()).toBe(true);
  });

  it("closes without dismissing, which is what an outside press or a blur does", () => {
    const instance = make();
    instance.api.typeText("@h", 2);
    instance.api.close();
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.get().dismissed).toBeNull();
    instance.api.typeText("@ho", 3);
    expect(instance.api.isOpen()).toBe(true);
  });
});

describe("mention-menu primitive: controlled text and disabled", () => {
  it("applies a host text without reporting it as a user edit", () => {
    const onTextChange = vi.fn();
    const instance = make({ text: "@an", onTextChange });
    expect(instance.get().text).toBe("@an");
    instance.api.typeText("@anno", 5);
    expect(onTextChange).toHaveBeenLastCalledWith("@anno");
    instance.api.hostText("cleared", 7);
    expect(onTextChange).toHaveBeenCalledTimes(1);
    expect(instance.get().text).toBe("cleared");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("refuses to type or choose while disabled and closes when disabled", () => {
    const onOpenChange = vi.fn();
    const instance = make({ onOpenChange });
    instance.api.typeText("@", 1);
    expect(instance.api.isOpen()).toBe(true);
    instance.update({ items: people, disabled: true });
    expect(instance.api.isOpen()).toBe(false);
    instance.api.syncDisabled();
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    instance.api.typeText("@h", 2);
    expect(instance.api.isOpen()).toBe(false);
    expect(instance.part("panel")).toBeUndefined();
    expect(instance.part("root")?.attrs["data-disabled"]).toBe("");
  });
});

describe("mention-menu primitive: rows, groups and regions", () => {
  it("renders groups, the rule between them and the row parts", () => {
    const instance = make({
      items: [
        { id: "a", label: "Alpha", group: "Letters", description: "@a" },
        { id: "b", label: "Beta", group: "Letters" },
        { id: "c", label: "Gamma", group: "Other" },
      ],
    });
    instance.api.typeText("@", 1);
    const sections = instance.api.sections();
    expect(sections).toHaveLength(2);
    expect(sections[0]?.group).toBe("Letters");
    expect(instance.part("group", { index: 0 })?.attrs).toMatchObject({
      role: "group",
      "aria-label": "Letters",
    });
    expect(instance.part("group-label", { index: 0 })?.attrs["aria-hidden"]).toBe("true");
    expect(instance.part("separator", { index: 0 })).toBeUndefined();
    expect(instance.part("separator", { index: 1 })?.attrs.role).toBe("none");
    expect(instance.part("icon", { index: 0 })).toBeUndefined();
    expect(instance.part("hint", { index: 0 })?.attrs["data-slot"]).toBe(
      "trigger-menu-hint",
    );
  });

  it("shows the status region and the empty row", () => {
    const instance = make({ status: "Loading people" });
    instance.api.typeText("@", 1);
    const status = instance.part("status");
    expect(status?.attrs.role).toBe("status");
    expect(status?.state).toEqual({ text: "Loading people" });
    expect(instance.part("empty")).toBeUndefined();
    instance.api.typeText("@zzz", 4);
    expect(instance.api.visible()).toHaveLength(0);
    expect(instance.part("empty")?.state).toEqual({ text: "No matches" });
  });

  it("generates an id and honours a host id and a seed", () => {
    const host = make({ id: "message" });
    expect(host.api.instanceId()).toBe("message");
    expect(host.api.listboxId()).toBe("message-listbox");
    expect(host.api.optionId(2)).toBe("message-option-2");
    const seeded = make({ idSeed: "R1" });
    expect(seeded.api.instanceId()).toBe("bevelo-mention-menu-R1");
  });
});
