// TriggerMenu's editor mode and controller, and MentionMenu's controller.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { h, nextTick } from "vue";
import type { VNode } from "vue";
import type { PrimitiveMentionMenuApi } from "@bevelo/core";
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

async function type(text: string): Promise<void> {
  const input = field();
  input.value = text;
  input.setSelectionRange(text.length, text.length);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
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
  it("capability(trigger-menu.editor) opens on a trigger, filters, and writes the chosen item into the field", async () => {
    const onSelect = vi.fn();
    const onQueryChange = vi.fn();
    const wrapper = mount(TriggerMenu, {
      props: { triggers: [{ char: "@", items: ["Ada", "Grace", "Linus"] }], onSelect, onQueryChange },
      slots: people(),
      attachTo: document.body,
    });
    await nextTick();
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    await type("hi @gr");
    expect(onQueryChange).toHaveBeenLastCalledWith("gr", { trigger: "@" });
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Grace"]);
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("1 people");
    await type("hi @zz");
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("Nobody matches zz");
    await type("hi @gr");
    document.body.querySelector<HTMLElement>('[role="option"]')!.click();
    await nextTick();
    expect(field().value).toBe("hi Grace ");
    expect(onSelect).toHaveBeenCalledWith("Grace", expect.objectContaining({ trigger: "@", arguments: {} }));
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    wrapper.unmount();
  });

  it("capability(trigger-menu.editor) loads a trigger's items and reports loading", async () => {
    let answer: (items: string[]) => void = () => {};
    const wrapper = mount(TriggerMenu, {
      props: { triggers: [{ char: "/", items: () => new Promise<string[]>((resolve) => (answer = resolve)) }] },
      slots: people(),
      attachTo: document.body,
    });
    await nextTick();
    await type("/he");
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("Loading");
    answer(["help", "heading"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["help", "heading"]);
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
    api.insert("hello");
    expect(field().value).toBe("hello");
    wrapper.unmount();
    expect(controller.api).toBeUndefined();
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
