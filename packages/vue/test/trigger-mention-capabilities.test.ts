// TriggerMenu's editor mode and controller, and MentionMenu's controller.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { h, nextTick } from "vue";
import type { VNode } from "vue";
import type { PrimitiveMentionMenuApi } from "@bevelo/core";
import type { TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
  TriggerMenuStatus,
} from "../src/trigger-menu";
import type { TriggerMenuApi, TriggerMenuDataItem } from "../src/trigger-menu";
import { MentionMenu } from "../src/mention-menu";

afterEach(() => {
  document.body.innerHTML = "";
});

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
    },
    select() {
      for (const listener of listeners) listener({ type: "selection" });
    },
  };
}

function panelOnly(): { default: () => VNode[] } {
  return {
    default: () => [
      h(TriggerMenuContent, null, () => [
        h(TriggerMenuList, null, {
          default: ({ items }: { items: readonly TriggerMenuDataItem[] }) =>
            items.map((item) => h(TriggerMenuItem, { key: item.value, value: item.value, label: item.label ?? item.value }, () => item.label)),
        }),
      ]),
    ],
  };
}

function people(): { default: () => VNode[] } {
  return {
    default: () => [
      h(TriggerMenuInput, { "aria-label": "Message" }),
      h(TriggerMenuContent, null, () => [
        h(TriggerMenuStatus, null, {
          default: (state: { loading: boolean; count: number }) => (state.loading ? "Loading" : `${state.count} people`),
        }),
        h(TriggerMenuEmpty, null, { default: (state: { query: string }) => `Nobody matches ${state.query}` }),
        h(TriggerMenuList, null, {
          default: ({ items }: { items: readonly TriggerMenuDataItem[] }) =>
            items.map((item) => h(TriggerMenuItem, { key: item.value, value: item.value, label: item.label ?? item.value }, () => item.label)),
        }),
      ]),
    ],
  };
}

describe("TriggerMenu editor mode", () => {
  it("capability(trigger-menu.editor) opens through the controller and writes the chosen item into the field", async () => {
    const onSelect = vi.fn();
    const controller: { api?: TriggerMenuApi } = {};
    const wrapper = mount(TriggerMenu, {
      props: { triggers: [{ char: "@", items: ["Ada", "Grace", "Linus"] }], onSelect, controller },
      slots: people(),
      attachTo: document.body,
    });
    await nextTick();
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    field().value = "hi ";
    field().setSelectionRange(3, 3);
    controller.api!.open();
    await nextTick();
    expect(field().value).toBe("hi @");
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada", "Grace", "Linus"]);
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("3 people");
    document.body.querySelectorAll<HTMLElement>('[role="option"]')[1]!.click();
    await nextTick();
    expect(field().value).toBe("hi @Grace ");
    expect(onSelect).toHaveBeenCalledWith("Grace", expect.objectContaining({ trigger: "@", arguments: {} }));
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    wrapper.unmount();
  });

  it("capability(trigger-menu.editor) loads a trigger's items and reports loading", async () => {
    let answer: (items: string[]) => void = () => {};
    const controller: { api?: TriggerMenuApi } = {};
    const wrapper = mount(TriggerMenu, {
      props: { triggers: [{ char: "/", items: () => new Promise<string[]>((resolve) => (answer = resolve)) }], controller },
      slots: people(),
      attachTo: document.body,
    });
    await nextTick();
    controller.api!.open();
    await nextTick();
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("Loading");
    await new Promise((resolve) => setTimeout(resolve, 180));
    answer(["help", "heading"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["help", "heading"]);
    wrapper.unmount();
  });

  it("uses a supplied session editor as the rich-editor seam", async () => {
    const host = memoryEditor();
    const wrapper = mount(TriggerMenu, {
      props: { editor: host.editor, triggers: [{ char: "@", items: ["Ada", "Grace"] }] },
      slots: panelOnly(),
      attachTo: document.body,
    });
    await nextTick();
    host.write("@ad");
    await nextTick();
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada"]);
    document.body.querySelector<HTMLElement>('[role="option"]')!.click();
    await nextTick();
    expect(host.text).toBe("@Ada ");
    expect(host.caret).toBe(5);
    expect(host.replacements).toBe(1);
    wrapper.unmount();
  });

  it("does not open from a supplied editor while composition is active", async () => {
    const host = memoryEditor();
    host.setComposing(true);
    const wrapper = mount(TriggerMenu, {
      props: { editor: host.editor, triggers: [{ char: "@", items: ["Ada"] }] },
      slots: panelOnly(),
      attachTo: document.body,
    });
    await nextTick();
    host.write("@");
    await nextTick();
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    host.setComposing(false);
    host.write("a");
    await nextTick();
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada"]);
    wrapper.unmount();
  });

  it("capability(trigger-menu.controller) opens, closes, focuses and inserts through the editor-mode api", async () => {
    const controller: { api?: TriggerMenuApi } = {};
    const wrapper = mount(TriggerMenu, {
      props: { triggers: [{ char: "@", items: ["Ada"] }], controller },
      slots: people(),
      attachTo: document.body,
    });
    await nextTick();
    const api = controller.api!;
    expect(api.isOpen()).toBe(false);
    api.open();
    await nextTick();
    expect(api.isOpen()).toBe(true);
    expect(document.body.querySelector('[data-slot="content"]')).not.toBeNull();
    api.toggle();
    await nextTick();
    expect(api.isOpen()).toBe(false);
    api.focus();
    expect(document.activeElement).toBe(field());
    api.open();
    api.insert("hello");
    expect(field().value).toBe("hello");
    wrapper.unmount();
    expect(controller.api).toBeUndefined();
  });

  it("respects a controlled editor open value and reports v-model updates", async () => {
    const controller: { api?: TriggerMenuApi } = {};
    const wrapper = mount(TriggerMenu, {
      props: { modelValue: false, triggers: [{ char: "@", items: ["Ada"] }], controller },
      slots: people(),
      attachTo: document.body,
    });
    await nextTick();
    controller.api!.open();
    await nextTick();
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    expect(controller.api!.isOpen()).toBe(false);
    expect(wrapper.emitted("update:modelValue")?.[0]).toEqual([true]);
    expect(wrapper.emitted("update:open")?.[0]).toEqual([true]);
    wrapper.unmount();
  });

  it("capability(trigger-menu.controller) opens and closes the button's menu", async () => {
    const controller: { api?: TriggerMenuApi } = {};
    const wrapper = mount(TriggerMenu, {
      props: { controller, triggerLabel: "Actions", items: [{ id: "copy", label: "Copy" }] },
      attachTo: document.body,
    });
    await nextTick();
    controller.api!.open();
    await nextTick();
    expect(controller.api!.isOpen()).toBe(true);
    controller.api!.close();
    await nextTick();
    expect(controller.api!.isOpen()).toBe(false);
    controller.api!.focus();
    expect(document.activeElement?.textContent).toBe("Actions");
    wrapper.unmount();
  });
});

describe("MentionMenu controller", () => {
  it("capability(mention-menu.controller) hands the primitive's api to the controller and to expose", async () => {
    const controller: { api?: PrimitiveMentionMenuApi } = {};
    const wrapper = mount(MentionMenu, {
      props: { controller, items: [{ id: "ada", label: "Ada" }], defaultText: "hello" },
      attachTo: document.body,
    });
    await nextTick();
    expect(controller.api?.isOpen()).toBe(false);
    expect((wrapper.vm as unknown as { api: PrimitiveMentionMenuApi }).api).toBe(controller.api);
    wrapper.unmount();
    expect(controller.api).toBeUndefined();
  });
});
