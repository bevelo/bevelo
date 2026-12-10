// TriggerMenu's editor mode and api(), and MentionMenu's api().

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Harness from "./trigger-menu-harness.svelte";
import TriggerMenu from "../src/trigger-menu.svelte";
import MentionMenu from "../src/mention-menu.svelte";
import type { PrimitiveMentionMenuApi } from "@bevelo/core";
import type { TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";
import type { TriggerMenuApi } from "../src/trigger-menu-inline.svelte.js";

const apps: ReturnType<typeof mount>[] = [];

afterEach(() => {
  for (const app of apps.splice(0)) unmount(app);
  flushSync();
  document.body.innerHTML = "";
});

function render<Api>(component: unknown, props: Record<string, unknown>): { api(): Api } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as typeof Harness, { target, props: props as never });
  apps.push(app);
  flushSync();
  return app as unknown as { api(): Api };
}

function field(): HTMLInputElement {
  return document.body.querySelector<HTMLInputElement>('[data-part="input"]')!;
}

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
      flushSync();
    },
    select() {
      for (const listener of listeners) listener({ type: "selection" });
      flushSync();
    },
  };
}

describe("TriggerMenu editor mode", () => {
  it("capability(trigger-menu.editor) opens through the controller and writes the chosen item into the field", () => {
    const onSelect = vi.fn();
    const harness = render<TriggerMenuApi>(Harness, { triggers: [{ char: "@", items: ["Ada", "Grace", "Linus"] }], onSelect });
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    field().value = "hi ";
    field().setSelectionRange(3, 3);
    harness.api().open();
    flushSync();
    expect(field().value).toBe("hi @");
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada", "Grace", "Linus"]);
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("3 people");
    document.body.querySelectorAll<HTMLElement>('[role="option"]')[1]!.click();
    flushSync();
    expect(field().value).toBe("hi @Grace ");
    expect(onSelect).toHaveBeenCalledWith("Grace", expect.objectContaining({ trigger: "@", arguments: {} }));
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
  });

  it("capability(trigger-menu.editor) loads a trigger's items and reports loading", async () => {
    let answer: (items: string[]) => void = () => {};
    const harness = render<TriggerMenuApi>(Harness, { triggers: [{ char: "/", items: () => new Promise<string[]>((resolve) => (answer = resolve)) }] });
    harness.api().open();
    flushSync();
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("Loading");
    await new Promise((resolve) => setTimeout(resolve, 180));
    answer(["help", "heading"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["help", "heading"]);
  });

  it("uses a supplied session editor as the rich-editor seam", () => {
    const host = memoryEditor();
    render(Harness, { editor: host.editor, triggers: [{ char: "@", items: ["Ada", "Grace"] }] });
    host.write("@ad");
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada"]);
    document.body.querySelector<HTMLElement>('[role="option"]')!.click();
    flushSync();
    expect(host.text).toBe("@Ada ");
    expect(host.caret).toBe(5);
    expect(host.replacements).toBe(1);
  });

  it("does not open from a supplied editor while composition is active", () => {
    const host = memoryEditor();
    host.setComposing(true);
    render(Harness, { editor: host.editor, triggers: [{ char: "@", items: ["Ada"] }] });
    host.write("@");
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    host.setComposing(false);
    host.write("a");
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada"]);
  });

  it("capability(trigger-menu.controller) opens, closes, focuses and inserts through the editor-mode api()", () => {
    const harness = render<TriggerMenuApi>(Harness, { triggers: [{ char: "@", items: ["Ada"] }] });
    const api = harness.api();
    expect(api.isOpen()).toBe(false);
    api.open();
    flushSync();
    expect(api.isOpen()).toBe(true);
    expect(document.body.querySelector('[data-slot="content"]')).not.toBeNull();
    api.toggle();
    flushSync();
    expect(api.isOpen()).toBe(false);
    api.focus();
    expect(document.activeElement).toBe(field());
    api.open();
    flushSync();
    api.insert("hello");
    expect(field().value).toBe("hello");
  });

  it("respects a controlled editor open value", () => {
    const harness = render<TriggerMenuApi>(Harness, { open: false, triggers: [{ char: "@", items: ["Ada"] }] });
    harness.api().open();
    flushSync();
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    expect(harness.api().isOpen()).toBe(false);
  });

  it("capability(trigger-menu.controller) opens and closes the button's menu through api()", () => {
    const menu = render<TriggerMenuApi>(TriggerMenu, { triggerLabel: "Actions", items: [{ id: "copy", label: "Copy" }] });
    menu.api().open();
    flushSync();
    expect(menu.api().isOpen()).toBe(true);
    menu.api().close();
    flushSync();
    expect(menu.api().isOpen()).toBe(false);
    menu.api().focus();
    expect(document.activeElement?.textContent).toBe("Actions");
  });
});

describe("MentionMenu api", () => {
  it("capability(mention-menu.controller) returns the primitive's api from api()", () => {
    const menu = render<PrimitiveMentionMenuApi>(MentionMenu, { items: [{ id: "ada", label: "Ada" }], defaultText: "hello" });
    expect(menu.api().isOpen()).toBe(false);
    expect(menu.api().text()).toBe("hello");
  });
});
