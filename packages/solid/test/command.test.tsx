// The command palette on Solid's headless path: the primitive owns the open
// graph, the query and the filtered tree; Solid owns every element. The palette
// renders inline, where the host wrote it, and the adapter supplies the layer
// behaviours (outside-press dismissal, the focus trap, focus restore) and the
// host's shortcut registry.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { CommandGroup, ShortcutRegistrar } from "@bevelo/core";
import { Command } from "../src/command";
import type { CommandHandle } from "../src/command";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

function panel(root: HTMLElement): HTMLElement {
  const element = root.querySelector<HTMLElement>('[data-part="panel"]');
  if (element === null) {
    throw new Error("the palette rendered no panel");
  }
  return element;
}

function input(root: HTMLElement): HTMLInputElement {
  const element = root.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (element === null) {
    throw new Error("the palette rendered no combobox");
  }
  return element;
}

function rows(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[role="option"]')];
}

function labels(root: HTMLElement): string[] {
  return rows(root).map((row) => row.textContent ?? "");
}

function key(target: HTMLElement, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function type(root: HTMLElement, value: string): void {
  const field = input(root);
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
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

describe("Solid Command", () => {
  it("renders a closed, labelled dialog inline, not portalled", () => {
    const view = renderView(() => <Command groups={groupsOf()} />);
    const element = panel(view);
    expect(view.contains(element)).toBe(true);
    expect(element.getAttribute("role")).toBe("dialog");
    expect(element.getAttribute("aria-label")).toBe("Command palette");
    expect(element.getAttribute("data-state")).toBe("closed");
    expect(element.hasAttribute("hidden")).toBe(true);
    expect(element.getAttribute("style")).toContain("position: fixed");
    expect(element.getAttribute("style")).toContain("translate(-50%, -50%)");
  });

  it("renders the search field as a combobox that controls the listbox", () => {
    const view = renderView(() => <Command defaultOpen groups={groupsOf()} />);
    const field = input(view);
    expect(field.getAttribute("role")).toBe("combobox");
    expect(field.getAttribute("aria-autocomplete")).toBe("list");
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(field.getAttribute("placeholder")).toBe("Type a command…");
    const listbox = view.querySelector<HTMLElement>('[role="listbox"]');
    expect(listbox?.id).toBe(field.getAttribute("aria-controls"));
    expect(listbox?.getAttribute("aria-label")).toBe("Command palette results");
  });

  it("groups the options under visible, named headings and focuses the field", () => {
    const view = renderView(() => <Command defaultOpen groups={groupsOf()} />);
    const sections = [...view.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(sections).toHaveLength(2);
    expect(sections[0]?.getAttribute("data-group")).toBe("file");
    const labelledBy = sections[0]?.getAttribute("aria-labelledby") ?? "";
    expect(document.getElementById(labelledBy)?.textContent).toBe("File");
    expect(rows(view)).toHaveLength(4);
    expect(labels(view)[0]).toContain("New file");
    expect(labels(view)[0]).toContain("mod+n");
    expect(document.activeElement).toBe(input(view));
  });

  it("marks exactly one option selected, the first enabled one", () => {
    const view = renderView(() => <Command defaultOpen groups={groupsOf()} />);
    const selected = rows(view).filter((row) => row.getAttribute("aria-selected") === "true");
    expect(selected).toHaveLength(1);
    expect(selected[0]?.getAttribute("data-value")).toBe("new");
    expect(input(view).getAttribute("aria-activedescendant")).toBe(selected[0]?.id);
  });

  it("filters as the user types and shows the empty status", () => {
    const view = renderView(() => <Command defaultOpen groups={groupsOf()} />);
    expect(view.querySelector('[data-part="status"]')?.textContent).toBe("4 commands");
    type(view, "undo");
    expect(labels(view)).toEqual(["Undo"]);
    expect(view.querySelector('[data-group="file"]')).toBeNull();
    type(view, "zzz");
    expect(rows(view)).toHaveLength(0);
    expect(view.querySelector('[data-part="empty"]')?.textContent).toBe("No commands found");
  });

  it("runs the active command on Enter and closes", () => {
    const run = vi.fn();
    const onRun = vi.fn();
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <Command
        defaultOpen
        groups={[{ id: "g", label: "Group", items: [{ id: "one", label: "One", run }] }]}
        onRun={onRun}
        onOpenChange={onOpenChange}
      />
    ));
    key(input(view), "Enter");
    expect(run).toHaveBeenCalledTimes(1);
    expect(onRun).toHaveBeenCalledWith("one");
    expect(onOpenChange).toHaveBeenCalledWith(false, "run");
    expect(panel(view).hasAttribute("hidden")).toBe(true);
  });

  it("runs a clicked option and does not run a disabled one", () => {
    const onRun = vi.fn();
    const view = renderView(() => <Command defaultOpen groups={groupsOf()} onRun={onRun} />);
    rows(view).find((row) => row.getAttribute("data-value") === "delete")?.click();
    expect(onRun).not.toHaveBeenCalled();
    expect(panel(view).hasAttribute("hidden")).toBe(false);
    rows(view).find((row) => row.getAttribute("data-value") === "undo")?.click();
    expect(onRun).toHaveBeenCalledWith("undo");
    expect(panel(view).hasAttribute("hidden")).toBe(true);
  });

  it("closes on Escape with its reason and on an outside press", () => {
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <Command defaultOpen groups={groupsOf()} onOpenChange={onOpenChange} />
    ));
    key(input(view), "Escape");
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
    expect(panel(view).hasAttribute("hidden")).toBe(true);

    onOpenChange.mockClear();
    document.body.dispatchEvent(
      new Event("pointerdown", { bubbles: true, composed: true, cancelable: true }),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes on an outside press while open", () => {
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <Command defaultOpen groups={groupsOf()} onOpenChange={onOpenChange} />
    ));
    document.body.dispatchEvent(
      new Event("pointerdown", { bubbles: true, composed: true, cancelable: true }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false, "outside-press");
    expect(panel(view).hasAttribute("hidden")).toBe(true);
  });

  it("traps Tab inside the panel", () => {
    const view = renderView(() => <Command defaultOpen groups={groupsOf()} />);
    const field = input(view);
    const event = key(field, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(field);
  });

  it("follows a controlled open signal and reports the request", () => {
    const [open, setOpen] = createSignal(false);
    const onOpenChange = vi.fn();
    let handle: CommandHandle | null = null;
    const view = renderView(() => (
      <Command
        open={open()}
        groups={groupsOf()}
        onOpenChange={onOpenChange}
        ref={(value) => {
          handle = value;
        }}
      />
    ));
    handle!.api.open();
    expect(onOpenChange).toHaveBeenCalledWith(true, "imperative");
    expect(panel(view).hasAttribute("hidden")).toBe(true);
    setOpen(true);
    expect(panel(view).hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(input(view));
  });

  it("drives filtering from a controlled query and puts the text back", async () => {
    const [query, setQuery] = createSignal("open");
    const onInput = vi.fn();
    const view = renderView(() => (
      <Command defaultOpen query={query()} groups={groupsOf()} onInput={onInput} />
    ));
    expect(labels(view)).toEqual(["Open file"]);
    type(view, "undo");
    expect(onInput).toHaveBeenCalledWith("undo");
    // The host had its turn to pass the text back; a refused change is undone right after.
    await Promise.resolve();
    expect(input(view).value).toBe("open");
    setQuery("undo");
    expect(input(view).value).toBe("undo");
    expect(labels(view)).toEqual(["Undo"]);
  });

  it("registers the host's chord and releases it on cleanup", () => {
    const registered: { keys: string; handler: (event: KeyboardEvent) => void; id?: string }[] = [];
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
    const view = renderView(() => (
      <Command shortcuts={shortcuts} openShortcut="mod+k" groups={groupsOf()} />
    ));
    expect(registered).toHaveLength(1);
    expect(registered[0]?.keys).toBe("mod+k");
    registered[0]!.handler(new KeyboardEvent("keydown", { key: "k" }));
    expect(panel(view).hasAttribute("hidden")).toBe(false);
    dispose?.();
    dispose = undefined;
    expect(registered).toHaveLength(0);
  });

  it("restores the focus that opened the palette", () => {
    const before = document.createElement("button");
    document.body.append(before);
    before.focus();
    let handle: CommandHandle | null = null;
    const view = renderView(() => (
      <Command
        groups={groupsOf()}
        ref={(value) => {
          handle = value;
        }}
      />
    ));
    handle!.api.open();
    expect(document.activeElement).toBe(input(view));
    key(input(view), "Escape");
    expect(document.activeElement).toBe(before);
  });

  it("places the host's own parts after the rows in the panel", () => {
    const view = renderView(() => (
      <Command defaultOpen groups={groupsOf()}>
        <span data-own="footer">footer</span>
      </Command>
    ));
    const body = panel(view).querySelector<HTMLElement>('[data-slot="panel-content"]');
    expect(body?.textContent).toBe("footer");
    expect(body?.getAttribute("style")).toContain("contents");
    expect(panel(view).lastElementChild).toBe(body);
    // The host's content is not recreated by a filter change.
    type(view, "undo");
    expect(panel(view).querySelector('[data-slot="panel-content"]')?.textContent).toBe("footer");
  });
});
