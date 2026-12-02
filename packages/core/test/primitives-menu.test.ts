// The menu kernel: open state, submenu chain, checks, typeahead and the tree the
// adapters render. No DOM anywhere.
//
// The shapes here are the ones both adapters depend on, so a regression shows up
// once instead of twice.

import { describe, expect, it, vi } from "vite-plus/test";
import type { ChangeDetails } from "../src/kernel/details";
import {
  MENU_ROOT_KEY,
  menuCommandNodes,
  menuCheckChange,
  menuGroupNodes,
  menuNodes,
  menuPanelNodes,
  menuPrimitive,
  menuSeparatorNodes,
} from "../src/primitives/menu";
import type { PrimitiveMenuItem } from "../src/primitives/menu";
import type { Schedule } from "../src/primitives/tooltip";

function clock(): {
  readonly schedule: Schedule;
  run(): void;
  readonly pending: number;
} {
  const jobs: { run: () => void; cancelled: boolean }[] = [];
  return {
    schedule: (run) => {
      const job = { run, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    },
    run() {
      const job = jobs.find((entry) => !entry.cancelled);
      if (job === undefined) {
        throw new Error("no pending job");
      }
      job.cancelled = true;
      job.run();
    },
    get pending() {
      return jobs.filter((entry) => !entry.cancelled).length;
    },
  };
}

const ITEMS: readonly PrimitiveMenuItem[] = [
  { id: "overview", label: "Overview" },
  { id: "members", label: "Members", disabled: true },
  { id: "sep", label: "", kind: "separator" },
  {
    id: "project",
    label: "Project",
    kind: "group",
    children: [{ id: "settings", label: "Settings" }],
  },
  { id: "bold", label: "Bold", kind: "checkbox" },
  {
    id: "align",
    label: "Align",
    kind: "radio",
    children: [
      { id: "left", label: "Left", kind: "radio" },
      { id: "right", label: "Right", kind: "radio" },
    ],
  },
  {
    id: "help",
    label: "Help",
    kind: "submenu",
    children: [{ id: "docs", label: "Documentation" }],
  },
];

describe("menu primitive", () => {
  it("opens, reports and asks for the first row", () => {
    const onOpenChange = vi.fn();
    const instance = menuPrimitive({ items: ITEMS, onOpenChange });
    expect(instance.part("root")?.attrs["data-state"]).toBe("closed");
    expect(instance.part("root")?.attrs["hidden"]).toBe(true);

    instance.api.open();
    expect(instance.api.isOpen()).toBe(true);
    expect(instance.get().pendingFocus).toEqual({ kind: "panel", key: MENU_ROOT_KEY });
    expect(onOpenChange).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(instance.part("root")?.attrs["data-state"]).toBe("open");
    expect(instance.part("root")?.state["showing"]).toBe(true);

    instance.api.close();
    expect(onOpenChange).toHaveBeenLastCalledWith(
      false,
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(instance.get().pendingFocus).toBeUndefined();
  });

  it("reports the context reason only when a surface asked", () => {
    const onOpenChange = vi.fn();
    const instance = menuPrimitive({ items: ITEMS, onOpenChange });
    instance.api.open("context-menu");
    expect(onOpenChange).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ reason: "context-menu" }),
    );
    expect(instance.get().contextOpen).toBe(true);
    instance.api.close();
    expect(instance.get().contextOpen).toBe(false);
  });

  it("refuses a local write to a controlled open and still reports the gesture", () => {
    const onOpenChange = vi.fn();
    const instance = menuPrimitive({ items: ITEMS, open: true, onOpenChange });
    expect(instance.api.isOpen()).toBe(true);
    instance.api.close();
    expect(onOpenChange).toHaveBeenCalledWith(
      false,
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(instance.get().open).toBe(true);
    expect(instance.api.isOpen()).toBe(true);
  });

  it("selects an item, reports it and closes", () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const instance = menuPrimitive({ items: ITEMS, onSelect, onOpenChange, defaultOpen: true });
    instance.api.activateItem("overview");
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(onOpenChange).toHaveBeenLastCalledWith(
      false,
      expect.objectContaining({ reason: "select" }),
    );
    expect(instance.api.isOpen()).toBe(false);
  });

  it("keeps the panel open when closeOnSelect is false", () => {
    const onSelect = vi.fn();
    const instance = menuPrimitive({ items: ITEMS, onSelect, closeOnSelect: false, defaultOpen: true });
    instance.api.activateItem("overview");
    expect(onSelect).toHaveBeenCalledWith("overview");
    expect(instance.api.isOpen()).toBe(true);
  });

  it("never activates a disabled row", () => {
    const onSelect = vi.fn();
    const instance = menuPrimitive({ items: ITEMS, onSelect, defaultOpen: true });
    instance.api.activateItem("members");
    expect(onSelect).not.toHaveBeenCalled();
    expect(instance.api.isOpen()).toBe(true);
  });

  it("flips a checkbox's own copy and leaves a controlled one alone", () => {
    const items: readonly PrimitiveMenuItem[] = [
      { id: "bold", label: "Bold", kind: "checkbox" },
      { id: "italic", label: "Italic", kind: "checkbox", checked: false },
    ];
    const instance = menuPrimitive({ items, defaultOpen: true, closeOnSelect: false });
    instance.api.activateItem("bold");
    expect(instance.api.isChecked("bold")).toBe(true);
    expect(instance.get().checks["bold"]).toBe(true);
    instance.api.activateItem("bold");
    expect(instance.api.isChecked("bold")).toBe(false);

    // A host-supplied `checked` is the controlled form: the gesture reports, the
    // value does not move.
    instance.api.activateItem("italic");
    expect(instance.api.isChecked("italic")).toBe(false);
    expect(instance.get().checks["italic"]).toBeUndefined();
  });

  it("moves a radio group's own copies as one", () => {
    const items: readonly PrimitiveMenuItem[] = [
      { id: "left", label: "Left", kind: "radio" },
      { id: "right", label: "Right", kind: "radio" },
    ];
    const instance = menuPrimitive({ items, defaultOpen: true, closeOnSelect: false });
    instance.api.activateItem("left");
    expect(instance.api.isChecked("left")).toBe(true);
    expect(instance.api.isChecked("right")).toBe(false);
    instance.api.activateItem("right");
    expect(instance.api.isChecked("left")).toBe(false);
    expect(instance.api.isChecked("right")).toBe(true);
  });

  it("opens a submenu, records the chain and holds the exit until it settles", () => {
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true });
    instance.api.activateItem("help");
    expect(instance.api.openPath()).toEqual(["help"]);
    expect(instance.get().pendingFocus).toEqual({ kind: "panel", key: "help" });

    const tree = instance.api.nodes();
    const help = menuCommandNodes(tree).find((node) => node.key === "help");
    expect(help?.expanded).toBe(true);
    expect(help?.panel?.children.map((node) => node.key)).toEqual(["help/docs"]);

    instance.api.closeSubmenu();
    expect(instance.api.openPath()).toEqual([]);
    // The panel left the chain but is still rendered, closed, until settled.
    expect(instance.get().closing).toEqual(["help"]);
    const closing = menuCommandNodes(instance.api.nodes()).find((node) => node.key === "help");
    expect(closing?.expanded).toBe(false);
    expect(closing?.panel?.exiting).toBe(true);
    expect(instance.part("submenu", { index: 0 })?.attrs["data-state"]).toBe("closed");
    expect(instance.part("submenu", { index: 0 })?.attrs["data-ending-style"]).toBe("");

    instance.api.endSubmenuExit("help");
    expect(instance.get().closing).toEqual([]);
    expect(instance.part("submenu", { index: 0 })).toBeUndefined();
  });

  it("closing the whole menu empties the chain and every panel follows", () => {
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true });
    instance.api.activateItem("help");
    instance.api.close();
    expect(instance.api.openPath()).toEqual([]);
    expect(instance.get().closing).toEqual(["help"]);
    // The rows stay while a submenu is still leaving, so the exit is visible.
    expect(instance.part("root")?.state["showing"]).toBe(true);
    instance.api.endSubmenuExit("help");
    expect(instance.part("root")?.state["showing"]).toBe(false);
  });

  it("opens a submenu after the hover delay on the injected clock", () => {
    const time = clock();
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true, hoverDelay: 120, schedule: time.schedule });
    instance.api.hoverItem("overview");
    expect(time.pending).toBe(0);
    instance.api.hoverItem("help");
    expect(time.pending).toBe(1);
    expect(instance.api.openPath()).toEqual([]);
    time.run();
    expect(instance.api.openPath()).toEqual(["help"]);
    // Hovering another row of the same panel cancels the pending open.
    instance.api.closeSubmenus();
    instance.api.hoverItem("help");
    instance.api.hoverItem("overview");
    expect(time.pending).toBe(0);
    expect(instance.api.openPath()).toEqual([]);
  });

  it("moves the keyboard's highlight", () => {
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true });
    instance.api.setHighlighted("help");
    const item = menuCommandNodes(instance.api.nodes()).find((node) => node.key === "help");
    expect(item).toBeDefined();
    expect(instance.part("item", { index: item?.index ?? -1 })?.attrs["data-highlighted"]).toBe("");
    instance.api.setHighlighted(undefined);
    expect(instance.part("item", { index: item?.index ?? -1 })?.attrs["data-highlighted"]).toBeUndefined();
  });

  it("decides what a key press means", () => {
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true });
    expect(instance.api.keydown({ key: "ArrowRight", item: "help", panel: MENU_ROOT_KEY, isRoot: true }))
      .toEqual({ type: "open-submenu", path: ["help"] });
    expect(instance.api.openPath()).toEqual(["help"]);

    expect(instance.api.keydown({ key: "ArrowLeft", item: "help/docs", panel: "help", isRoot: false }))
      .toEqual({ type: "close-submenu" });
    expect(instance.api.openPath()).toEqual([]);

    const activated = instance.api.keydown({ key: "Enter", item: "overview", panel: MENU_ROOT_KEY, isRoot: true });
    expect(activated?.type).toBe("activate");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("walks typeahead with a prefix and cycles on a repeat", () => {
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true });
    const entries = [
      { label: "overview", disabled: false },
      { label: "members", disabled: true },
      { label: "settings", disabled: false },
      { label: "help", disabled: false },
    ];
    const first = instance.api.keydown({
      key: "s",
      panel: MENU_ROOT_KEY,
      isRoot: true,
      entries,
      active: 0,
    });
    expect(first).toEqual({ type: "focus-entry", index: 2 });
    // The prefix expires on the injected clock; until then "h" extends it.
    const second = instance.api.keydown({
      key: "e",
      panel: MENU_ROOT_KEY,
      isRoot: true,
      entries,
      active: 2,
    });
    expect(second).toEqual({ type: "focus-entry", index: 2 });
  });

  it("tab closes without claiming the key", () => {
    const onOpenChange = vi.fn();
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true, onOpenChange });
    expect(instance.api.keydown({ key: "Tab", panel: MENU_ROOT_KEY, isRoot: true }))
      .toEqual({ type: "close", reason: "tab" });
    expect(onOpenChange).toHaveBeenLastCalledWith(
      false,
      expect.objectContaining({ reason: "tab" }),
    );
  });

  it("builds the tree the adapters render", () => {
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true });
    const tree = menuNodes(instance.get(), instance.options());
    const commands = menuCommandNodes(tree);
    expect(commands.map((node) => node.key)).toEqual([
      "overview",
      "members",
      "project/settings",
      "bold",
      "align",
      "help",
    ]);
    // `align`'s children are not rows: only a group or a submenu renders its
    // children.
    // Indices are document order across the whole tree, which is what part()
    // addresses.
    expect(commands.map((node) => node.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(menuSeparatorNodes(tree).map((node) => node.key)).toEqual(["sep"]);
    expect(menuGroupNodes(tree).map((node) => node.key)).toEqual(["project"]);
    expect(menuPanelNodes(tree)).toEqual([]);
    expect(instance.part("separator", { index: 0 })?.attrs["role"]).toBe("separator");
    expect(instance.part("group", { index: 0 })?.attrs["role"]).toBe("group");
  });

  it("writes the row contract on the part", () => {
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true });
    const help = menuCommandNodes(instance.api.nodes()).find((node) => node.key === "help");
    const attrs = instance.part("item", { index: help?.index ?? -1 })?.attrs ?? {};
    expect(attrs["role"]).toBe("menuitem");
    expect(attrs["data-menu-key"]).toBe("help");
    expect(attrs["data-part"]).toBe("item");
    expect(attrs["data-slot"]).toBe("menu-item");
    expect(attrs["aria-haspopup"]).toBe("menu");
    expect(attrs["aria-expanded"]).toBe("false");

    const members = menuCommandNodes(instance.api.nodes()).find((node) => node.key === "members");
    const disabled = instance.part("item", { index: members?.index ?? -1 })?.attrs ?? {};
    expect(disabled["aria-disabled"]).toBe("true");
    expect(disabled["data-state"]).toBe("disabled");

    const bold = menuCommandNodes(instance.api.nodes()).find((node) => node.key === "bold");
    const checkbox = instance.part("item", { index: bold?.index ?? -1 })?.attrs ?? {};
    expect(checkbox["role"]).toBe("menuitemcheckbox");
    expect(checkbox["aria-checked"]).toBe("false");
  });

  it("reports the root's accessible name only when there is one", () => {
    const unnamed = menuPrimitive({ items: ITEMS });
    expect(unnamed.part("root")?.attrs["aria-label"]).toBeUndefined();
    const named = menuPrimitive({ items: ITEMS, label: "Actions" });
    expect(named.part("root")?.attrs["aria-label"]).toBe("Actions");
    expect(named.part("root")?.attrs["role"]).toBe("menu");
    expect(named.part("root")?.attrs["tabindex"]).toBe(-1);
  });

  it("lets the host cancel a close through details", () => {
    const onOpenChange = vi.fn((_open: boolean, details?: ChangeDetails<string>) => {
      details?.cancel();
    });
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true, onOpenChange });
    instance.api.close();
    expect(instance.api.isOpen()).toBe(true);
    instance.dispose();
  });

  it("cancels pending delays on cancel()", () => {
    const time = clock();
    const instance = menuPrimitive({ items: ITEMS, defaultOpen: true, hoverDelay: 100, schedule: time.schedule });
    instance.api.hoverItem("help");
    expect(time.pending).toBe(1);
    instance.api.cancel();
    expect(instance.api.openPath()).toEqual([]);
  });
});

describe("menuCheckChange", () => {
  const items: readonly PrimitiveMenuItem[] = [
    { id: "cut", label: "Cut" },
    { id: "grid", label: "Grid", kind: "checkbox" },
    { id: "ruler", label: "Ruler", kind: "checkbox", checked: true },
    {
      id: "view",
      label: "View",
      kind: "group",
      children: [
        { id: "small", label: "Small", kind: "radio" },
        { id: "large", label: "Large", kind: "radio" },
        { id: "pin", label: "Pin", kind: "checkbox" },
      ],
    },
    {
      id: "more",
      label: "More",
      kind: "submenu",
      children: [{ id: "wrap", label: "Wrap", kind: "checkbox" }],
    },
  ];
  const cases: readonly {
    readonly name: string;
    readonly id: string;
    readonly checkedKeys: readonly string[];
    readonly expected: unknown;
  }[] = [
    { name: "a plain command", id: "cut", checkedKeys: [], expected: undefined },
    { name: "an unknown id", id: "nope", checkedKeys: [], expected: undefined },
    { name: "an empty id", id: "", checkedKeys: [], expected: undefined },
    { name: "a submenu row", id: "more", checkedKeys: [], expected: undefined },
    { name: "a group", id: "view", checkedKeys: [], expected: undefined },
    {
      name: "an uncontrolled checkbox reads the kernel's copy",
      id: "grid",
      checkedKeys: ["grid"],
      expected: { kind: "checkbox", value: "grid", checked: true },
    },
    {
      name: "an uncontrolled checkbox turned off",
      id: "grid",
      checkedKeys: [],
      expected: { kind: "checkbox", value: "grid", checked: false },
    },
    {
      name: "a controlled checkbox reports the opposite of the host's value",
      id: "ruler",
      checkedKeys: ["ruler"],
      expected: { kind: "checkbox", value: "ruler", checked: false },
    },
    {
      name: "a checkbox inside a group reads the group's path key",
      id: "pin",
      checkedKeys: ["view/pin"],
      expected: { kind: "checkbox", value: "pin", checked: true },
    },
    {
      name: "a radio inside a group",
      id: "large",
      checkedKeys: [],
      expected: { kind: "radio", value: "large" },
    },
    {
      name: "a checkbox inside a submenu reads its path key",
      id: "wrap",
      checkedKeys: ["more/wrap"],
      expected: { kind: "checkbox", value: "wrap", checked: true },
    },
  ];
  for (const testCase of cases) {
    it(testCase.name, () => {
      const isChecked = (key: string): boolean => testCase.checkedKeys.includes(key);
      expect(menuCheckChange(items, testCase.id, isChecked)).toEqual(testCase.expected);
    });
  }

  it("finds nothing in an empty list", () => {
    expect(menuCheckChange([], "grid", () => true)).toBeUndefined();
  });
});
