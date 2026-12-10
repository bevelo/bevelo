// The web forms of the inline command list and the trigger menu's editor
// mode, and the controllers on <bevelo-command>, <bevelo-trigger-menu> and
// <bevelo-mention-menu>.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements/inline-command";
import "../src/elements/inline-trigger-menu";
import "../src/elements/command";
import "../src/elements/trigger-menu";
import "../src/elements/mention-menu";
import type { InlineCommandApi, InlineCommandRunDetail } from "../src/elements/inline-command";
import type { InlineTriggerMenuApi } from "../src/elements/inline-trigger-menu";
import type { TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount<Element extends HTMLElement>(html: string): Element {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  return host.firstElementChild as Element;
}

function options(): HTMLElement[] {
  return [...document.body.querySelectorAll<HTMLElement>("[data-part='option']:not([hidden])")].filter(
    (row) => row.closest("[hidden]") === null,
  );
}

function values(): (string | undefined)[] {
  return options().map((row) => row.dataset["value"]);
}

function highlighted(): string | undefined {
  return document.body.querySelector<HTMLElement>("[data-highlighted]")?.dataset["value"];
}

function field(): HTMLInputElement {
  return document.body.querySelector<HTMLInputElement>("[data-part='input']")!;
}

function type(text: string): void {
  const input = field();
  input.value = text;
  input.setSelectionRange(text.length, text.length);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function press(key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  field().dispatchEvent(event);
  return event;
}

const LIST = `
<bevelo-inline-command>
  <input data-part="input" aria-label="Search">
  <div data-part="status"></div>
  <div data-part="empty">No results</div>
  <div data-part="list">
    <div data-command-page>
      <div data-part="group"><div data-part="group-label">Navigation</div>
        <div data-part="option" data-value="home">Go home</div>
        <div data-part="option" data-value="inbox">Open inbox <span aria-hidden="true">⌘I</span></div>
      </div>
      <div data-part="group"><div data-part="group-label">Account</div>
        <div data-part="option" data-value="calc" data-disabled>Calculator</div>
        <div data-part="option" data-value="out"><span data-part="option-label">Sign out</span></div>
        <div data-part="option" data-value="theme" data-page="theme">Change theme…</div>
      </div>
    </div>
    <div data-command-page="theme">
      <div data-part="option" data-value="light">Light</div>
      <div data-part="option" data-value="dark">Dark</div>
    </div>
  </div>
</bevelo-inline-command>`;

describe("<bevelo-inline-command>", () => {
  it("capability(command.compound) filters rows, hides empty groups, moves the highlight and runs with Enter", () => {
    const list = mount(LIST);
    const runs: string[] = [];
    list.addEventListener("bevelo-run", (event) => runs.push((event as CustomEvent<InlineCommandRunDetail>).detail.value));
    expect(list.getAttribute("role")).toBe("region");
    expect(list.getAttribute("aria-label")).toBe("Command");
    expect(values()).toEqual(["home", "inbox", "calc", "out", "theme"]);
    expect(highlighted()).toBe("home");
    expect(press("ArrowDown").defaultPrevented).toBe(true);
    expect(highlighted()).toBe("inbox");
    press("ArrowDown");
    expect(highlighted()).toBe("out");
    press("End");
    press("ArrowUp");
    press("Enter");
    expect(runs).toEqual(["out"]);
    type("inbox");
    expect(values()).toEqual(["inbox"]);
    expect(document.body.querySelectorAll("[data-part='group']:not([hidden])")).toHaveLength(1);
    type("sign");
    expect(values()).toEqual(["out"]);
    type("zzz");
    expect(values()).toEqual([]);
    expect(document.body.querySelector<HTMLElement>("[data-part='empty']")!.hidden).toBe(false);
    type("");
    expect(document.body.querySelector<HTMLElement>("[data-part='empty']")!.hidden).toBe(true);
    options()[0]!.click();
    expect(runs).toEqual(["out", "home"]);
  });

  it("capability(command.highlight) reports pointer and keyboard highlights with the row's index", () => {
    const list = mount(LIST);
    const onHighlight = vi.fn();
    list.addEventListener("bevelo-highlight", (event) => onHighlight((event as CustomEvent).detail));
    press("ArrowUp");
    expect(onHighlight).toHaveBeenLastCalledWith({ value: "theme", index: 3 });
    options()[1]!.dispatchEvent(new Event("pointermove", { bubbles: true }));
    expect(onHighlight).toHaveBeenLastCalledWith({ value: "inbox", index: 1 });
    expect(highlighted()).toBe("inbox");
  });

  it("capability(command.pages) pushes a row's page, reports the stack and shows only the top page", () => {
    const list = mount(LIST);
    const onPages = vi.fn();
    list.addEventListener("bevelo-pages-change", (event) => onPages((event as CustomEvent).detail));
    document.body.querySelector<HTMLElement>("[data-value='theme']")!.click();
    expect(onPages).toHaveBeenLastCalledWith({ pages: ["theme"], page: "theme" });
    expect(values()).toEqual(["light", "dark"]);
    expect(highlighted()).toBe("light");
  });

  it("capability(command.controller) drives pages, highlight, query, run and focus through api", () => {
    const list = mount<HTMLElement & { api: InlineCommandApi }>(LIST);
    const runs: string[] = [];
    list.addEventListener("bevelo-run", (event) => runs.push((event as CustomEvent<InlineCommandRunDetail>).detail.value));
    list.api.push("theme");
    list.api.setValue("dark");
    expect(highlighted()).toBe("dark");
    expect(list.api.run()).toBe(true);
    expect(runs).toEqual(["dark"]);
    list.api.setQuery("li");
    expect(list.api.query()).toBe("li");
    expect(field().value).toBe("li");
    expect(values()).toEqual(["light"]);
    list.api.focus();
    expect(document.activeElement).toBe(field());
    list.api.pop();
    list.api.setQuery("");
    expect(values()).toEqual(["home", "inbox", "calc", "out", "theme"]);
  });

  it("capability(command.status) mirrors the loading status and counts onto the status and empty parts", () => {
    const list = mount<HTMLElement & { status: string; filter: unknown }>(LIST);
    list.status = "loading";
    const status = document.body.querySelector<HTMLElement>("[data-part='status']")!;
    expect(status.getAttribute("role")).toBe("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.hasAttribute("data-loading")).toBe(true);
    expect(status.dataset["count"]).toBe("4");
    list.filter = false;
    type("zzz");
    expect(values()).toHaveLength(5);
    list.status = "idle";
    expect(status.hasAttribute("data-loading")).toBe(false);
  });

  it("capability(command.item-state) marks a row pending until waitUntil settles and splits the label around the query", async () => {
    const list = mount(LIST);
    list.setAttribute("highlight-matches", "");
    let fail: (reason: unknown) => void = () => {};
    list.addEventListener("bevelo-run", (event) =>
      (event as CustomEvent<InlineCommandRunDetail>).detail.waitUntil(new Promise((_resolve, reject) => (fail = reject))),
    );
    type("ign");
    expect(document.body.querySelector("[data-value='out'] mark")?.textContent).toBe("ign");
    const row = document.body.querySelector<HTMLElement>("[data-value='out']")!;
    row.click();
    expect(row.hasAttribute("data-pending")).toBe(true);
    fail(new Error("offline"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(row.hasAttribute("data-pending")).toBe(false);
    expect(row.hasAttribute("data-error")).toBe(true);
  });
});

describe("<bevelo-command> api", () => {
  it("capability(command.controller) adds no-op page methods to the palette's api", () => {
    const palette = document.createElement("bevelo-command") as unknown as HTMLElement & { groups: unknown; api: Record<string, (...args: unknown[]) => unknown> };
    palette.groups = [{ id: "g", label: "G", items: [{ id: "a", label: "Alpha" }] }];
    document.body.append(palette);
    flush();
    expect(palette.api["isOpen"]!()).toBe(false);
    palette.api["open"]!();
    flush();
    expect(palette.api["isOpen"]!()).toBe(true);
    expect(() => palette.api["push"]!("x")).not.toThrow();
  });
});

const PEOPLE = `
<bevelo-inline-trigger-menu>
  <input data-part="input" aria-label="Message">
  <div data-slot="content">
    <div data-part="status"></div>
    <div data-part="empty">Nobody</div>
    <div data-part="list"></div>
  </div>
</bevelo-inline-trigger-menu>`;

function memoryEditor() {
  const element = document.createElement("div");
  element.contentEditable = "true";
  document.body.append(element);
  let text = "";
  let caret = 0;
  let composing = false;
  let replacements = 0;
  const listeners = new Set<(change: TriggerEditorChange) => void>();
  const editor: TriggerSessionEditor = {
    element,
    textBefore(length) {
      const value = text.slice(Math.max(0, caret - length), caret);
      return { text: value, offset: caret - value.length };
    },
    caret: () => caret,
    rectAt: () => ({ x: 0, y: 0, height: 20 }),
    replace(range, replacement) {
      replacements += 1;
      text = text.slice(0, range.start) + replacement + text.slice(range.end);
      caret = range.start + replacement.length;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    composing: () => composing,
    submit() {},
    focus() {
      element.focus();
    },
  };
  return {
    editor,
    get text() {
      return text;
    },
    get caret() {
      return caret;
    },
    get replacements() {
      return replacements;
    },
    setComposing(next: boolean) {
      composing = next;
    },
    write(inserted: string, user = true) {
      const start = caret;
      text = text.slice(0, caret) + inserted + text.slice(caret);
      caret += inserted.length;
      for (const listener of listeners) listener({ type: "input", range: { start, end: start }, inserted, user });
    },
  };
}

describe("<bevelo-inline-trigger-menu>", () => {
  it("capability(trigger-menu.editor) opens through the controller, filters, and writes the chosen item into the field", () => {
    const menu = mount<HTMLElement & { triggers: unknown; api: InlineTriggerMenuApi }>(PEOPLE);
    const queries = vi.fn();
    const selects = vi.fn();
    menu.addEventListener("bevelo-query-change", (event) => queries((event as CustomEvent).detail));
    menu.addEventListener("bevelo-select", (event) => selects((event as CustomEvent).detail));
    menu.triggers = [{ char: "@", items: ["Ada", "Grace", "Linus"] }];
    const input = field();
    input.value = "hi ";
    input.setSelectionRange(3, 3);
    const content = document.body.querySelector<HTMLElement>("[data-slot='content']")!;
    expect(content.hidden).toBe(true);
    menu.api.open();
    expect(input.value).toBe("hi @");
    expect(content.hidden).toBe(false);
    expect(options().map((row) => row.textContent)).toEqual(["Ada", "Grace", "Linus"]);
    input.value = "hi @gr";
    input.setSelectionRange(6, 6);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(queries).toHaveBeenLastCalledWith({ query: "gr", trigger: "@", argument: undefined });
    expect(options().map((row) => row.textContent)).toEqual(["Grace"]);
    options()[0]!.click();
    expect(field().value).toBe("hi @Grace ");
    expect(selects).toHaveBeenCalledWith(expect.objectContaining({ value: "Grace", trigger: "@", arguments: {} }));
    expect(content.hidden).toBe(true);
  });

  it("capability(trigger-menu.editor) loads a trigger's items and reports loading", async () => {
    const menu = mount<HTMLElement & { triggers: unknown; api: InlineTriggerMenuApi }>(PEOPLE);
    let answer: (items: string[]) => void = () => {};
    menu.triggers = [{ char: "/", items: () => new Promise<string[]>((resolve) => (answer = resolve)) }];
    menu.api.open();
    expect(document.body.querySelector("[data-part='status']")!.hasAttribute("data-loading")).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 180));
    answer(["help", "heading"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(options().map((row) => row.textContent)).toEqual(["help", "heading"]);
  });

  it("uses a supplied session editor as the rich-editor seam", () => {
    const host = memoryEditor();
    const menu = mount<HTMLElement & { triggers: unknown; editor: unknown }>(PEOPLE);
    menu.triggers = [{ char: "@", items: ["Ada", "Grace"] }];
    menu.editor = host.editor;
    host.write("@ad");
    expect(options().map((row) => row.textContent)).toEqual(["Ada"]);
    options()[0]!.click();
    expect(host.text).toBe("@Ada ");
    expect(host.caret).toBe(5);
    expect(host.replacements).toBe(1);
  });

  it("does not open from a supplied editor while composition is active", () => {
    const host = memoryEditor();
    host.setComposing(true);
    const menu = mount<HTMLElement & { triggers: unknown; editor: unknown }>(PEOPLE);
    menu.triggers = [{ char: "@", items: ["Ada"] }];
    menu.editor = host.editor;
    host.write("@");
    expect(options()).toEqual([]);
    host.setComposing(false);
    host.write("a");
    expect(options().map((row) => row.textContent)).toEqual(["Ada"]);
  });

  it("respects a controlled editor open value", () => {
    const menu = mount<HTMLElement & { triggers: unknown; api: InlineTriggerMenuApi; open: boolean | undefined }>(PEOPLE);
    menu.triggers = [{ char: "@", items: ["Ada"] }];
    menu.open = false;
    menu.api.open();
    expect(menu.api.isOpen()).toBe(false);
    expect(document.body.querySelector<HTMLElement>("[data-slot='content']")!.hidden).toBe(true);
  });

  it("capability(trigger-menu.controller) opens, closes, focuses and inserts through api", () => {
    const menu = mount<HTMLElement & { triggers: unknown; api: InlineTriggerMenuApi }>(PEOPLE);
    menu.triggers = [{ char: "@", items: ["Ada"] }];
    expect(menu.api.isOpen()).toBe(false);
    menu.api.open();
    expect(menu.api.isOpen()).toBe(true);
    menu.api.toggle();
    expect(menu.api.isOpen()).toBe(false);
    menu.api.focus();
    expect(document.activeElement).toBe(field());
    menu.api.open();
    menu.api.insert("hello");
    expect(field().value).toBe("hello");
  });
});

describe("<bevelo-trigger-menu> and <bevelo-mention-menu> api", () => {
  it("capability(trigger-menu.controller) opens and closes the button's menu through api", () => {
    const menu = document.createElement("bevelo-trigger-menu") as unknown as HTMLElement & { triggerLabel: string; items: unknown; api: InlineTriggerMenuApi };
    menu.triggerLabel = "Actions";
    menu.items = [{ id: "copy", label: "Copy" }];
    document.body.append(menu);
    flush();
    menu.api.open();
    flush();
    expect(menu.api.isOpen()).toBe(true);
    menu.api.close();
    flush();
    expect(menu.api.isOpen()).toBe(false);
    menu.api.focus();
    expect(document.activeElement).toBe(menu.querySelector("button"));
    expect(document.activeElement?.textContent).toBe("Actions");
  });

  it("capability(mention-menu.controller) exposes the primitive's api as the element's api", () => {
    const menu = document.createElement("bevelo-mention-menu") as unknown as HTMLElement & { items: unknown; api: { isOpen(): boolean; text(): string } };
    menu.items = [{ id: "ada", label: "Ada" }];
    menu.setAttribute("default-text", "hello");
    document.body.append(menu);
    flush();
    expect(menu.api.isOpen()).toBe(false);
    expect(menu.api.text()).toBe("hello");
  });
});
