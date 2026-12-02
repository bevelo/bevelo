// The mention menu on Solid's headless path: the primitive owns the derivation,
// rows and insertion; Solid owns the field, the portalled panel and the caret
// anchor.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { MentionItem, MentionSelection } from "@bevelo/core";
import { MentionMenu } from "../src/mention-menu";

const people: MentionItem[] = [
  { id: "hollis", label: "Hollis Grant", description: "@hollis" },
  { id: "ines", label: "Ines Moreau", description: "@ines", keywords: ["designer"] },
  { id: "kofi", label: "Kofi Mensah", description: "@kofi", icon: { tag: "svg", attrs: {} } },
  { id: "tomasz", label: "Tomasz Wojcik", description: "@tomasz", disabled: true },
];

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const fieldOf = (root: HTMLElement): HTMLTextAreaElement | HTMLInputElement => {
  const found = root.querySelector<HTMLElement>('[role="combobox"]');
  if (!(found instanceof HTMLTextAreaElement) && !(found instanceof HTMLInputElement)) {
    throw new Error("no field");
  }
  return found;
};

const panel = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-slot="trigger-menu-content"]');

const rows = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[data-slot="trigger-menu-item"]'),
];

function type(field: HTMLTextAreaElement | HTMLInputElement, text: string): void {
  field.value = text;
  field.setSelectionRange(text.length, text.length);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function press(field: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  field.dispatchEvent(event);
  return event;
}

function pointerdown(target: Element): Event {
  const event = new Event("pointerdown", { bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("Solid MentionMenu", () => {
  it("renders a closed combobox field with the trigger it watches for", () => {
    const view = renderView(() => <MentionMenu items={people} label="Message" />);
    const root = view.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("data-slot")).toBe("mention-menu");
    expect(root.getAttribute("data-state")).toBe("closed");
    const field = fieldOf(view);
    expect(field.tagName).toBe("TEXTAREA");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(field.getAttribute("aria-autocomplete")).toBe("list");
    expect(field.getAttribute("aria-label")).toBe("Message");
    expect(field.getAttribute("data-slot")).toBe("trigger-menu-input");
    expect(panel()).toBeNull();
  });

  it("writes the initial text into the control", () => {
    const view = renderView(() => <MentionMenu items={people} defaultText="@an" />);
    expect(fieldOf(view).value).toBe("@an");
  });

  it("opens a portalled listbox and filters it", () => {
    const view = renderView(() => <MentionMenu items={people} label="Message" />);
    const field = fieldOf(view);
    type(field, "@");
    const host = panel();
    expect(host).not.toBeNull();
    // Solid's Portal owns one wrapper element inside the layer root, so the
    // panel is a descendant rather than a direct child.
    expect(host?.closest("[data-ui-layer-root]")).not.toBeNull();
    expect(host?.getAttribute("role")).toBe("listbox");
    expect(host?.getAttribute("aria-label")).toBe("Message suggestions");
    expect(rows()).toHaveLength(4);
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(field.getAttribute("aria-controls")).toBe(host?.id);
    expect(field.getAttribute("aria-activedescendant")).toBe(rows()[0]?.id);
    type(field, "@m");
    expect(rows().map((row) => row.getAttribute("data-value"))).toEqual([
      "ines",
      "kofi",
      "tomasz",
    ]);
  });

  it("moves the highlight, accepts with Enter and writes the insertion back", () => {
    const onSelect = vi.fn();
    const onTextChange = vi.fn();
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <MentionMenu
        items={people}
        onSelect={onSelect}
        onTextChange={onTextChange}
        onOpenChange={onOpenChange}
      />
    ));
    const field = fieldOf(view);
    field.focus();
    type(field, "hi @h");
    press(field, "ArrowDown");
    expect(field.getAttribute("aria-activedescendant")).toBe(rows()[1]?.id);
    press(field, "Enter");
    expect(panel()).toBeNull();
    const selection = onSelect.mock.calls[0]?.[0] as MentionSelection;
    expect(selection.item.id).toBe("kofi");
    expect(selection.text).toBe("hi @Kofi Mensah ");
    expect(selection.range).toEqual({ start: 3, end: 5 });
    expect(onTextChange).toHaveBeenLastCalledWith("hi @Kofi Mensah ");
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(fieldOf(view).value).toBe("hi @Kofi Mensah ");
    expect(fieldOf(view).selectionStart).toBe(16);
    expect(document.activeElement).toBe(fieldOf(view));
  });

  it("closes on Escape and keeps the dismissed word closed while it is typed on", () => {
    const view = renderView(() => <MentionMenu items={people} />);
    const field = fieldOf(view);
    type(field, "@h");
    const escape = press(field, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    type(field, "@ho");
    expect(panel()).toBeNull();
    type(field, "");
    type(field, "@k");
    expect(panel()).not.toBeNull();
  });

  it("closes on an outside press but not on a press in the field", () => {
    const view = renderView(() => <MentionMenu items={people} />);
    const field = fieldOf(view);
    type(field, "@h");
    pointerdown(field);
    expect(panel()).not.toBeNull();
    pointerdown(document.body);
    expect(panel()).toBeNull();
  });

  it("applies a controlled text when it changes", () => {
    const [text, setText] = createSignal<string | undefined>("@an");
    const view = renderView(() => <MentionMenu items={people} text={text()} />);
    const field = fieldOf(view);
    expect(field.value).toBe("@an");
    type(field, "@anno");
    expect(field.value).toBe("@anno");
    setText("cleared");
    expect(fieldOf(view).value).toBe("cleared");
    expect(panel()).toBeNull();
  });

  it("renders an input instead of a textarea when the field says so", () => {
    const view = renderView(() => <MentionMenu items={people} field="input" />);
    const field = fieldOf(view);
    expect(field.tagName).toBe("INPUT");
    expect(field.getAttribute("type")).toBe("text");
  });

  it("renders groups, the rule between them, the status and the empty row", () => {
    const view = renderView(() => (
      <MentionMenu
        items={[
          { id: "a", label: "Alpha", group: "Letters" },
          { id: "b", label: "Beta", group: "Letters" },
          { id: "c", label: "Gamma", group: "Other" },
        ]}
        status="Loading people"
      />
    ));
    const field = fieldOf(view);
    type(field, "@");
    expect(panel()?.querySelectorAll('[role="group"]')).toHaveLength(2);
    expect(panel()?.querySelector('[data-slot="trigger-menu-separator"]')?.getAttribute("role")).toBe(
      "none",
    );
    expect(panel()?.querySelector('[data-slot="trigger-menu-status"]')?.textContent).toBe(
      "Loading people",
    );
    type(field, "@zzz");
    expect(rows()).toHaveLength(0);
    expect(panel()?.querySelector('[data-slot="trigger-menu-empty"]')?.textContent).toBe(
      "No matches",
    );
  });

  it("reports the primitive through the ref channel", () => {
    let handle: any = null;
    const view = renderView(() => (
      <MentionMenu items={people} ref={(value) => (handle = value)} />
    ));
    expect(handle?.element).toBe(view.firstElementChild);
    expect(handle?.api.text()).toBe("");
    type(fieldOf(view), "@");
    expect(handle?.api.isOpen()).toBe(true);
  });
});
