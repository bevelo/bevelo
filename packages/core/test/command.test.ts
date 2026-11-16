import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { command, defaultCommandFilter, filterCommandGroups } from "../src/components/command";
import type { CommandGroup } from "../src/components/command";
import { layerRoot } from "../src/platform";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof command>;

const instances: Instance[] = [];

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  layerRoot().replaceChildren();
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof command>[0] = {}): Instance {
  const instance = command(options);
  instances.push(instance);
  return instance;
}

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-part="panel"]');
}

function input(): HTMLInputElement {
  const element = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (!element) {
    throw new Error("the palette rendered no combobox");
  }
  return element;
}

function options(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

function labels(): string[] {
  return options().map((option) => option.textContent ?? "");
}

function active(): HTMLElement | undefined {
  return document.querySelector<HTMLElement>('[role="option"][data-active]') ?? undefined;
}

function activeDescendant(): string | undefined {
  return input().getAttribute("aria-activedescendant") ?? undefined;
}

function groupsOf(): CommandGroup[] {
  return [
    {
      id: "file",
      label: "File",
      items: [
        { id: "new", label: "New file", keywords: ["create", "document"], shortcut: "mod+n" },
        { id: "open", label: "Open file", keywords: ["load"] },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { id: "undo", label: "Undo", keywords: ["revert"] },
        { id: "delete", label: "Delete file", keywords: ["remove"], disabled: true },
      ],
    },
  ];
}

function key(target: EventTarget, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function type(value: string): void {
  const element = input();
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

describe("command filtering", () => {
  it("matches labels and keywords and drops empty groups", () => {
    const matches = filterCommandGroups(groupsOf(), "load");
    expect(matches).toHaveLength(1);
    expect(matches[0]?.group.id).toBe("file");
    expect(matches[0]?.items.map((item) => item.id)).toEqual(["open"]);
  });

  it("matches nothing for an unknown query and everything for an empty one", () => {
    expect(filterCommandGroups(groupsOf(), "zzz")).toEqual([]);
    const all = filterCommandGroups(groupsOf(), "  ");
    expect(all.flatMap((match) => match.items)).toHaveLength(4);
  });

  it("ranks the best match first inside a group", () => {
    const groups: CommandGroup[] = [
      {
        id: "g",
        label: "Group",
        items: [
          { id: "refile", label: "Refile document" },
          { id: "file", label: "File open" },
        ],
      },
    ];
    // "File open" starts with the query while "Refile document" only contains
    // it, so filter.ts' rankItems puts it first although the host listed it
    // second — the row Enter runs should be the row the reader meant.
    expect(filterCommandGroups(groups, "file")[0]?.items.map((item) => item.id)).toEqual([
      "file",
      "refile",
    ]);
  });

  it("matches case-insensitively through a custom filter", () => {
    expect(defaultCommandFilter({ id: "a", label: "Save As" }, "save")).toBe(true);
    const exact = filterCommandGroups(groupsOf(), "OPEN", (item) => item.id === "open");
    expect(exact.flatMap((match) => match.items.map((item) => item.id))).toEqual(["open"]);
  });
});

describe("command rendering", () => {
  it("renders a closed, labelled dialog panel", () => {
    mount();
    flush();
    const element = panel();
    expect(element).not.toBeNull();
    expect(element?.getAttribute("role")).toBe("dialog");
    expect(element?.getAttribute("aria-label")).toBe("Command palette");
    expect(element?.getAttribute("data-state")).toBe("closed");
    expect(element?.hasAttribute("hidden")).toBe(true);
    expect(element?.getAttribute("style")).toContain("position: fixed");
    expect(element?.getAttribute("style")).toContain("translate(-50%, -50%)");
  });

  it("renders the search field as a combobox that controls the listbox", () => {
    mount({ defaultOpen: true });
    flush();
    const field = input();
    expect(field.getAttribute("role")).toBe("combobox");
    expect(field.getAttribute("aria-autocomplete")).toBe("list");
    expect(field.getAttribute("aria-expanded")).toBe("true");
    const listbox = document.getElementById(field.getAttribute("aria-controls") ?? "");
    expect(listbox?.getAttribute("role")).toBe("listbox");
    expect(field.getAttribute("placeholder")).toBe("Type a command…");
  });

  it("groups the options under visible, named group headings", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    const groupElements = [...document.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groupElements).toHaveLength(2);
    expect(groupElements[0]?.getAttribute("data-group")).toBe("file");
    const labelledBy = groupElements[0]?.getAttribute("aria-labelledby") ?? "";
    expect(document.getElementById(labelledBy)?.textContent).toBe("File");
    expect(groupElements[1]?.getAttribute("data-group")).toBe("edit");
  });

  it("renders one option per item with its label and shortcut", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    expect(options()).toHaveLength(4);
    expect(labels()[0]).toContain("New file");
    expect(labels()[0]).toContain("mod+n");
    expect(document.querySelector('[data-part="option-shortcut"]')?.textContent).toBe("mod+n");
  });

  it("marks exactly one option selected, the first enabled one", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    const selected = options().filter((option) => option.getAttribute("aria-selected") === "true");
    expect(selected).toHaveLength(1);
    expect(selected[0]?.getAttribute("data-value")).toBe("new");
    expect(activeDescendant()).toBe(selected[0]?.id);
  });

  it("filters as the user types and drops the empty groups", () => {
    const instance = mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    type("undo");
    expect(labels()).toEqual(["Undo"]);
    expect(instance.api.query()).toBe("undo");
    expect(document.querySelector('[data-group="file"]')).toBeNull();
  });

  it("shows a status empty state when nothing matches", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    type("zzz");
    expect(options()).toHaveLength(0);
    const status = document.querySelector('[role="status"]');
    expect(status?.textContent).toBe("No commands found");
    expect(input().hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("does not render a selected option while closed", () => {
    mount({ groups: groupsOf() });
    flush();
    expect(input().getAttribute("aria-expanded")).toBe("false");
    expect(input().hasAttribute("aria-activedescendant")).toBe(false);
  });
});

describe("command keyboard", () => {
  it("keeps focus in the input and moves the active option with the arrows", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    const field = input();
    expect(document.activeElement).toBe(field);

    key(field, "ArrowDown");
    flush();
    expect(active()?.getAttribute("data-value")).toBe("open");
    expect(document.activeElement).toBe(field);

    key(field, "ArrowDown");
    flush();
    expect(active()?.getAttribute("data-value")).toBe("undo");
  });

  it("skips disabled options while moving", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    key(input(), "End");
    flush();
    // "delete" is the last row but disabled, so End lands on the last enabled one.
    expect(active()?.getAttribute("data-value")).toBe("undo");
    key(input(), "ArrowDown");
    flush();
    expect(active()?.getAttribute("data-value")).toBe("undo");
  });

  it("stops at the first option instead of wrapping", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    key(input(), "ArrowUp");
    flush();
    expect(active()?.getAttribute("data-value")).toBe("new");
    key(input(), "Home");
    flush();
    expect(active()?.getAttribute("data-value")).toBe("new");
  });

  it("runs the active command on Enter and closes", () => {
    const run = vi.fn();
    const onRun = vi.fn();
    const onOpenChange = vi.fn();
    mount({
      defaultOpen: true,
      groups: [
        {
          id: "g",
          label: "Group",
          items: [
            { id: "first", label: "First", run },
            { id: "second", label: "Second" },
          ],
        },
      ],
      onRun,
      onOpenChange,
    });
    flush();
    key(input(), "ArrowDown");
    flush();
    key(input(), "Enter");
    flush();
    expect(onRun).toHaveBeenCalledWith("second");
    expect(run).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false, "run");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
  });

  it("runs an item's own action before reporting it", () => {
    const order: string[] = [];
    mount({
      defaultOpen: true,
      groups: [
        {
          id: "g",
          label: "Group",
          items: [{ id: "one", label: "One", run: () => order.push("item") }],
        },
      ],
      onRun: (id) => order.push("host:" + id),
    });
    flush();
    key(input(), "Enter");
    flush();
    expect(order).toEqual(["item", "host:one"]);
  });

  it("closes on Escape and reports the reason", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, groups: groupsOf(), onOpenChange });
    flush();
    key(input(), "Escape");
    flush();
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(input().getAttribute("aria-expanded")).toBe("false");
  });
});

describe("command dismissal and focus", () => {
  it("closes on an outside press and reports the reason", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, groups: groupsOf(), onOpenChange });
    flush();
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
    );
    flush();
    expect(onOpenChange).toHaveBeenCalledWith(false, "outside-press");
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
  });

  it("leaves a press inside the panel alone", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, groups: groupsOf(), onOpenChange });
    flush();
    options()[0]?.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
    );
    flush();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(panel()?.getAttribute("data-state")).toBe("open");
  });

  it("traps Tab inside the panel and wraps to the first focusable", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    const field = input();
    expect(document.activeElement).toBe(field);

    const event = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    field.dispatchEvent(event);
    flush();
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(field);

    const backward = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    field.dispatchEvent(backward);
    flush();
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(field);
  });

  it("closes on Escape and restores the focus that opened it", () => {
    const before = document.createElement("button");
    document.body.append(before);
    before.focus();
    const onOpenChange = vi.fn();
    const instance = mount({ groups: groupsOf(), onOpenChange });
    flush();

    instance.api.open();
    flush();
    expect(document.activeElement).toBe(input());

    key(input(), "Escape");
    flush();
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    expect(document.activeElement).toBe(before);
  });

  it("opens without a previously focused element and closes cleanly", () => {
    const instance = mount({ groups: groupsOf() });
    flush();
    expect(() => {
      instance.api.open();
      flush();
    }).not.toThrow();
    expect(document.activeElement).toBe(input());
    key(input(), "Escape");
    flush();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("stops closing on outside presses after it has closed", () => {
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, groups: groupsOf(), onOpenChange });
    flush();
    key(input(), "Escape");
    flush();
    onOpenChange.mockClear();
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true }),
    );
    flush();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("command pointer and disabled", () => {
  it("runs a clicked option and closes", () => {
    const onRun = vi.fn();
    const onOpenChange = vi.fn();
    mount({ defaultOpen: true, groups: groupsOf(), onRun, onOpenChange });
    flush();
    const row = options().find((option) => option.getAttribute("data-value") === "undo");
    row?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flush();
    expect(onRun).toHaveBeenCalledWith("undo");
    expect(onOpenChange).toHaveBeenCalledWith(false, "run");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
  });

  it("does not run a disabled option on click", () => {
    const onRun = vi.fn();
    mount({ defaultOpen: true, groups: groupsOf(), onRun });
    flush();
    const row = options().find((option) => option.getAttribute("data-value") === "delete");
    expect(row?.getAttribute("aria-disabled")).toBe("true");
    row?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flush();
    expect(onRun).not.toHaveBeenCalled();
    expect(panel()?.hasAttribute("hidden")).toBe(false);
  });

  it("refuses to run a disabled command through the api", () => {
    const onRun = vi.fn();
    const instance = mount({ groups: groupsOf(), onRun });
    flush();
    expect(instance.api.run("delete")).toBe(false);
    expect(onRun).not.toHaveBeenCalled();
    expect(instance.api.run("undo")).toBe(true);
    expect(onRun).toHaveBeenCalledWith("undo");
  });
});

describe("command state", () => {
  it("reports imperative opens and closes through the api", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ groups: groupsOf(), onOpenChange });
    flush();
    instance.api.open();
    flush();
    expect(onOpenChange).toHaveBeenCalledWith(true, "imperative");
    expect(instance.api.isOpen()).toBe(true);
    expect(document.activeElement).toBe(input());
    instance.api.toggle();
    flush();
    expect(onOpenChange).toHaveBeenCalledWith(false, "imperative");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("lets a controlled open prop win over the machine", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ open: false, groups: groupsOf(), onOpenChange });
    flush();
    expect(instance.api.isOpen()).toBe(false);
    instance.api.open();
    flush();
    expect(onOpenChange).toHaveBeenCalledWith(true, "imperative");
    // The host has not updated its prop, so nothing renders as open yet.
    expect(panel()?.hasAttribute("hidden")).toBe(true);
    instance.update({ open: true, groups: groupsOf(), onOpenChange });
    flush();
    expect(panel()?.hasAttribute("hidden")).toBe(false);
    expect(instance.api.isOpen()).toBe(true);
  });

  it("drives filtering from a controlled query and reports typing", () => {
    const onQueryChange = vi.fn();
    const instance = mount({ defaultOpen: true, query: "open", groups: groupsOf(), onQueryChange });
    flush();
    expect(labels()).toEqual(["Open file"]);
    expect(instance.api.query()).toBe("open");
    type("undo");
    expect(onQueryChange).toHaveBeenCalledWith("undo");
    // The prop still says "open"; the host owns the truth and has not changed it.
    expect(labels()).toEqual(["Open file"]);
  });

  it("reports the open default through the input and clears the query on reopen", () => {
    const instance = mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    type("undo");
    key(input(), "Escape");
    flush();
    instance.api.open();
    flush();
    expect(input().value).toBe("");
    expect(labels()).toHaveLength(4);
  });

  it("removes the portalled panel when disposed", () => {
    const instance = mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    expect(panel()).not.toBeNull();
    instance.dispose();
    flush();
    expect(panel()).toBeNull();
  });

  it("does nothing on Enter when there are no matches", () => {
    const onRun = vi.fn();
    mount({ defaultOpen: true, groups: groupsOf(), onRun });
    flush();
    type("zzz");
    key(input(), "Enter");
    flush();
    expect(onRun).not.toHaveBeenCalled();
    expect(panel()?.hasAttribute("hidden")).toBe(false);
  });

  it("keeps the palette accessible while open", () => {
    mount({ defaultOpen: true, groups: groupsOf() });
    flush();
    const element = panel();
    expect(element?.getAttribute("role")).toBe("dialog");
    expect(element?.getAttribute("aria-label")).toBe("Command palette");
    expect(input().getAttribute("aria-controls")).toBe(
      document.querySelector('[role="listbox"]')?.id,
    );
    const selected = options().filter((option) => option.getAttribute("aria-selected") === "true");
    expect(selected).toHaveLength(1);
    expect(activeDescendant()).toBe(selected[0]?.id);
  });
});
describe("command shortcut registration", () => {
  function registrar() {
    const registered: { keys: string; handler: (event: KeyboardEvent) => void; id?: string }[] = [];
    return {
      registered,
      register(keys: string, handler: (event: KeyboardEvent) => void, options?: { id?: string }) {
        registered.push({ keys, handler, ...(options?.id === undefined ? {} : { id: options.id }) });
        return () => {
          const index = registered.findIndex((entry) => entry.handler === handler);
          if (index !== -1) {
            registered.splice(index, 1);
          }
        };
      },
    };
  }

  it("registers the chord with the host's registry and opens on it", () => {
    const shortcuts = registrar();
    const instance = mount({ shortcuts, openShortcut: "mod+k", groups: [{ id: "g", label: "Commands", items: [{ id: "a", label: "Alpha" }] }] });
    document.body.append(instance.element);
    flush();
    expect(shortcuts.registered).toHaveLength(1);
    expect(shortcuts.registered[0]?.keys).toBe("mod+k");
    expect(panel()?.hidden).toBe(true);
    shortcuts.registered[0]!.handler(new KeyboardEvent("keydown", { key: "k" }));
    flush();
    expect(panel()?.hidden).toBe(false);
  });

  it("registers nothing without a chord or without a registry", () => {
    const shortcuts = registrar();
    const a = mount({ shortcuts, groups: [] });
    document.body.append(a.element);
    flush();
    const b = mount({ openShortcut: "mod+k", groups: [] });
    document.body.append(b.element);
    flush();
    expect(shortcuts.registered).toHaveLength(0);
  });

  it("releases the registration on dispose", () => {
    const shortcuts = registrar();
    const instance = mount({ shortcuts, openShortcut: "mod+k", groups: [] });
    document.body.append(instance.element);
    flush();
    expect(shortcuts.registered).toHaveLength(1);
    instance.dispose();
    expect(shortcuts.registered).toHaveLength(0);
  });

  it("rebinds when the chord changes and not when it does not", () => {
    const shortcuts = registrar();
    const instance = mount({ shortcuts, openShortcut: "mod+k", groups: [] });
    document.body.append(instance.element);
    flush();
    instance.update({ shortcuts, openShortcut: "mod+j", groups: [] });
    flush();
    expect(shortcuts.registered.map((entry) => entry.keys)).toEqual(["mod+j"]);
    instance.update({ shortcuts, openShortcut: "mod+j", groups: [] });
    flush();
    expect(shortcuts.registered).toHaveLength(1);
  });
});
