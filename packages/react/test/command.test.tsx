// The command palette on the headless path: the primitive owns the open graph,
// the query and the filtered tree; React owns every element. These tests pin the
// markup the view-based component produced and the layer behaviours the adapter
// supplies — the portal, outside-press dismissal, the focus trap, focus restore
// and the host's shortcut registry.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { layerRoot } from "@ui-kit/core";
import type { CommandGroup, ShortcutRegistrar } from "@ui-kit/core";
import { Command, createCommandController } from "../src/command";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  layerRoot().replaceChildren();
});

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-part="panel"]');
}

function input(): HTMLInputElement {
  const element = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (element === null) {
    throw new Error("the palette rendered no combobox");
  }
  return element;
}

function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

function labels(): string[] {
  return rows().map((row) => row.textContent ?? "");
}

function pressKey(target: EventTarget, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function type(value: string): void {
  act(() => {
    input().value = value;
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function groupsOf(): CommandGroup[] {
  return [
    {
      id: "file",
      label: "File",
      items: [
        { id: "new", label: "New file", shortcut: "mod+n" },
        { id: "open", label: "Open file", keywords: ["load"] },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { id: "undo", label: "Undo", keywords: ["revert"] },
        { id: "delete", label: "Delete file", disabled: true },
      ],
    },
  ];
}

describe("Command: rendering", () => {
  it("portals a closed, labelled dialog into the layer root", () => {
    const view = render(<Command groups={groupsOf()} />);
    const element = panel();
    expect(element).not.toBeNull();
    expect(element?.getAttribute("role")).toBe("dialog");
    expect(element?.getAttribute("aria-label")).toBe("Command palette");
    expect(element?.getAttribute("data-state")).toBe("closed");
    expect(element?.hasAttribute("hidden")).toBe(true);
    expect(element?.getAttribute("style")).toContain("position: fixed");
    expect(element?.getAttribute("style")).toContain("translate(-50%, -50%)");
    // Portalled, not left in the host's tree.
    expect(view.container.contains(element)).toBe(false);
    expect(layerRoot().contains(element)).toBe(true);
    view.unmount();
    expect(panel()).toBeNull();
  });

  it("renders the search field as a combobox that controls the listbox", () => {
    const view = render(<Command defaultOpen groups={groupsOf()} />);
    const field = input();
    expect(field.getAttribute("role")).toBe("combobox");
    expect(field.getAttribute("aria-autocomplete")).toBe("list");
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(field.getAttribute("placeholder")).toBe("Type a command…");
    const listbox = document.getElementById(field.getAttribute("aria-controls") ?? "");
    expect(listbox?.getAttribute("role")).toBe("listbox");
    expect(listbox?.getAttribute("aria-label")).toBe("Command palette results");
    view.unmount();
  });

  it("groups the options under visible, named headings", () => {
    const view = render(<Command defaultOpen groups={groupsOf()} />);
    const sections = [...document.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(sections).toHaveLength(2);
    expect(sections[0]?.getAttribute("data-group")).toBe("file");
    const labelledBy = sections[0]?.getAttribute("aria-labelledby") ?? "";
    expect(document.getElementById(labelledBy)?.textContent).toBe("File");
    expect(document.getElementById(labelledBy)?.getAttribute("data-part")).toBe("group-label");
    expect(sections[1]?.getAttribute("data-group")).toBe("edit");
    view.unmount();
  });

  it("renders one option per item with its label and shortcut", () => {
    const view = render(<Command defaultOpen groups={groupsOf()} />);
    expect(rows()).toHaveLength(4);
    expect(labels()[0]).toContain("New file");
    expect(labels()[0]).toContain("mod+n");
    expect(document.querySelector('[data-part="option-shortcut"]')?.textContent).toBe("mod+n");
    expect(document.querySelector('[data-slot="command-item-text"]')?.textContent).toBe("New file");
    view.unmount();
  });

  it("marks exactly one option selected, the first enabled one, and focuses the field", () => {
    const view = render(<Command defaultOpen groups={groupsOf()} />);
    const selected = rows().filter((row) => row.getAttribute("aria-selected") === "true");
    expect(selected).toHaveLength(1);
    expect(selected[0]?.getAttribute("data-value")).toBe("new");
    expect(input().getAttribute("aria-activedescendant")).toBe(selected[0]?.id);
    expect(document.activeElement).toBe(input());
    view.unmount();
  });

  it("renders the status count and the empty state", () => {
    const view = render(<Command defaultOpen groups={groupsOf()} />);
    const status = document.querySelector('[data-part="status"]');
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("4 commands");
    expect(document.querySelector('[data-part="empty"]')).toBeNull();
    type("zzz");
    expect(rows()).toHaveLength(0);
    expect(document.querySelector('[data-part="empty"]')?.textContent).toBe("No commands found");
    expect(document.querySelector('[data-part="status"]')?.getAttribute("role")).toBeNull();
    view.unmount();
  });

  it("places the host's own parts after the rows in the panel", () => {
    const view = render(
      <Command defaultOpen groups={groupsOf()}>
        <span data-own="footer">footer</span>
      </Command>,
    );
    const body = panel()?.querySelector('[data-slot="panel-content"]');
    expect(body?.textContent).toBe("footer");
    expect(body?.getAttribute("style")).toContain("display: contents");
    // Last child of the panel, after the list.
    expect(panel()?.lastElementChild).toBe(body);
    view.unmount();
  });
});

describe("Command: interaction", () => {
  it("filters as the user types and drops the empty groups", () => {
    const view = render(<Command defaultOpen groups={groupsOf()} />);
    type("undo");
    expect(labels()).toEqual(["Undo"]);
    expect(document.querySelector('[data-group="file"]')).toBeNull();
    expect(document.activeElement).toBe(input());
    view.unmount();
  });

  it("runs the active command on Enter and closes with the run reason", () => {
    const run = vi.fn();
    const onRun = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <Command
        defaultOpen
        groups={[{ id: "g", label: "Group", items: [{ id: "one", label: "One", run }] }]}
        onRun={onRun}
        onOpenChange={onOpenChange}
      />,
    );
    pressKey(input(), "Enter");
    expect(run).toHaveBeenCalledTimes(1);
    expect(onRun).toHaveBeenCalledWith("one");
    expect(onOpenChange).toHaveBeenCalledWith(false, "run");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("runs a clicked option and closes", () => {
    const onRun = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <Command defaultOpen groups={groupsOf()} onRun={onRun} onOpenChange={onOpenChange} />,
    );
    act(() => rows().find((row) => row.getAttribute("data-value") === "undo")?.click());
    expect(onRun).toHaveBeenCalledWith("undo");
    expect(onOpenChange).toHaveBeenCalledWith(false, "run");
    view.unmount();
  });

  it("does not run a disabled option", () => {
    const onRun = vi.fn();
    const view = render(<Command defaultOpen groups={groupsOf()} onRun={onRun} />);
    act(() => rows().find((row) => row.getAttribute("data-value") === "delete")?.click());
    expect(onRun).not.toHaveBeenCalled();
    expect(panel()?.hasAttribute("hidden")).toBe(false);
    view.unmount();
  });

  it("closes on Escape and reports the reason", () => {
    const onOpenChange = vi.fn();
    const view = render(<Command defaultOpen groups={groupsOf()} onOpenChange={onOpenChange} />);
    pressKey(input(), "Escape");
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    expect(panel()?.getAttribute("data-state")).toBe("closed");
    expect(input().getAttribute("aria-expanded")).toBe("false");
    view.unmount();
  });

  it("closes on an outside press and leaves a press inside alone", () => {
    const onOpenChange = vi.fn();
    const view = render(<Command defaultOpen groups={groupsOf()} onOpenChange={onOpenChange} />);
    act(() => {
      rows()[0]?.dispatchEvent(
        new Event("pointerdown", { bubbles: true, composed: true, cancelable: true }),
      );
    });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(panel()?.getAttribute("data-state")).toBe("open");
    act(() => {
      document.body.dispatchEvent(
        new Event("pointerdown", { bubbles: true, composed: true, cancelable: true }),
      );
    });
    expect(onOpenChange).toHaveBeenCalledWith(false, "outside-press");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("traps Tab inside the panel", () => {
    const view = render(<Command defaultOpen groups={groupsOf()} />);
    const field = input();
    const event = pressKey(field, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(field);
    view.unmount();
  });
});

describe("Command: state and api", () => {
  it("reports imperative opens and closes through ref, and restores focus", () => {
    const before = document.createElement("button");
    document.body.append(before);
    before.focus();
    const controller = createCommandController();
    const onOpenChange = vi.fn();
    const view = render(
      <Command
        groups={groupsOf()}
        onOpenChange={onOpenChange}
        controller={controller}
      />,
    );
    act(() => controller.open());
    expect(onOpenChange).toHaveBeenCalledWith(true, "imperative");
    expect(panel()?.hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(input());
    act(() => controller.close());
    expect(onOpenChange).toHaveBeenCalledWith(false, "imperative");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
    expect(document.activeElement).toBe(before);
    view.unmount();
  });

  it("lets a controlled open prop win over the machine", () => {
    const onOpenChange = vi.fn();
    const controller = createCommandController();
    const view = render(
      <Command
        open={false}
        groups={groupsOf()}
        onOpenChange={onOpenChange}
        controller={controller}
      />,
    );
    act(() => controller.open());
    expect(onOpenChange).toHaveBeenCalledWith(true, "imperative");
    expect(panel()?.hasAttribute("hidden")).toBe(true);
    view.rerender(
      <Command
        open
        groups={groupsOf()}
        onOpenChange={onOpenChange}
        controller={controller}
      />,
    );
    expect(panel()?.hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(input());
    view.unmount();
  });

  it("drives filtering from a controlled query and reports typing", () => {
    const onQueryChange = vi.fn();
    const view = render(
      <Command defaultOpen query="open" groups={groupsOf()} onQueryChange={onQueryChange} />,
    );
    expect(labels()).toEqual(["Open file"]);
    type("undo");
    expect(onQueryChange).toHaveBeenCalledWith("undo");
    // The host still owns the truth, so React puts its value back.
    expect(input().value).toBe("open");
    expect(labels()).toEqual(["Open file"]);
    view.unmount();
  });

  it("registers the host's chord and releases it on unmount", () => {
    const registered: {
      keys: string;
      handler: (event: KeyboardEvent) => void;
      id?: string;
    }[] = [];
    const shortcuts: ShortcutRegistrar = {
      register(keys, handler, options) {
        registered.push({ keys, handler, ...(options?.id === undefined ? {} : { id: options.id }) });
        return () => {
          const index = registered.findIndex((entry) => entry.handler === handler);
          if (index !== -1) {
            registered.splice(index, 1);
          }
        };
      },
    };
    const view = render(
      <Command shortcuts={shortcuts} openShortcut="mod+k" groups={groupsOf()} />,
    );
    expect(registered).toHaveLength(1);
    expect(registered[0]?.keys).toBe("mod+k");
    expect(registered[0]?.id?.endsWith("-open")).toBe(true);
    expect(panel()?.hasAttribute("hidden")).toBe(true);
    act(() => registered[0]!.handler(new KeyboardEvent("keydown", { key: "k" })));
    expect(panel()?.hasAttribute("hidden")).toBe(false);
    view.unmount();
    expect(registered).toHaveLength(0);
  });

  it("rebinds when the chord changes and not when it does not", () => {
    const registered: string[] = [];
    const shortcuts: ShortcutRegistrar = {
      register(keys, _handler) {
        registered.push(keys);
        return () => {
          const index = registered.indexOf(keys);
          if (index !== -1) {
            registered.splice(index, 1);
          }
        };
      },
    };
    const view = render(
      <Command shortcuts={shortcuts} openShortcut="mod+k" groups={groupsOf()} />,
    );
    view.rerender(<Command shortcuts={shortcuts} openShortcut="mod+j" groups={groupsOf()} />);
    expect(registered).toEqual(["mod+j"]);
    view.rerender(<Command shortcuts={shortcuts} openShortcut="mod+j" groups={groupsOf()} />);
    expect(registered).toEqual(["mod+j"]);
    view.unmount();
  });

  it("unsticks the palette from the layer root when unmounted while open", () => {
    const view = render(<Command defaultOpen groups={groupsOf()} />);
    expect(panel()).not.toBeNull();
    view.unmount();
    expect(panel()).toBeNull();
    expect(layerRoot().children).toHaveLength(0);
  });
});
