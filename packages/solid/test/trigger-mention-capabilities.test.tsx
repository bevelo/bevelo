// TriggerMenu's editor mode and controller, and MentionMenu's controller.

import { For } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
  TriggerMenuStatus,
  createTriggerMenuController,
} from "../src/trigger-menu";
import type { TriggerMenuDataItem } from "../src/trigger-menu";
import { MentionMenu, createMentionMenuController } from "../src/mention-menu";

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

function itemRows(state: { readonly items: readonly TriggerMenuDataItem[] }): JSX.Element {
  return (
    <For each={state.items}>
      {(item) => (
        <TriggerMenuItem value={item.value} label={item.label ?? item.value}>
          {item.label ?? item.value}
        </TriggerMenuItem>
      )}
    </For>
  );
}

function PanelOnly(): JSX.Element {
  return (
    <TriggerMenuContent>
      <TriggerMenuList>{(state) => itemRows(state)}</TriggerMenuList>
    </TriggerMenuContent>
  );
}

function People(props: {
  triggers: readonly import("../src/trigger-menu").TriggerDefinition[];
  open?: boolean | undefined;
  onSelect?: (value: string, details: unknown) => void;
  onQueryChange?: (query: string, details: unknown) => void;
  controller?: ReturnType<typeof createTriggerMenuController>;
}): JSX.Element {
  return (
    <TriggerMenu
      triggers={props.triggers}
      open={props.open}
      onSelect={props.onSelect}
      onQueryChange={props.onQueryChange}
      controller={props.controller}
    >
      <TriggerMenuInput aria-label="Message" />
      <TriggerMenuContent>
        <TriggerMenuStatus>{(state) => (state.loading ? "Loading" : `${state.count} people`)}</TriggerMenuStatus>
        <TriggerMenuEmpty>{(state) => (state.empty ? `Nobody matches ${state.query}` : null)}</TriggerMenuEmpty>
        <TriggerMenuList>{(state) => itemRows(state)}</TriggerMenuList>
      </TriggerMenuContent>
    </TriggerMenu>
  );
}

describe("TriggerMenu editor mode", () => {
  it("capability(trigger-menu.editor) opens through the controller and writes the chosen item into the field", () => {
    const onSelect = vi.fn();
    const controller = createTriggerMenuController();
    mount(() => <People triggers={[{ char: "@", items: ["Ada", "Grace", "Linus"] }]} onSelect={onSelect} controller={controller} />);
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    field().value = "hi ";
    field().setSelectionRange(3, 3);
    controller.open();
    expect(field().value).toBe("hi @");
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada", "Grace", "Linus"]);
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("3 people");
    document.body.querySelectorAll<HTMLElement>('[role="option"]')[1]!.click();
    expect(field().value).toBe("hi @Grace ");
    expect(onSelect).toHaveBeenCalledWith("Grace", expect.objectContaining({ trigger: "@", arguments: {} }));
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
  });

  it("capability(trigger-menu.editor) loads a trigger's items and reports loading", async () => {
    let answer: (items: string[]) => void = () => {};
    const controller = createTriggerMenuController();
    mount(() => <People triggers={[{ char: "/", items: () => new Promise<string[]>((resolve) => (answer = resolve)) }]} controller={controller} />);
    controller.open();
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("Loading");
    await new Promise((resolve) => setTimeout(resolve, 180));
    answer(["help", "heading"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["help", "heading"]);
  });

  it("uses a supplied session editor as the rich-editor seam", () => {
    const host = memoryEditor();
    mount(() => (
      <TriggerMenu editor={host.editor} triggers={[{ char: "@", items: ["Ada", "Grace"] }]}>
        <PanelOnly />
      </TriggerMenu>
    ));
    host.write("@ad");
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada"]);
    document.body.querySelector<HTMLElement>('[role="option"]')!.click();
    expect(host.text).toBe("@Ada ");
    expect(host.caret).toBe(5);
    expect(host.replacements).toBe(1);
  });

  it("does not open from a supplied editor while composition is active", () => {
    const host = memoryEditor();
    host.setComposing(true);
    mount(() => (
      <TriggerMenu editor={host.editor} triggers={[{ char: "@", items: ["Ada"] }]}>
        <PanelOnly />
      </TriggerMenu>
    ));
    host.write("@");
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    host.setComposing(false);
    host.write("a");
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Ada"]);
  });

  it("capability(trigger-menu.controller) opens, closes, focuses and inserts through the editor-mode api", () => {
    const controller = createTriggerMenuController();
    mount(() => <People triggers={[{ char: "@", items: ["Ada"] }]} controller={controller} />);
    expect(controller.isOpen()).toBe(false);
    controller.open();
    expect(controller.isOpen()).toBe(true);
    expect(document.body.querySelector('[data-slot="content"]')).not.toBeNull();
    controller.toggle();
    expect(controller.isOpen()).toBe(false);
    controller.focus();
    expect(document.activeElement).toBe(field());
    controller.open();
    controller.insert("hello");
    expect(field().value).toBe("hello");
  });

  it("respects a controlled editor open value", () => {
    const controller = createTriggerMenuController();
    mount(() => <People open={false} triggers={[{ char: "@", items: ["Ada"] }]} controller={controller} />);
    controller.open();
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    expect(controller.isOpen()).toBe(false);
  });

  it("capability(trigger-menu.controller) opens and closes the button's menu", () => {
    const controller = createTriggerMenuController();
    mount(() => <TriggerMenu controller={controller} triggerLabel="Actions" items={[{ id: "copy", label: "Copy" }]} />);
    controller.open();
    expect(controller.isOpen()).toBe(true);
    controller.close();
    expect(controller.isOpen()).toBe(false);
    controller.focus();
    expect(document.activeElement?.textContent).toBe("Actions");
  });
});

describe("MentionMenu controller", () => {
  it("capability(mention-menu.controller) attaches the primitive's api while mounted", () => {
    const controller = createMentionMenuController();
    mount(() => <MentionMenu controller={controller} items={[{ id: "ada", label: "Ada" }]} defaultText="hello" />);
    expect(controller.isOpen()).toBe(false);
    expect(controller.text()).toBe("hello");
    dispose?.();
    dispose = undefined;
    expect(() => controller.isOpen()).toThrow();
  });
});
