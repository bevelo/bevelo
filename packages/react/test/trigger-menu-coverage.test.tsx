import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuGroup,
  TriggerMenuGroupLabel,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuItemIcon,
  TriggerMenuList,
  TriggerMenuSeparator,
  TriggerMenuStatus,
  createTriggerMenuController,
  textFieldAdapter,
} from "../src/trigger-menu";
import {
  createTriggerFieldEditor,
  createTriggerSession,
} from "@bevelo/core/trigger-session";
import type { TriggerDefinition } from "@bevelo/core";
import type { TriggerEditorChange, TriggerSessionEditor } from "@bevelo/core/trigger-session";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mounts: Array<() => void> = [];

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  mounts.push(unmount);
  return { container, unmount };
}

afterEach(() => {
  for (const unmount of Array.from(mounts)) unmount();
  mounts = [];
  document.body.innerHTML = "";
  vi.useRealTimers();
});

function typeText(input: HTMLInputElement, value: string, caret = value.length): void {
  act(() => {
    input.dispatchEvent(new Event("compositionstart", { bubbles: true }));
    input.value = value;
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event("compositionend", { bubbles: true }));
  });
}

function key(target: EventTarget, k: string, init: KeyboardEventInit = {}): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
  });
}

function memoryEditor() {
  const element = document.createElement("div");
  element.contentEditable = "true";
  document.body.append(element);
  let text = "";
  let caret = 0;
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
    composing: () => false,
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
    write(inserted: string, user = true) {
      const start = caret;
      text = text.slice(0, caret) + inserted + text.slice(caret);
      caret += inserted.length;
      for (const listener of listeners) listener({ type: "input", range: { start, end: start }, inserted, user });
    },
  };
}

describe("TriggerMenu editor mode + parts", () => {
  it("opens on trigger char, filters, navigates, drills into arguments, handles Escape, and renders empty/status parts", async () => {
    const controller = createTriggerMenuController();
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const onQueryChange = vi.fn();
    const triggers: TriggerDefinition[] = [
      {
        char: "@",
        items: [
          { value: "ada", label: "Ada Lovelace" },
          { value: "grace", label: "Grace Hopper" },
          { value: "locked", label: "Locked", disabled: true },
        ],
      },
      {
        char: "/",
        items: [
          {
            value: "assign",
            label: "Assign",
            arguments: [{ name: "user", items: [{ value: "ada", label: "Ada" }] }],
          },
        ],
      },
    ];

    const view = render(
      <TriggerMenu
        triggers={triggers}
        controller={controller}
        onSelect={onSelect}
        onOpenChange={onOpenChange}
        onQueryChange={onQueryChange}
      >
        <TriggerMenuInput placeholder="Write..." />
        <TriggerMenuContent>
          <TriggerMenuStatus />
          <TriggerMenuHint>Choose an item</TriggerMenuHint>
          <TriggerMenuList>
            {(state) =>
              state.items.map((item) => (
                <TriggerMenuItem key={item.value} value={item.value} disabled={item.disabled}>
                  <TriggerMenuItemIcon>*</TriggerMenuItemIcon>
                  {item.label}
                </TriggerMenuItem>
              ))
            }
          </TriggerMenuList>
          <TriggerMenuEmpty>No matches</TriggerMenuEmpty>
        </TriggerMenuContent>
      </TriggerMenu>,
    );

    const input = view.container.querySelector("input")!;
    act(() => input.focus());
    typeText(input, "@");
    typeText(input, "@a");
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.anything());
    expect(onQueryChange).toHaveBeenCalled();

    key(input, "ArrowDown");
    key(input, "ArrowUp");
    key(input, "Escape");
    expect(view.container.querySelector('[data-slot="content"]')).toBeNull();

    // Open slash command with argument sub-level
    typeText(input, "/as");
    const row = view.container.querySelector<HTMLElement>('[role="option"]');
    expect(row).not.toBeNull();
    act(() => {
      row?.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      row?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });

    // Empty state on unmatched filter
    typeText(input, "@zzzz");
    expect(view.container.textContent).toContain("No matches");

    act(() => {
      controller.open({ trigger: "@" });
      controller.close();
    });
  });

  it("handles async trigger loading success/error and textFieldAdapter", async () => {
    vi.useFakeTimers();
    let fail = false;
    const asyncTriggers: TriggerDefinition[] = [
      {
        char: "#",
        items: async (query: string) => {
          if (fail) throw new Error("fetch failed");
          return [{ value: `tag-${query}`, label: `Tag ${query}` }];
        },
      },
    ];

    const rawInput = document.createElement("input");
    document.body.append(rawInput);
    const adapter = textFieldAdapter(rawInput);
    rawInput.value = "hello";
    rawInput.setSelectionRange(5, 5);
    adapter.focus();
    expect(adapter.textBefore(10)).toEqual({ text: "hello", offset: 0 });
    expect(adapter.caret()).toBe(5);

    const view = render(
      <TriggerMenu triggers={asyncTriggers} autoHighlight>
        <TriggerMenuInput render={(props) => <input {...props} data-custom-input="" />} />
        <TriggerMenuContent>
          <TriggerMenuStatus />
          <TriggerMenuGroup>
            <TriggerMenuGroupLabel>Tags</TriggerMenuGroupLabel>
            <TriggerMenuSeparator />
          </TriggerMenuGroup>
          <TriggerMenuList>
            {(s) => s.items.map((it) => <TriggerMenuItem key={it.value} value={it.value}>{it.label}</TriggerMenuItem>)}
          </TriggerMenuList>
        </TriggerMenuContent>
      </TriggerMenu>,
    );

    const inp = view.container.querySelector<HTMLInputElement>("[data-custom-input]")!;
    act(() => inp.focus());
    typeText(inp, "#ui");
    vi.runAllTimers();
    await Promise.resolve();
    await Promise.resolve();

    fail = true;
    typeText(inp, "#err");
    vi.runAllTimers();
    await Promise.resolve();
    await Promise.resolve();
  });

  it("uses textFieldAdapter as a native session editor", () => {
    const rawInput = document.createElement("input");
    document.body.append(rawInput);
    const view = render(
      <TriggerMenu editor={textFieldAdapter(rawInput)} triggers={[{ char: "@", items: ["Ada", "Grace"] }]}>
        <TriggerMenuContent>
          <TriggerMenuList>
            {(state) => state.items.map((item) => <TriggerMenuItem key={item.value} value={item.value}>{item.label}</TriggerMenuItem>)}
          </TriggerMenuList>
        </TriggerMenuContent>
      </TriggerMenu>,
    );

    act(() => rawInput.focus());
    typeText(rawInput, "@ad");
    const row = view.container.querySelector<HTMLElement>('[role="option"]');
    expect(row?.textContent).toBe("Ada");
    act(() => {
      row?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(rawInput.value).toBe("@Ada ");
    expect(rawInput.selectionStart).toBe(5);
  });

  it("uses a supplied session editor as the rich-editor seam", () => {
    const host = memoryEditor();
    const view = render(
      <TriggerMenu editor={host.editor} triggers={[{ char: "@", items: ["Ada", "Grace"] }]}>
        <TriggerMenuContent>
          <TriggerMenuList>
            {(state) => state.items.map((item) => <TriggerMenuItem key={item.value} value={item.value}>{item.label}</TriggerMenuItem>)}
          </TriggerMenuList>
        </TriggerMenuContent>
      </TriggerMenu>,
    );

    act(() => host.write("@ad"));
    const row = view.container.querySelector<HTMLElement>('[role="option"]');
    expect(row?.textContent).toBe("Ada");
    act(() => {
      row?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(host.text).toBe("@Ada ");
    expect(host.caret).toBe(5);
    expect(host.replacements).toBe(1);
  });
});

describe("createTriggerSession & createTriggerFieldEditor", () => {
  it("supports openAt, highlight, keyboard navigation, enter selection, and field editor methods", () => {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    const editor = createTriggerFieldEditor(input);
    const states: unknown[] = [];

    const session = createTriggerSession({
      triggers: () => [
        {
          char: "@",
          items: [
            { value: "alice", label: "Alice" },
            { value: "bob", label: "Bob" },
          ],
        },
      ],
      editor: () => editor,
      onState: (s) => states.push(s),
    });
    const stop = session.attach();

    expect(session.openAt("@")).toBe(true);
    expect(session.state().open).toBe(true);
    expect(session.anchorOffset()).not.toBeNull();
    session.notifyEmptyPart();
    session.highlight("bob");
    session.onKeyDown(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    session.onKeyDown(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }));
    session.choose("bob");
    expect(input.value).toContain("Bob");

    session.insert(" extra");
    expect(input.value).toContain("extra");
    session.close("imperative");
    expect(session.state().open).toBe(false);

    stop();
    session.dispose();
  });
});
