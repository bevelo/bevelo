// The inline command list: `<Command>` with rows composed as children filters,
// highlights and runs them with the same keyboard as the React list.

import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItemText,
  CommandList,
  CommandPage,
  CommandShortcut,
  CommandStatus,
  createCommandController,
} from "../src/command";

let dispose: (() => void) | undefined;

function mount(node: () => JSX.Element): void {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

function options(): HTMLElement[] {
  return [...document.body.querySelectorAll<HTMLElement>('[role="option"]')];
}

function values(): (string | undefined)[] {
  return options().map((row) => row.dataset["value"]);
}

function highlighted(): string | undefined {
  return document.body.querySelector<HTMLElement>("[data-highlighted]")?.dataset["value"];
}

function type(text: string): void {
  const field = document.body.querySelector<HTMLInputElement>('[data-part="input"]')!;
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function press(key: string): KeyboardEvent {
  const field = document.body.querySelector<HTMLInputElement>('[data-part="input"]')!;
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  field.dispatchEvent(event);
  return event;
}

describe("Command inline list", () => {
  it("capability(command.compound) filters rows, hides empty groups, moves the highlight and runs with Enter", () => {
    const onRun = vi.fn();
    mount(() => (
      <Command onRun={onRun}>
        <CommandInput aria-label="Search" />
        <CommandEmpty>No results</CommandEmpty>
        <CommandList>
          <CommandGroup label="Navigation">
            <CommandItem value="home">Go home</CommandItem>
            <CommandItem value="inbox" shortcut="mod+i">
              Open inbox
              <CommandShortcut />
            </CommandItem>
          </CommandGroup>
          <CommandGroup label="Account">
            <CommandItem value="calc" disabled>
              Calculator
            </CommandItem>
            <CommandItem value="out">Sign out</CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    ));
    expect(document.body.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe("Command");
    expect(values()).toEqual(["home", "inbox", "calc", "out"]);
    expect(highlighted()).toBe("home");
    expect(document.body.querySelector('[data-part="option-shortcut"]')?.textContent).toBe("mod+i");
    expect(document.body.querySelector('[data-part="empty"]')).toBeNull();

    expect(press("ArrowDown").defaultPrevented).toBe(true);
    expect(highlighted()).toBe("inbox");
    press("ArrowDown");
    expect(highlighted()).toBe("out");
    press("ArrowDown");
    expect(highlighted()).toBe("home");
    press("End");
    press("Enter");
    expect(onRun).toHaveBeenLastCalledWith("out");

    type("inbox");
    expect(values()).toEqual(["inbox"]);
    expect(document.body.querySelectorAll('[role="group"]:not([hidden])')).toHaveLength(1);
    type("sign");
    expect(values()).toEqual(["out"]);
    type("zzz");
    expect(options()).toHaveLength(0);
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("No results");
    type("");
    options()[0]!.click();
    expect(onRun).toHaveBeenLastCalledWith("home");
  });

  it("capability(command.highlight) reports pointer and keyboard highlights with the row's index", () => {
    const onHighlight = vi.fn();
    mount(() => (
      <Command onHighlight={onHighlight}>
        <CommandInput />
        <CommandList>
          <For each={["a", "b", "c"]}>{(value) => <CommandItem value={value}>{value}</CommandItem>}</For>
        </CommandList>
      </Command>
    ));
    press("ArrowUp");
    expect(onHighlight).toHaveBeenLastCalledWith("c", { index: 2 });
    options()[1]!.dispatchEvent(new Event("pointermove", { bubbles: true }));
    expect(onHighlight).toHaveBeenLastCalledWith("b", { index: 1 });
    expect(highlighted()).toBe("b");
  });

  it("capability(command.pages) pushes a row's page, reports the stack and shows only the top page", () => {
    const [pages, setPages] = createSignal<string[]>([]);
    const onPagesChange = vi.fn((next: string[]) => setPages(next));
    const onPageChange = vi.fn();
    mount(() => (
      <Command pages={pages()} onPagesChange={onPagesChange} onPageChange={onPageChange}>
        <CommandInput />
        <CommandList>
          <CommandPage>
            <CommandItem value="theme" page="theme">
              Change theme…
            </CommandItem>
          </CommandPage>
          <CommandPage value="theme">
            <CommandItem value="light">Light</CommandItem>
            <CommandItem value="dark">Dark</CommandItem>
          </CommandPage>
        </CommandList>
      </Command>
    ));
    expect(values()).toEqual(["theme"]);
    press("Enter");
    expect(onPagesChange).toHaveBeenLastCalledWith(["theme"]);
    expect(onPageChange).toHaveBeenLastCalledWith("theme");
    expect(values()).toEqual(["light", "dark"]);
    expect(highlighted()).toBe("light");
  });

  it("capability(command.controller) drives pages, highlight, query, run and focus through the controller", () => {
    const palette = createCommandController();
    const onRun = vi.fn();
    mount(() => (
      <Command controller={palette} onRun={onRun}>
        <CommandInput />
        <CommandList>
          <CommandPage>
            <CommandItem value="theme" page="theme">
              Change theme…
            </CommandItem>
          </CommandPage>
          <CommandPage value="theme">
            <For each={["light", "dark", "system"]}>{(value) => <CommandItem value={value}>{value}</CommandItem>}</For>
          </CommandPage>
        </CommandList>
      </Command>
    ));
    palette.push("theme");
    palette.setValue("dark");
    expect(highlighted()).toBe("dark");
    expect(palette.run()).toBe(true);
    expect(onRun).toHaveBeenLastCalledWith("dark");
    palette.setQuery("li");
    expect(palette.query()).toBe("li");
    expect(values()).toEqual(["light"]);
    palette.focus();
    expect(document.activeElement).toBe(document.body.querySelector('[data-part="input"]'));
    palette.pop();
    palette.setQuery("");
    expect(values()).toEqual(["theme"]);
    dispose?.();
    dispose = undefined;
    expect(() => palette.push("x")).toThrow();
  });

  it("capability(command.controller) attaches the palette's api with no-op page methods", () => {
    const palette = createCommandController();
    mount(() => <Command controller={palette} groups={[{ id: "g", label: "G", items: [{ id: "a", label: "Alpha" }] }]} />);
    expect(palette.isOpen()).toBe(false);
    palette.open();
    expect(palette.isOpen()).toBe(true);
    expect(() => palette.push("x")).not.toThrow();
  });

  it("capability(command.status) hands the list state to CommandStatus and CommandEmpty", () => {
    const [status, setStatus] = createSignal("loading");
    mount(() => (
      <Command status={status()} filter={false}>
        <CommandInput />
        <CommandStatus>{(state) => (state.loading ? "Searching…" : `${state.count} issues`)}</CommandStatus>
        <CommandEmpty>{(state) => (state.empty && !state.loading ? `No issues match “${state.query}”.` : null)}</CommandEmpty>
        <CommandList />
      </Command>
    ));
    const live = document.body.querySelector('[role="status"]')!;
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toBe("Searching…");
    expect(document.body.querySelector('[data-part="empty"]')).toBeNull();
    setStatus("idle");
    expect(live.textContent).toBe("0 issues");
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("No issues match “”.");
  });

  it("capability(command.items) hands structured items to the list's function child", () => {
    mount(() => (
      <Command items={["Alpha", { value: "b", label: "Beta" }]}>
        <CommandList>
          {(state) => (
            <For each={state.items}>
              {(entry) =>
                typeof entry === "string" ? (
                  <CommandItem value={entry}>{entry}</CommandItem>
                ) : "value" in entry ? (
                  <CommandItem value={entry.value}>{entry.label}</CommandItem>
                ) : null
              }
            </For>
          )}
        </CommandList>
      </Command>
    ));
    expect(options().map((row) => row.textContent)).toEqual(["Alpha", "Beta"]);
  });

  it("capability(command.item-state) marks an async row pending, reports a rejection, and splits its text around the query", async () => {
    let fail: (reason: unknown) => void = () => {};
    const onSelect = vi.fn(() => new Promise<void>((_resolve, reject) => (fail = reject)));
    mount(() => (
      <Command>
        <CommandInput />
        <CommandList>
          <CommandItem value="sync" onSelect={onSelect}>
            {(state) => (
              <>
                <CommandItemText>
                  {(text) => text.segments.map((segment) => (segment.match ? <strong>{segment.text}</strong> : segment.text))}
                </CommandItemText>
                {state.pending ? <i>busy</i> : state.error === undefined ? null : <em>failed</em>}
              </>
            )}
          </CommandItem>
        </CommandList>
      </Command>
    ));
    type("yn");
    expect(document.body.querySelector("strong")?.textContent).toBe("yn");
    options()[0]!.click();
    expect(onSelect).toHaveBeenCalledWith("sync");
    expect(options()[0]!.hasAttribute("data-pending")).toBe(true);
    fail(new Error("offline"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(options()[0]!.hasAttribute("data-pending")).toBe(false);
    expect(document.body.querySelector("em")?.textContent).toBe("failed");
  });
});
