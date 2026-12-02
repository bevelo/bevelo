// The mention menu on the headless path: the primitive owns the derivation,
// rows and insertion; React owns the field, the portalled panel and the caret
// anchor. These tests pin the markup the view-based component produced, the
// keyboard contract and the write-back after a choice.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { MentionItem, MentionSelection } from "@bevelo/core";
import { MentionMenu, createMentionMenuController } from "../src/mention-menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const people: MentionItem[] = [
  { id: "hollis", label: "Hollis Grant", description: "@hollis" },
  { id: "ines", label: "Ines Moreau", description: "@ines", keywords: ["designer"] },
  { id: "kofi", label: "Kofi Mensah", description: "@kofi", icon: { tag: "svg", attrs: {} } },
  { id: "tomasz", label: "Tomasz Wojcik", description: "@tomasz", disabled: true },
];

let container: HTMLDivElement | undefined;
const live: (() => void)[] = [];

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const unmount = () => {
    act(() => root.unmount());
    container?.remove();
  };
  live.push(unmount);
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      const index = live.indexOf(unmount);
      if (index !== -1) {
        live.splice(index, 1);
      }
      unmount();
    },
  };
}

afterEach(() => {
  for (const unmount of [...live]) {
    unmount();
  }
  live.length = 0;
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

/** Types into the field the way a browser does: value, caret, input event. */
function type(field: HTMLTextAreaElement | HTMLInputElement, text: string): void {
  act(() => {
    field.value = text;
    field.setSelectionRange(text.length, text.length);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(field: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    field.dispatchEvent(event);
  });
  return event;
}

function pointerdown(target: Element): Event {
  const event = new Event("pointerdown", { bubbles: true, composed: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("React MentionMenu", () => {
  it("renders a closed combobox field with the trigger it watches for", () => {
    const view = render(<MentionMenu items={people} label="Message" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("data-slot")).toBe("mention-menu");
    expect(root.getAttribute("data-part")).toBe("root");
    expect(root.getAttribute("data-state")).toBe("closed");
    const field = fieldOf(view.container);
    expect(field.tagName).toBe("TEXTAREA");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(field.getAttribute("aria-autocomplete")).toBe("list");
    expect(field.getAttribute("aria-haspopup")).toBe("listbox");
    expect(field.getAttribute("aria-label")).toBe("Message");
    expect(field.getAttribute("data-trigger")).toBe("@");
    expect(field.getAttribute("data-slot")).toBe("trigger-menu-input");
    expect(field.hasAttribute("aria-controls")).toBe(false);
    expect(panel()).toBeNull();
    view.unmount();
  });

  it("writes the initial text into the control", () => {
    const view = render(<MentionMenu items={people} defaultText="@an" />);
    expect(fieldOf(view.container).value).toBe("@an");
    view.unmount();
  });

  it("opens a portalled listbox as the trigger is typed and filters it", () => {
    const view = render(<MentionMenu items={people} label="Message" />);
    const field = fieldOf(view.container);
    type(field, "@");
    const host = panel();
    expect(host).not.toBeNull();
    expect(host?.parentElement?.hasAttribute("data-ui-layer-root")).toBe(true);
    expect(host?.getAttribute("role")).toBe("listbox");
    expect(host?.getAttribute("aria-label")).toBe("Message suggestions");
    expect(host?.style.position).toBe("fixed");
    expect(rows()).toHaveLength(4);
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(field.getAttribute("aria-controls")).toBe(host?.id);
    expect(field.getAttribute("aria-activedescendant")).toBe(rows()[0]?.id);
    expect(rows()[0]?.getAttribute("data-value")).toBe("hollis");
    expect(
      host?.querySelector('[data-slot="trigger-menu-item-icon"]')?.getAttribute("aria-hidden"),
    ).toBe("true");
    expect(host?.querySelector('[data-slot="trigger-menu-hint"]')?.textContent).toBe("@hollis");

    type(field, "@m");
    expect(rows().map((row) => row.getAttribute("data-value"))).toEqual([
      "ines",
      "kofi",
      "tomasz",
    ]);
    expect(
      host?.querySelector('[data-slot="trigger-menu-list"]')?.getAttribute("data-count"),
    ).toBe("3");
    view.unmount();
  });

  it("moves the highlight, accepts with Enter and writes the insertion back", () => {
    const onSelect = vi.fn();
    const onTextChange = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <MentionMenu
        items={people}
        onSelect={onSelect}
        onTextChange={onTextChange}
        onOpenChange={onOpenChange}
      />,
    );
    const field = fieldOf(view.container);
    act(() => field.focus());
    type(field, "hi @h");
    press(field, "ArrowDown");
    press(field, "ArrowDown");
    // "hi @h" matches Hollis and Kofi; the disabled Tomasz is not reachable.
    expect(field.getAttribute("aria-activedescendant")).toBe(rows()[1]?.id);
    press(field, "Enter");
    expect(panel()).toBeNull();
    const selection = onSelect.mock.calls[0]?.[0] as MentionSelection;
    expect(selection.item.id).toBe("kofi");
    expect(selection.text).toBe("hi @Kofi Mensah ");
    expect(selection.range).toEqual({ start: 3, end: 5 });
    expect(onTextChange).toHaveBeenLastCalledWith("hi @Kofi Mensah ");
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(fieldOf(view.container).value).toBe("hi @Kofi Mensah ");
    expect(fieldOf(view.container).selectionStart).toBe(16);
    expect(document.activeElement).toBe(fieldOf(view.container));
    view.unmount();
  });

  it("accepts a press on a suggestion without taking focus from the field", () => {
    const onSelect = vi.fn();
    const view = render(<MentionMenu items={people} onSelect={onSelect} />);
    const field = fieldOf(view.container);
    act(() => field.focus());
    type(field, "@k");
    const down = pointerdown(rows()[0] as HTMLElement);
    expect(down.defaultPrevented).toBe(true);
    act(() => {
      (rows()[0] as HTMLElement).dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(fieldOf(view.container).value).toBe("@Kofi Mensah ");
    expect(document.activeElement).toBe(fieldOf(view.container));
    view.unmount();
  });

  it("closes on Escape and keeps the dismissed word closed while it is typed on", () => {
    const view = render(<MentionMenu items={people} />);
    const field = fieldOf(view.container);
    type(field, "@h");
    const escape = press(field, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    type(field, "@ho");
    expect(panel()).toBeNull();
    type(field, "");
    type(field, "@k");
    expect(panel()).not.toBeNull();
    view.unmount();
  });

  it("closes on an outside press but not on a press in the field", () => {
    const view = render(<MentionMenu items={people} />);
    const field = fieldOf(view.container);
    type(field, "@h");
    pointerdown(field);
    expect(panel()).not.toBeNull();
    pointerdown(document.body);
    expect(panel()).toBeNull();
    view.unmount();
  });

  it("applies a controlled text when the prop changes, without fighting the caret", () => {
    const view = render(<MentionMenu items={people} text="@an" />);
    const field = fieldOf(view.container);
    expect(field.value).toBe("@an");
    type(field, "@anno");
    expect(field.value).toBe("@anno");
    view.rerender(<MentionMenu items={people} text="cleared" />);
    expect(fieldOf(view.container).value).toBe("cleared");
    expect(panel()).toBeNull();
    view.unmount();
  });

  it("renders an input instead of a textarea when the field says so", () => {
    const view = render(<MentionMenu items={people} field="input" />);
    const field = fieldOf(view.container);
    expect(field.tagName).toBe("INPUT");
    expect(field.getAttribute("type")).toBe("text");
    view.unmount();
  });

  it("renders a group heading, a rule between groups, the status and the empty row", () => {
    const view = render(
      <MentionMenu
        items={[
          { id: "a", label: "Alpha", group: "Letters" },
          { id: "b", label: "Beta", group: "Letters" },
          { id: "c", label: "Gamma", group: "Other" },
        ]}
        status="Loading people"
      />,
    );
    const field = fieldOf(view.container);
    type(field, "@");
    const groups = panel()?.querySelectorAll('[role="group"]');
    expect(groups).toHaveLength(2);
    expect(groups?.[0]?.getAttribute("aria-label")).toBe("Letters");
    expect(panel()?.querySelector('[data-slot="trigger-menu-group-label"]')?.textContent).toBe(
      "Letters",
    );
    expect(panel()?.querySelector('[data-slot="trigger-menu-separator"]')?.getAttribute("role")).toBe(
      "none",
    );
    const status = panel()?.querySelector('[data-slot="trigger-menu-status"]');
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("Loading people");
    type(field, "@zzz");
    expect(rows()).toHaveLength(0);
    expect(panel()?.querySelector('[data-slot="trigger-menu-empty"]')?.textContent).toBe(
      "No matches",
    );
    view.unmount();
  });

  it("server-renders the field with no panel", () => {
    const markup = renderToString(
      <MentionMenu items={people} label="Message" defaultText="@an" placeholder="Type @" />,
    );
    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('data-slot="trigger-menu-input"');
    expect(markup).toContain('placeholder="Type @"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).not.toContain("trigger-menu-content");
  });

  it("reports the primitive through the controller and hands ref the root", () => {
    const controller = createMentionMenuController();
    let element: HTMLElement | null = null;
    const view = render(
      <MentionMenu
        items={people}
        controller={controller}
        ref={(value) => {
          element = value;
        }}
        label="Message"
      />,
    );
    expect(element).toBe(view.container.firstElementChild);
    expect(controller.text()).toBe("");
    expect(controller.isOpen()).toBe(false);
    type(fieldOf(view.container), "@");
    expect(controller.isOpen()).toBe(true);
    view.unmount();
  });
});
