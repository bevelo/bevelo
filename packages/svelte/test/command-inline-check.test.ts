// The inline command list: `<Command>` with rows composed as children filters,
// highlights and runs them with the same keyboard as the React list.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Harness from "./command-inline-harness.svelte";
import Command from "../src/command.svelte";
import type { CommandApi } from "../src/command-inline.svelte.js";

const apps: ReturnType<typeof mount>[] = [];

afterEach(() => {
  for (const app of apps.splice(0)) unmount(app);
  flushSync();
  document.body.innerHTML = "";
});

function render(props: Record<string, unknown>): { api(): CommandApi } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(Harness, { target, props: props as never });
  apps.push(app);
  flushSync();
  return app as unknown as { api(): CommandApi };
}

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
  flushSync();
}

function press(key: string): KeyboardEvent {
  const field = document.body.querySelector<HTMLInputElement>('[data-part="input"]')!;
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  field.dispatchEvent(event);
  flushSync();
  return event;
}

describe("Command inline list", () => {
  it("capability(command.compound) filters rows, hides empty groups, moves the highlight and runs with Enter", () => {
    const onRun = vi.fn();
    render({ scenario: "compound", onRun });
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
    flushSync();
    expect(onRun).toHaveBeenLastCalledWith("home");
  });

  it("capability(command.highlight) reports pointer and keyboard highlights with the row's index", () => {
    const onHighlight = vi.fn();
    render({ scenario: "highlight", onHighlight });
    press("ArrowUp");
    expect(onHighlight).toHaveBeenLastCalledWith("c", { index: 2 });
    options()[1]!.dispatchEvent(new Event("pointermove", { bubbles: true }));
    flushSync();
    expect(onHighlight).toHaveBeenLastCalledWith("b", { index: 1 });
    expect(highlighted()).toBe("b");
  });

  it("capability(command.pages) pushes a row's page, reports the stack and shows only the top page", () => {
    const onPagesChange = vi.fn();
    const onPageChange = vi.fn();
    render({ scenario: "pages", onPagesChange, onPageChange });
    expect(values()).toEqual(["theme"]);
    press("Enter");
    expect(onPagesChange).toHaveBeenLastCalledWith(["theme"]);
    expect(onPageChange).toHaveBeenLastCalledWith("theme");
    expect(values()).toEqual(["light", "dark", "system"]);
    expect(highlighted()).toBe("light");
  });

  it("capability(command.controller) drives pages, highlight, query, run and focus through api()", () => {
    const onRun = vi.fn();
    const harness = render({ scenario: "pages", onRun });
    const api = harness.api();
    api.push("theme");
    flushSync();
    api.setValue("dark");
    flushSync();
    expect(highlighted()).toBe("dark");
    expect(api.run()).toBe(true);
    expect(onRun).toHaveBeenLastCalledWith("dark");
    api.setQuery("li");
    flushSync();
    expect(api.query()).toBe("li");
    expect(values()).toEqual(["light"]);
    api.focus();
    expect(document.activeElement).toBe(document.body.querySelector('[data-part="input"]'));
    api.pop();
    api.setQuery("");
    flushSync();
    expect(values()).toEqual(["theme"]);
  });

  it("capability(command.controller) returns the palette's api with no-op page methods", () => {
    const target = document.createElement("div");
    document.body.append(target);
    const app = mount(Command, {
      target,
      props: { groups: [{ id: "g", label: "G", items: [{ id: "a", label: "Alpha" }] }] },
    }) as unknown as { api(): CommandApi };
    apps.push(app as never);
    flushSync();
    expect(app.api().isOpen()).toBe(false);
    app.api().open();
    flushSync();
    expect(app.api().isOpen()).toBe(true);
    expect(() => app.api().push("x")).not.toThrow();
  });

  it("capability(command.status) hands the list state to CommandStatus and CommandEmpty", () => {
    render({ scenario: "status", status: "loading" });
    const live = document.body.querySelector('[role="status"]')!;
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toBe("Searching…");
    expect(document.body.querySelector('[data-part="empty"]')).toBeNull();
    for (const app of apps.splice(0)) unmount(app);
    flushSync();
    render({ scenario: "status", status: "idle" });
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("0 issues");
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("No issues match “”.");
  });

  it("capability(command.items) hands structured items to the list's snippet", () => {
    render({ scenario: "items" });
    expect(options().map((row) => row.textContent)).toEqual(["Alpha", "Beta"]);
  });

  it("capability(command.item-state) marks an async row pending, reports a rejection, and splits its text around the query", async () => {
    let fail: (reason: unknown) => void = () => {};
    const onSelect = vi.fn(() => new Promise<void>((_resolve, reject) => (fail = reject)));
    render({ scenario: "item-state", onSelect });
    type("yn");
    expect(document.body.querySelector("strong")?.textContent).toBe("yn");
    options()[0]!.click();
    flushSync();
    expect(onSelect).toHaveBeenCalledWith("sync");
    expect(options()[0]!.hasAttribute("data-pending")).toBe(true);
    fail(new Error("offline"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect(options()[0]!.hasAttribute("data-pending")).toBe(false);
    expect(document.body.querySelector("em")?.textContent).toBe("failed");
  });
});
