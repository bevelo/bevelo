// TriggerMenu's editor mode and api(), and MentionMenu's api().

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Harness from "./trigger-menu-harness.svelte";
import TriggerMenu from "../src/trigger-menu.svelte";
import MentionMenu from "../src/mention-menu.svelte";
import type { PrimitiveMentionMenuApi } from "@bevelo/core";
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

function type(text: string): void {
  const input = field();
  input.value = text;
  input.setSelectionRange(text.length, text.length);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

describe("TriggerMenu editor mode", () => {
  it("capability(trigger-menu.editor) opens on a trigger, filters, and writes the chosen item into the field", () => {
    const onSelect = vi.fn();
    const onQueryChange = vi.fn();
    render(Harness, { triggers: [{ char: "@", items: ["Ada", "Grace", "Linus"] }], onSelect, onQueryChange });
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    type("hi @gr");
    expect(onQueryChange).toHaveBeenLastCalledWith("gr", { trigger: "@" });
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Grace"]);
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("1 people");
    type("hi @zz");
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("Nobody matches zz");
    type("hi @gr");
    document.body.querySelector<HTMLElement>('[role="option"]')!.click();
    flushSync();
    expect(field().value).toBe("hi Grace ");
    expect(onSelect).toHaveBeenCalledWith("Grace", expect.objectContaining({ trigger: "@", arguments: {} }));
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
  });

  it("capability(trigger-menu.editor) loads a trigger's items and reports loading", async () => {
    let answer: (items: string[]) => void = () => {};
    render(Harness, { triggers: [{ char: "/", items: () => new Promise<string[]>((resolve) => (answer = resolve)) }] });
    type("/he");
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("Loading");
    answer(["help", "heading"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["help", "heading"]);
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
    api.insert("hello");
    expect(field().value).toBe("hello");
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
