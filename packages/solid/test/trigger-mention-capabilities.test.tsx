// TriggerMenu's editor mode and controller, and MentionMenu's controller.

import { For } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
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
import type { TriggerDefinition } from "../src/trigger-menu";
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

function type(text: string): void {
  const input = field();
  input.value = text;
  input.setSelectionRange(text.length, text.length);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function People(props: {
  triggers: readonly TriggerDefinition[];
  onSelect?: (value: string, details: unknown) => void;
  onQueryChange?: (query: string, details: unknown) => void;
  controller?: ReturnType<typeof createTriggerMenuController>;
}): JSX.Element {
  return (
    <TriggerMenu
      triggers={props.triggers}
      onSelect={props.onSelect}
      onQueryChange={props.onQueryChange}
      controller={props.controller}
    >
      <TriggerMenuInput aria-label="Message" />
      <TriggerMenuContent>
        <TriggerMenuStatus>{(state) => (state.loading ? "Loading" : `${state.count} people`)}</TriggerMenuStatus>
        <TriggerMenuEmpty>{(state) => (state.empty ? `Nobody matches ${state.query}` : null)}</TriggerMenuEmpty>
        <TriggerMenuList>
          {(state) => (
            <For each={state.items}>
              {(item) => (
                <TriggerMenuItem value={item.value} label={item.label}>
                  {item.label}
                </TriggerMenuItem>
              )}
            </For>
          )}
        </TriggerMenuList>
      </TriggerMenuContent>
    </TriggerMenu>
  );
}

describe("TriggerMenu editor mode", () => {
  it("capability(trigger-menu.editor) opens on a trigger, filters, and writes the chosen item into the field", () => {
    const onSelect = vi.fn();
    const onQueryChange = vi.fn();
    mount(() => (
      <People triggers={[{ char: "@", items: ["Ada", "Grace", "Linus"] }]} onSelect={onSelect} onQueryChange={onQueryChange} />
    ));
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
    type("hi @gr");
    expect(onQueryChange).toHaveBeenLastCalledWith("gr", { trigger: "@" });
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["Grace"]);
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("1 people");
    type("hi @zz");
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("Nobody matches zz");
    type("hi @gr");
    document.body.querySelector<HTMLElement>('[role="option"]')!.click();
    expect(field().value).toBe("hi Grace ");
    expect(onSelect).toHaveBeenCalledWith("Grace", expect.objectContaining({ trigger: "@", arguments: {} }));
    expect(document.body.querySelector('[data-slot="content"]')).toBeNull();
  });

  it("capability(trigger-menu.editor) loads a trigger's items and reports loading", async () => {
    let answer: (items: string[]) => void = () => {};
    mount(() => <People triggers={[{ char: "/", items: () => new Promise<string[]>((resolve) => (answer = resolve)) }]} />);
    type("/he");
    expect(document.body.querySelector('[role="status"]')?.textContent).toBe("Loading");
    answer(["help", "heading"]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent)).toEqual(["help", "heading"]);
  });

  it("capability(trigger-menu.controller) opens, closes, focuses and inserts through the editor-mode controller", () => {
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
    controller.insert("hello");
    expect(field().value).toBe("hello");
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
