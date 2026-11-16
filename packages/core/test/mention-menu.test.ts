import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  defaultMentionFilter,
  defaultMentionInsert,
  findMentionMatch,
  mentionMenu,
  replaceMention,
} from "../src/components/mention-menu";
import type { MentionItem, MentionMatch } from "../src/components/mention-menu";
import { flush } from "../src/signal";
import { toMarkup } from "../src/markup";

type Options = Parameters<typeof mentionMenu>[0];
type Instance = ReturnType<typeof mentionMenu>;

const people: MentionItem[] = [
  { id: "hollis", label: "Hollis Grant", description: "@hollis" },
  { id: "ines", label: "Ines Moreau", description: "@ines", keywords: ["designer"] },
  { id: "kofi", label: "Kofi Mensah", description: "@kofi", icon: { tag: "svg", attrs: {} } },
  { id: "tomasz", label: "Tomasz Wojcik", description: "@tomasz", disabled: true },
];

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = mentionMenu({ items: people, label: "Message", ...options });
  instances.push(instance);
  document.body.append(instance.element);
  return instance;
}

function last(): Instance {
  const instance = instances[instances.length - 1];
  if (instance === undefined) {
    throw new Error("nothing mounted");
  }
  return instance;
}

function fieldOf(instance: Instance): HTMLTextAreaElement | HTMLInputElement {
  const element = instance.element.querySelector('[role="combobox"]');
  if (!(element instanceof HTMLTextAreaElement) && !(element instanceof HTMLInputElement)) {
    throw new Error("the mention menu has no field");
  }
  return element;
}

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="trigger-menu-content"]');
}

function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="trigger-menu-item"]')];
}

function field(): HTMLTextAreaElement | HTMLInputElement {
  return fieldOf(last());
}

/** Types into the field: the value, then the caret at the end, then an input
 * event, which is the only thing a browser needs to fire. */
function type(text: string): void {
  const control = field();
  control.value = text;
  control.setSelectionRange(text.length, text.length);
  control.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

/** Moves the caret and lets the component see it, the way a platform does. */
function moveCaret(to: number): void {
  field().setSelectionRange(to, to);
  field().dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft", bubbles: true }));
  flush();
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  field().dispatchEvent(event);
  flush();
  return event;
}

function click(element: Element): void {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flush();
}

function pointerdown(element: Element): PointerEvent {
  const event = new PointerEvent("pointerdown", { bubbles: true, composed: true, cancelable: true });
  element.dispatchEvent(event);
  flush();
  return event;
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
});

describe("findMentionMatch", () => {
  it("finds a trigger at the start of the text", () => {
    expect(findMentionMatch("@ho", 3, "@")).toEqual({
      trigger: "@",
      start: 0,
      end: 3,
      query: "ho",
    });
  });

  it("finds a trigger that follows whitespace", () => {
    expect(findMentionMatch("hello @wo", 9, "@")?.start).toBe(6);
    expect(findMentionMatch("hello @wo", 9, "@")?.query).toBe("wo");
  });

  it("finds a trigger after a quote or a bracket", () => {
    expect(findMentionMatch("(@ho", 4, "@")?.start).toBe(1);
    expect(findMentionMatch("say \"@ho", 8, "@")?.start).toBe(5);
  });

  it("rejects a trigger typed mid-word", () => {
    expect(findMentionMatch("hi@there", 8, "@")).toBeNull();
  });

  it("rejects a match whose query is past a space", () => {
    expect(findMentionMatch("@ho llo", 7, "@")).toBeNull();
    expect(findMentionMatch("@ho ", 4, "@")).toBeNull();
  });

  it("reads only the text before the caret", () => {
    const match = findMentionMatch("@hollis there", 3, "@");
    expect(match?.query).toBe("ho");
    expect(match?.end).toBe(3);
  });

  it("honours a multi-character trigger", () => {
    expect(findMentionMatch("[[foo", 5, "[[")).toEqual({
      trigger: "[[",
      start: 0,
      end: 5,
      query: "foo",
    });
  });

  it("rejects an empty or whitespace trigger, and a caret inside the trigger", () => {
    expect(findMentionMatch("@ho", 3, "")).toBeNull();
    expect(findMentionMatch("@ho", 3, " ")).toBeNull();
    expect(findMentionMatch("[[foo", 1, "[[")).toBeNull();
  });

  it("clamps a caret outside the text", () => {
    expect(findMentionMatch("@ho", 99, "@")?.end).toBe(3);
    expect(findMentionMatch("@ho", -2, "@")).toBeNull();
  });
});

describe("replaceMention", () => {
  it("replaces the range and reports it with the caret", () => {
    const text = "hi @ho there";
    const match: MentionMatch = { trigger: "@", start: 3, end: 6, query: "ho" };
    const edit = replaceMention(text, match, "@Hollis ");
    expect(edit.text).toBe("hi @Hollis  there");
    expect(edit.range).toEqual({ start: 3, end: 6 });
    expect(edit.caret).toBe(11);
  });

  it("clamps a range that runs past the text", () => {
    const match: MentionMatch = { trigger: "@", start: 2, end: 90, query: "" };
    const edit = replaceMention("ab", match, "x");
    expect(edit.text).toBe("abx");
    expect(edit.range).toEqual({ start: 2, end: 2 });
    expect(edit.caret).toBe(3);
  });

  it("inserts the trigger, the label and a space by default", () => {
    const match: MentionMatch = { trigger: "@", start: 0, end: 2, query: "ho" };
    expect(defaultMentionInsert(people[0] as MentionItem, match)).toBe("@Hollis Grant ");
  });
});

describe("defaultMentionFilter", () => {
  it("matches a label substring case-insensitively", () => {
    expect(defaultMentionFilter({ id: "a", label: "Alpha" }, "AL")).toBe(true);
    expect(defaultMentionFilter({ id: "a", label: "Alpha" }, "zz")).toBe(false);
  });

  it("matches a keyword", () => {
    expect(defaultMentionFilter({ id: "a", label: "Pro", keywords: ["team"] }, "tea")).toBe(true);
  });

  it("matches everything for an empty query", () => {
    expect(defaultMentionFilter({ id: "a", label: "Alpha" }, "  ")).toBe(true);
  });
});

describe("mention menu rendering", () => {
  it("renders a closed combobox field with the trigger it watches for", () => {
    const instance = mount();
    const control = fieldOf(instance);
    expect(control.tagName.toLowerCase()).toBe("textarea");
    expect(control.getAttribute("role")).toBe("combobox");
    expect(control.getAttribute("aria-expanded")).toBe("false");
    expect(control.getAttribute("aria-autocomplete")).toBe("list");
    expect(control.getAttribute("aria-haspopup")).toBe("listbox");
    expect(control.getAttribute("aria-label")).toBe("Message");
    expect(control.getAttribute("data-trigger")).toBe("@");
    expect(control.getAttribute("data-slot")).toBe("trigger-menu-input");
    // The listbox exists only while the panel does, so nothing references it
    // while closed.
    expect(control.hasAttribute("aria-controls")).toBe(false);
    expect(control.hasAttribute("aria-activedescendant")).toBe(false);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(panel()).toBeNull();
  });

  it("writes the initial text into the control, which has no value attribute", () => {
    const instance = mount({ defaultText: "@an" });
    expect(fieldOf(instance).value).toBe("@an");
  });

  it("puts the panel under the layer root as a listbox, positioned below the caret", () => {
    mount();
    type("@");
    const host = panel();
    expect(host).not.toBeNull();
    expect(host?.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
    expect(host?.style.position).toBe("fixed");
    expect(host?.getAttribute("role")).toBe("listbox");
    expect(host?.getAttribute("aria-label")).toBe("Message suggestions");
    expect(host?.getAttribute("data-trigger")).toBe("@");
    expect(host?.getAttribute("data-placement")).toBe("bottom-start");
    expect(host?.style.transform).toContain("translate");
    expect(host?.querySelector('[data-slot="trigger-menu-list"]')).not.toBeNull();
    expect(rows()).toHaveLength(4);
  });

  it("renders an input instead of a textarea when the field says so", () => {
    const instance = mount({ field: "input" });
    expect(fieldOf(instance).tagName.toLowerCase()).toBe("input");
    expect(fieldOf(instance).getAttribute("type")).toBe("text");
  });

  it("renders a host status in a polite live region", () => {
    mount({ status: "Loading people" });
    type("@");
    const status = panel()?.querySelector('[data-slot="trigger-menu-status"]');
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("Loading people");
  });

  it("leaves the status region empty, with no children, when the host has none", () => {
    mount();
    type("@");
    const status = panel()?.querySelector('[data-slot="trigger-menu-status"]');
    expect(status?.childNodes).toHaveLength(0);
  });
});

describe("mention menu filtering and the active row", () => {
  it("opens as soon as the trigger is typed at a word boundary", () => {
    mount();
    expect(panel()).toBeNull();
    type("@");
    expect(panel()).not.toBeNull();
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(field().getAttribute("aria-controls")).toBe(panel()?.id);
  });

  it("does not open for a trigger typed mid-word", () => {
    mount();
    type("hi@there");
    expect(panel()).toBeNull();
  });

  it("filters as the query grows and names the first match", () => {
    mount();
    type("@m");
    const values = rows().map((row) => row.getAttribute("data-value"));
    expect(values).toEqual(["ines", "kofi", "tomasz"]);
    expect(panel()?.querySelector('[data-slot="trigger-menu-list"]')?.getAttribute("data-count")).toBe(
      "3",
    );
    expect(field().getAttribute("aria-activedescendant")).toBe(rows()[0]?.id);
  });

  it("uses the host's filter when one is given", () => {
    const filter = vi.fn((item: MentionItem, query: string) => item.id.startsWith(query));
    mount({ filter });
    type("@k");
    expect(filter).toHaveBeenCalled();
    expect(rows().map((row) => row.getAttribute("data-value"))).toEqual(["kofi"]);
  });

  it("shows the empty state and no rows when nothing matches", () => {
    mount();
    type("@zzz");
    expect(rows()).toHaveLength(0);
    const empty = panel()?.querySelector('[data-slot="trigger-menu-empty"]');
    expect(empty?.getAttribute("role")).toBe("status");
    expect(empty?.textContent).toBe("No matches");
    expect(field().hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("moves the highlight with the arrows and stops at the ends", () => {
    mount();
    type("@");
    expect(field().getAttribute("aria-activedescendant")).toBe(rows()[0]?.id);
    press("ArrowDown");
    expect(field().getAttribute("aria-activedescendant")).toBe(rows()[1]?.id);
    press("ArrowUp");
    press("ArrowUp");
    expect(field().getAttribute("aria-activedescendant")).toBe(rows()[0]?.id);
    press("ArrowDown");
    press("ArrowDown");
    // "Tomasz" is disabled, so the last usable row is the third one.
    press("ArrowDown");
    expect(field().getAttribute("aria-activedescendant")).toBe(rows()[2]?.id);
  });

  it("jumps to the ends with Home and End", () => {
    mount();
    type("@");
    press("End");
    expect(field().getAttribute("aria-activedescendant")).toBe(rows()[2]?.id);
    press("Home");
    expect(field().getAttribute("aria-activedescendant")).toBe(rows()[0]?.id);
    expect(press("End").defaultPrevented).toBe(true);
  });

  it("leaves the arrows to the caret while the panel is closed", () => {
    mount();
    expect(press("ArrowDown").defaultPrevented).toBe(false);
    expect(press("Home").defaultPrevented).toBe(false);
    expect(panel()).toBeNull();
  });
});

describe("mention menu insertion", () => {
  it("accepts the highlighted item with Enter and reports the range", () => {
    const onSelect = vi.fn();
    const onTextChange = vi.fn();
    const onOpenChange = vi.fn();
    const instance = mount({ onSelect, onTextChange, onOpenChange });
    fieldOf(instance).focus();
    type("hi @h");
    press("ArrowDown");
    press("ArrowDown");
    press("Enter");
    expect(onSelect).toHaveBeenCalledTimes(1);
    const selection = onSelect.mock.calls[0]?.[0] as {
      item: MentionItem;
      text: string;
      range: { start: number; end: number };
      caret: number;
    };
    expect(selection.item.id).toBe("kofi");
    expect(selection.text).toBe("hi @Kofi Mensah ");
    expect(selection.text.length).toBe(16);
    expect(selection.range).toEqual({ start: 3, end: 5 });
    expect(selection.caret).toBe(16);
    expect(onTextChange).toHaveBeenLastCalledWith("hi @Kofi Mensah ");
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(fieldOf(instance).value).toBe("hi @Kofi Mensah ");
    expect(instance.api.text()).toBe("hi @Kofi Mensah ");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(fieldOf(instance));
    expect(fieldOf(instance).selectionStart).toBe(16);
  });

  it("accepts the highlighted item with Tab", () => {
    const onSelect = vi.fn();
    mount({ onSelect });
    type("@ine");
    const event = press("Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("@Ines Moreau ");
  });

  it("accepts a press on a suggestion without taking focus from the field", () => {
    const onSelect = vi.fn();
    const instance = mount({ onSelect });
    fieldOf(instance).focus();
    type("@k");
    const down = pointerdown(rows()[0] as HTMLElement);
    expect(down.defaultPrevented).toBe(true);
    click(rows()[0] as HTMLElement);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(fieldOf(instance).value).toBe("@Kofi Mensah ");
    expect(document.activeElement).toBe(fieldOf(instance));
    expect(panel()).toBeNull();
  });

  it("uses the host's insertion when one is given", () => {
    const onSelect = vi.fn();
    mount({
      onSelect,
      insert: (item: MentionItem, match: MentionMatch) => match.trigger + item.id + " ",
    });
    type("@h");
    press("Enter");
    expect(field().value).toBe("@hollis ");
  });

  it("does not choose a disabled row, or accept one with Enter", () => {
    const onSelect = vi.fn();
    mount({ onSelect });
    type("@tomasz");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.getAttribute("aria-disabled")).toBe("true");
    press("Enter");
    expect(onSelect).not.toHaveBeenCalled();
    expect(panel()).not.toBeNull();
  });

  it("keeps Enter from inserting a newline while the panel is open", () => {
    mount();
    type("@");
    expect(press("Enter").defaultPrevented).toBe(true);
    // The press accepted the first row, so the panel is gone and the next Enter
    // is the field's own again.
    expect(panel()).toBeNull();
    expect(press("Enter").defaultPrevented).toBe(false);
  });

  it("lets Tab leave the field when the query matches nothing", () => {
    mount();
    type("@zzz");
    const event = press("Tab");
    expect(event.defaultPrevented).toBe(false);
    expect(panel()).toBeNull();
  });
});

describe("mention menu dismissal", () => {
  it("closes on Escape without inserting", () => {
    const onSelect = vi.fn();
    const onTextChange = vi.fn();
    mount({ onSelect, onTextChange });
    type("@ho");
    const event = press("Escape");
    expect(event.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onTextChange.mock.calls).toEqual([["@ho"]]);
    expect(field().value).toBe("@ho");
  });

  it("stays closed while the dismissed word is typed on, and opens again after the trigger is deleted", () => {
    mount();
    type("@h");
    press("Escape");
    type("@ho");
    expect(panel()).toBeNull();
    expect(field().getAttribute("aria-expanded")).toBe("false");
    // Deleting the trigger clears the dismissal, so the next one opens.
    type("");
    type("@k");
    expect(panel()).not.toBeNull();
  });

  it("closes when a space ends the word", () => {
    mount();
    type("@hollis");
    expect(panel()).not.toBeNull();
    type("@hollis ");
    expect(panel()).toBeNull();
  });

  it("closes when the caret leaves the trigger word", () => {
    mount();
    type("hi @ho");
    expect(panel()).not.toBeNull();
    moveCaret(1);
    expect(panel()).toBeNull();
    expect(field().getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on an outside press but not on a press in the field", () => {
    mount();
    type("@h");
    pointerdown(field());
    expect(panel()).not.toBeNull();
    pointerdown(document.body);
    expect(panel()).toBeNull();
  });

  it("closes when focus leaves the field", () => {
    mount();
    type("@h");
    expect(panel()).not.toBeNull();
    field().dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    flush();
    expect(panel()).toBeNull();
  });
});

describe("mention menu states", () => {
  it("does not open, type or choose while disabled", () => {
    const onSelect = vi.fn();
    const onTextChange = vi.fn();
    const instance = mount({ disabled: true, onSelect, onTextChange });
    const control = fieldOf(instance);
    expect(control.hasAttribute("disabled")).toBe(true);
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    type("@h");
    expect(panel()).toBeNull();
    expect(onTextChange).not.toHaveBeenCalled();
    press("Enter");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("takes the panel with it when the field becomes disabled", () => {
    mount();
    type("@h");
    expect(panel()).not.toBeNull();
    last().update({ items: people, label: "Message", disabled: true });
    flush();
    expect(panel()).toBeNull();
  });

  it("renders a group heading, a rule between groups, an icon and a hint", () => {
    mount({
      items: [
        { id: "a", label: "Alpha", group: "Letters", description: "@a", icon: { tag: "svg", attrs: {} } },
        { id: "b", label: "Beta", group: "Letters" },
        { id: "c", label: "Gamma", group: "Other" },
      ],
    });
    type("@");
    const groups = panel()?.querySelectorAll('[role="group"]');
    expect(groups).toHaveLength(2);
    expect(groups?.[0]?.getAttribute("aria-label")).toBe("Letters");
    const label = panel()?.querySelector('[data-slot="trigger-menu-group-label"]');
    expect(label?.textContent).toBe("Letters");
    expect(label?.getAttribute("aria-hidden")).toBe("true");
    const separator = panel()?.querySelector('[data-slot="trigger-menu-separator"]');
    expect(separator?.getAttribute("aria-hidden")).toBe("true");
    expect(separator?.getAttribute("role")).toBe("none");
    expect(panel()?.querySelector('[data-slot="trigger-menu-item-icon"]')?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(panel()?.querySelector('[data-slot="trigger-menu-hint"]')?.textContent).toBe("@a");
  });

  it("drops a group whose rows were all filtered out", () => {
    mount({
      items: [
        { id: "a", label: "Alpha", group: "Letters" },
        { id: "b", label: "Beta", group: "Other" },
      ],
    });
    type("@be");
    expect(panel()?.querySelectorAll('[role="group"]')).toHaveLength(1);
    expect(panel()?.querySelector('[data-slot="trigger-menu-separator"]')).toBeNull();
  });

  it("shows the controlled text and reports every keystroke", () => {
    const onTextChange = vi.fn();
    const instance = mount({ text: "@an", onTextChange });
    expect(fieldOf(instance).value).toBe("@an");
    type("@ann");
    expect(onTextChange).toHaveBeenLastCalledWith("@ann");
  });

  it("applies a controlled text when the prop changes, without fighting the caret", () => {
    const instance = mount({ text: "@an" });
    type("@anno");
    expect(fieldOf(instance).value).toBe("@anno");
    instance.update({ items: people, label: "Message", text: "cleared" });
    flush();
    expect(fieldOf(instance).value).toBe("cleared");
    expect(panel()).toBeNull();
  });

  it("reports an opening and a closing through onOpenChange", () => {
    const onOpenChange = vi.fn();
    mount({ onOpenChange });
    type("@");
    type("");
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });
});

describe("mention menu api and ARIA", () => {
  it("exposes the text, the open state, the active item and focus", () => {
    const instance = mount();
    expect(instance.api.text()).toBe("");
    expect(instance.api.isOpen()).toBe(false);
    type("@");
    expect(instance.api.isOpen()).toBe(true);
    expect(instance.api.activeItem()).toBe("hollis");
    instance.api.close();
    flush();
    expect(instance.api.isOpen()).toBe(false);
    instance.api.open();
    flush();
    expect(instance.api.isOpen()).toBe(true);
    instance.api.focus();
    expect(document.activeElement).toBe(fieldOf(instance));
    instance.api.focus();
    expect(instance.api.text()).toBe("@");
  });

  it("wires the references it publishes so every one of them resolves", () => {
    const instance = mount({ id: "message" });
    type("@");
    const control = fieldOf(instance);
    expect(control.id).toBe("message");
    const listbox = control.getAttribute("aria-controls");
    expect(listbox).not.toBeNull();
    expect(document.getElementById(listbox ?? "")).not.toBeNull();
    const active = control.getAttribute("aria-activedescendant");
    expect(active).not.toBeNull();
    const option = document.getElementById(active ?? "");
    expect(option?.getAttribute("role")).toBe("option");
    expect(option?.getAttribute("aria-selected")).toBe("true");
    expect(rows()[0]?.id).toBe(active);
    // Every option id is the panel's listbox plus a stable index.
    expect(option?.closest('[role="listbox"]')).toBe(panel());
  });

  it("adds the field to the document it belongs to and removes its anchor on dispose", () => {
    const instance = mount();
    type("@");
    expect(document.querySelector("[data-mention-anchor]")).not.toBeNull();
    instance.dispose();
    instances = instances.filter((candidate) => candidate !== instance);
    expect(document.querySelector("[data-mention-anchor]")).toBeNull();
    expect(panel()).toBeNull();
  });

  it("server-renders the field with no DOM", () => {
    const pass = mentionMenu.describe({ items: people, label: "Message", placeholder: "Type @" });
    try {
      const markup = toMarkup(pass.description);
      expect(markup).toContain('role="combobox"');
      expect(markup).toContain('data-slot="trigger-menu-input"');
      expect(markup).toContain('placeholder="Type @"');
      expect(markup).toContain('aria-expanded="false"');
      expect(markup).not.toContain("trigger-menu-content");
    } finally {
      pass.dispose();
    }
  });
});
