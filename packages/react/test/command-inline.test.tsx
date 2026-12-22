// The inline Command: a region the host composes from CommandInput, groups,
// items and pages. Typing filters, the keyboard moves the active row and runs
// it, items push pages, and the controller runs and navigates.

import { act, memo, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandItemText,
  CommandList,
  CommandPage,
  CommandSeparator,
  CommandShortcut,
  CommandStatus,
  createCommandController,
  type CommandDataItem,
} from "../src/command";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const field = (root: ParentNode) => root.querySelector<HTMLInputElement>('[data-part="input"]') as HTMLInputElement;
const optionValues = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>('[role="option"]')].map((el) => el.dataset.value);
const option = (root: ParentNode, value: string) =>
  root.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`) as HTMLElement;
const active = (root: ParentNode) => root.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.dataset.value;

function type(target: HTMLInputElement, text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function Palette(props: Record<string, unknown>) {
  return (
    <Command label="Actions" {...props}>
      <CommandInput aria-label="Search" />
      <CommandStatus>{(s) => `${s.count} results${s.loading ? " loading" : ""}`}</CommandStatus>
      <CommandEmpty>No results</CommandEmpty>
      <CommandList>
        <CommandGroup>
          <CommandGroupLabel>Files</CommandGroupLabel>
          <CommandItem value="new" shortcut="⌘N" keywords={["create"]}>
            <CommandItemIcon mirror>+</CommandItemIcon>
            <CommandItemText />
            <CommandShortcut />
          </CommandItem>
          <CommandItem value="open" label="Open file">
            <CommandItemText>{({ segments }) => segments.map((s, i) => (s.match ? <b key={i}>{s.text}</b> : s.text))}</CommandItemText>
          </CommandItem>
          <CommandItem value="delete" disabled>
            Delete
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Theme">
          <CommandItem value="dark">Dark mode</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

describe("inline Command", () => {
  it("renders a combobox over a named listbox, with the first enabled item active", () => {
    const view = render(<Palette />);
    const root = view.container.querySelector('[data-slot="command"]') as HTMLElement;
    expect(root.getAttribute("role")).toBeNull();
    const input = field(view.container);
    const list = view.container.querySelector('[role="listbox"]') as HTMLElement;
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(input.getAttribute("aria-controls")).toBe(list.id);
    expect(list.getAttribute("aria-label")).toBe("Search");
    expect(input.getAttribute("aria-activedescendant")).toBe(option(view.container, "new").id);
    expect(optionValues(view.container)).toEqual(["new", "open", "delete", "dark"]);
    expect(active(view.container)).toBe("new");
    expect(option(view.container, "delete").getAttribute("aria-disabled")).toBe("true");
    expect(option(view.container, "new").querySelector('[data-part="option-shortcut"]')?.textContent).toBe("⌘N");
    expect(option(view.container, "new").querySelector('[data-part="item-icon"]')?.hasAttribute("data-mirror")).toBe(true);
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("3 results");
    const empty = view.container.querySelector('[data-slot="command-empty"]');
    expect(empty?.getAttribute("role")).toBe("status");
    expect(empty?.textContent).toBe("");
    expect(view.container.querySelectorAll('[data-part="group-label"]').length).toBe(2);
  });

  it("filters groups and items as the user types and shows the empty state", () => {
    const onInput = vi.fn();
    const view = render(<Palette onInput={onInput} />);
    type(field(view.container), "dark");
    expect(onInput).toHaveBeenLastCalledWith("dark");
    expect(optionValues(view.container)).toEqual(["dark"]);
    const groups = [...view.container.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groups.map((group) => group.hasAttribute("hidden"))).toEqual([true, false]);
    expect(active(view.container)).toBe("dark");
    type(field(view.container), "create");
    expect(optionValues(view.container)).toEqual(["new"]);
    type(field(view.container), "op");
    expect(option(view.container, "open").querySelector("b")?.textContent).toBe("Op");
    type(field(view.container), "zzz");
    expect(optionValues(view.container)).toEqual([]);
    expect(view.container.querySelector('[data-part="empty"]')?.textContent).toBe("No results");
  });

  it("moves the active item with arrows, wrapping, and skips disabled items", () => {
    const onHighlight = vi.fn();
    const view = render(<Palette onHighlight={onHighlight} />);
    const input = field(view.container);
    press(input, "ArrowDown");
    expect(active(view.container)).toBe("open");
    expect(onHighlight).toHaveBeenLastCalledWith("open", { index: 1, reason: "list-navigation" });
    press(input, "ArrowDown");
    expect(active(view.container)).toBe("dark");
    press(input, "ArrowDown");
    expect(active(view.container)).toBe("new");
    press(input, "ArrowUp");
    expect(active(view.container)).toBe("dark");
  });

  it("leaves Home and End to the field, for the caret", () => {
    const view = render(<Palette />);
    const input = field(view.container);
    press(input, "ArrowDown");
    expect(active(view.container)).toBe("open");
    expect(press(input, "Home").defaultPrevented).toBe(false);
    expect(press(input, "End").defaultPrevented).toBe(false);
    expect(active(view.container)).toBe("open");
  });

  it("runs the active item on Enter and a clicked item, calling its onSelect", () => {
    const onRun = vi.fn();
    const onSelect = vi.fn();
    const view = render(
      <Command onRun={onRun}>
        <CommandInput />
        <CommandList>
          <CommandItem value="one" onSelect={onSelect}>
            One
          </CommandItem>
          <CommandItem value="two">Two</CommandItem>
          <CommandItem value="off" disabled onSelect={onSelect}>
            Off
          </CommandItem>
        </CommandList>
      </Command>,
    );
    const enter = press(field(view.container), "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenCalledWith("one");
    expect(onRun).toHaveBeenLastCalledWith("one");
    click(option(view.container, "two"));
    expect(onRun).toHaveBeenLastCalledWith("two");
    click(option(view.container, "off"));
    expect(onRun).toHaveBeenCalledTimes(2);
    act(() => {
      option(view.container, "two").dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    });
    expect(active(view.container)).toBe("two");
  });

  it("marks an item pending while its async onSelect runs and records a failure", async () => {
    let fail: ((reason: unknown) => void) | undefined;
    const view = render(
      <Command>
        <CommandList>
          <CommandItem
            value="save"
            onSelect={() =>
              new Promise((_resolve, reject) => {
                fail = reject;
              })
            }
          >
            {({ pending, error }) => (pending ? "Saving" : error ? "Failed" : "Save")}
          </CommandItem>
          <CommandItem
            value="boom"
            onSelect={() => {
              throw new Error("sync");
            }}
          >
            {({ error }) => (error ? "Broke" : "Boom")}
          </CommandItem>
        </CommandList>
      </Command>,
    );
    click(option(view.container, "save"));
    expect(option(view.container, "save").hasAttribute("data-pending")).toBe(true);
    expect(option(view.container, "save").textContent).toBe("Saving");
    await act(async () => {
      fail?.(new Error("x"));
    });
    expect(option(view.container, "save").textContent).toBe("Failed");
    click(option(view.container, "boom"));
    expect(option(view.container, "boom").textContent).toBe("Broke");
  });

  it("pushes a page from an item and pops it through the controller", () => {
    const controller = createCommandController();
    const onPagesChange = vi.fn();
    const onPageChange = vi.fn();
    const view = render(
      <Command controller={controller} onPagesChange={onPagesChange} onPageChange={onPageChange}>
        <CommandInput />
        <CommandList>
          <CommandPage>
            <CommandItem value="theme" page="theme">
              Theme…
            </CommandItem>
          </CommandPage>
          <CommandPage value="theme">
            <CommandItem value="light">Light</CommandItem>
            <CommandItem value="dark">Dark</CommandItem>
          </CommandPage>
        </CommandList>
      </Command>,
    );
    expect(optionValues(view.container)).toEqual(["theme"]);
    click(option(view.container, "theme"));
    expect(onPagesChange).toHaveBeenLastCalledWith(["theme"]);
    expect(onPageChange).toHaveBeenLastCalledWith("theme");
    expect(optionValues(view.container)).toEqual(["light", "dark"]);
    act(() => controller.pop());
    expect(onPagesChange).toHaveBeenLastCalledWith([]);
    expect(optionValues(view.container)).toEqual(["theme"]);
    act(() => controller.push("theme"));
    expect(optionValues(view.container)).toEqual(["light", "dark"]);
  });

  it("follows controlled pages", () => {
    const view = render(
      <Command pages={["a"]}>
        <CommandList>
          <CommandPage id="a">
            <CommandItem value="in-a">In A</CommandItem>
          </CommandPage>
          <CommandPage id="b">
            <CommandItem value="in-b">In B</CommandItem>
          </CommandPage>
        </CommandList>
      </Command>,
    );
    expect(optionValues(view.container)).toEqual(["in-a"]);
    view.rerender(
      <Command pages={["a", "b"]}>
        <CommandList>
          <CommandPage id="a">
            <CommandItem value="in-a">In A</CommandItem>
          </CommandPage>
          <CommandPage id="b">
            <CommandItem value="in-b">In B</CommandItem>
          </CommandPage>
        </CommandList>
      </Command>,
    );
    expect(optionValues(view.container)).toEqual(["in-b"]);
  });

  it("runs, queries and highlights through its controller", () => {
    const controller = createCommandController();
    const onRun = vi.fn();
    const view = render(<Palette controller={controller} onRun={onRun} />);
    expect(controller.isOpen()).toBe(true);
    expect(controller.count()).toBe(3);
    expect(controller.activeId()).toBe("new");
    expect(controller.active()?.item.id).toBe("new");
    act(() => controller.setValue("dark"));
    expect(active(view.container)).toBe("dark");
    expect(controller.run()).toBe(true);
    expect(onRun).toHaveBeenLastCalledWith("dark");
    controller.run("open");
    expect(onRun).toHaveBeenLastCalledWith("open");
    controller.runActive();
    expect(onRun).toHaveBeenLastCalledWith("dark");
    controller.runItem({ id: "new", label: "New" });
    expect(onRun).toHaveBeenLastCalledWith("new");
    act(() => controller.setQuery("zzz"));
    expect(controller.query()).toBe("zzz");
    expect(controller.activeId()).toBeUndefined();
    expect(controller.run()).toBe(false);
    act(() => controller.focus());
    expect(document.activeElement).toBe(field(view.container));
  });

  it("filters by prefix, by a custom function, or not at all", () => {
    const view = render(<Palette filter="startsWith" />);
    type(field(view.container), "mode");
    expect(optionValues(view.container)).toEqual([]);
    view.rerender(<Palette filter="contains" />);
    expect(optionValues(view.container)).toEqual(["dark"]);
    view.rerender(<Palette filter={(item: { id: string }) => item.id === "open"} />);
    expect(optionValues(view.container)).toEqual(["open"]);
    view.rerender(<Palette filter={false} />);
    expect(optionValues(view.container)).toEqual(["new", "open", "delete", "dark"]);
  });

  it("renders data items through a list render function with a controlled query", () => {
    const view = render(
      <Command items={[{ value: "a", label: "Alpha" }]} query="" status="loading">
        <CommandStatus>{(s) => s.status}</CommandStatus>
        <CommandEmpty>{(s) => (s.loading ? "Loading…" : null)}</CommandEmpty>
        <CommandList>
          {({ items }) =>
            (items as readonly CommandDataItem[]).map((item) => (
              <CommandItem key={item.value} value={item.value}>
                {item.label}
              </CommandItem>
            ))
          }
        </CommandList>
      </Command>,
    );
    expect(optionValues(view.container)).toEqual(["a"]);
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("loading");
    expect(view.container.querySelector('[data-part="empty"]')?.textContent).toBe("Loading…");
  });

  describe("row order", () => {
    const Row = memo(function Row({ value }: { readonly value: string }) {
      return <CommandItem value={value}>{value}</CommandItem>;
    });

    function rowsHarness(initial: readonly string[], props: Record<string, unknown> = {}) {
      let setRows: ((rows: readonly string[]) => void) | undefined;
      function Rows() {
        const [rows, set] = useState(initial);
        setRows = set;
        return rows.map((value) => <Row key={value} value={value} />);
      }
      const view = render(
        <Command {...props}>
          <CommandInput />
          <CommandList>
            <Rows />
            <CommandItem value="create">Create page</CommandItem>
          </CommandList>
        </Command>,
      );
      const show = async (rows: readonly string[]) => {
        await act(async () => setRows?.(rows));
      };
      const walk = () => {
        const seen = [active(view.container)];
        for (let step = 1; step < optionValues(view.container).length; step += 1) {
          press(field(view.container), "ArrowDown");
          seen.push(active(view.container));
        }
        return seen;
      };
      return { container: view.container, show, walk };
    }

    it("starts at the first drawn row when rows mount above one that was already there", async () => {
      const onRun = vi.fn();
      const onHighlight = vi.fn();
      const { container, show, walk } = rowsHarness([], { onRun, onHighlight });
      expect(active(container)).toBe("create");
      await show(["alpha", "beta"]);
      expect(optionValues(container)).toEqual(["alpha", "beta", "create"]);
      expect(active(container)).toBe("alpha");
      expect(onHighlight.mock.calls.map(([value]) => value)).toEqual(["create", "alpha"]);
      press(field(container), "Enter");
      expect(onRun).toHaveBeenLastCalledWith("alpha");
      expect(walk()).toEqual(["alpha", "beta", "create"]);
    });

    it("follows rows that move without remounting or rendering again", async () => {
      const { container, show, walk } = rowsHarness(["alpha", "beta", "gamma"]);
      const alpha = option(container, "alpha");
      await show(["gamma", "alpha", "beta"]);
      expect(option(container, "alpha")).toBe(alpha);
      expect(active(container)).toBe("gamma");
      expect(walk()).toEqual(["gamma", "alpha", "beta", "create"]);
    });

    it("keeps the row the reader moved to when rows mount above it", async () => {
      const { container, show } = rowsHarness(["beta"]);
      press(field(container), "ArrowDown");
      expect(active(container)).toBe("create");
      await show(["alpha", "beta"]);
      expect(active(container)).toBe("create");
      press(field(container), "ArrowUp");
      expect(active(container)).toBe("beta");
    });

    it("restores the drawn order when a search is cleared", async () => {
      const onHighlight = vi.fn();
      const { container, show, walk } = rowsHarness([], { onHighlight });
      type(field(container), "create");
      await show(["alpha", "beta"]);
      expect(optionValues(container)).toEqual(["create"]);
      onHighlight.mockClear();
      type(field(container), "");
      expect(active(container)).toBe("alpha");
      expect(onHighlight.mock.calls.map(([value]) => value)).toEqual(["alpha"]);
      expect(walk()).toEqual(["alpha", "beta", "create"]);
    });
  });
});
