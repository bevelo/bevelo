// An autocomplete: a text field with a suggestion list, for a value the host
// already has as plain strings.
//
// It is a combobox, so it follows the same rules command's palette does: focus
// stays in the input and the highlighted suggestion is published through
// aria-activedescendant. What differs is what the field means. A command palette
// searches commands; an autocomplete *is* a value field whose text doubles as
// the search query. Three decisions follow from that:
//
// 1. Text and value are separate facts. Typing changes the text (and is reported
//    through onInput); choosing a suggestion changes the value (reported
//    through onChange) and, when the text is not controlled, fills the field
//    with it. Conflating them is what makes autocompletes fight their host.
// 2. After a choice the text equals the value, so the filter switches to "show
//    everything" rather than filtering the list by the value that was just
//    picked. Without that rule reopening the popup would always show one row.
// 3. `value` and `query` are controlled the way dialog's `open` is: a present
//    prop is the truth, an absent one leaves the state to the machine. A
//    controlled query therefore means the host, not the component, decides what
//    the field shows after a choice.
//
// Home/End follow the same split: they are the caret's keys until the popup is
// open, and only then do they move the highlight (the combobox rule, bug #6).
//
// Closing on blur is handled with focusout and the popup swallows pointerdown so
// a click on a suggestion cannot blur the input before the click lands. The
// popup is a sibling of the input, not portalled: a suggestion list is part of
// the field's box, and clipping it is the stylesheet's job.
//
// The filter and the keyboard model are foundation/lists': filter.ts decides
// which suggestions a query leaves and how "café" folds, keyboard.ts decides
// which key moves the highlight, how far, and when Home/End stop being the
// caret's. This file decides what the field means — text vs value, and that the
// text's own value is not a query.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { filterItems, listIntent, matchesQuery, moveTarget } from "../foundation/lists";
import type { ListStep } from "../foundation/lists";
import { instanceIdFor, lazyInstanceId } from "../id";
import type { Child } from "../render";
import { atom } from "../signal";

/** Decides whether an option matches the typed text. */
export type AutocompleteFilter = (option: string, query: string) => boolean;

/** The default match: filter.ts' folded substring test, so "cafe" reaches
 * "Café"; an empty query matches everything. */
export const defaultAutocompleteFilter: AutocompleteFilter = (option, query) =>
  matchesQuery(option, query.trim());

/** The filtering contract, exported so a host can show its own count. */
export function filterOptions(
  options: readonly string[],
  query: string,
  filter: AutocompleteFilter = defaultAutocompleteFilter,
): string[] {
  const needle = query.trim();
  if (needle === "") {
    return [...options];
  }
  // The default is filter.ts' match; a host's predicate is asked the query as it
  // was typed, which is the contract this function has always had.
  return filter === defaultAutocompleteFilter
    ? filterItems(options, needle, (option) => option)
    : options.filter((option) => filter(option, query));
}

/** Why the popup opened or closed, reported in no callback today; kept named so
 * a host's own analytics can mirror the component's vocabulary. */
export type AutocompleteReason =
  | "focus"
  | "input"
  | "keyboard"
  | "select"
  | "escape-key"
  | "blur"
  | "trigger-press"
  | "clear-press"
  | "imperative";

/** The imperative surface an adapter exposes. */
export interface AutocompleteApi {
  /** The committed value, controlled or internal. */
  value(): string;
  /** The text currently in the field. */
  text(): string;
  isOpen(): boolean;
  open(): void;
  close(): void;
  /** Commits a value exactly as choosing it from the list would. */
  setValue(value: string): void;
}

type AutocompleteStates = "closed" | "open";

interface AutocompleteContext {
  readonly value: string;
  readonly text: string;
}

interface AutocompleteEvents {
  open: { reason: AutocompleteReason };
  close: { reason: AutocompleteReason };
  type: { text: string };
  clear: { reason: AutocompleteReason };
  select: { option: string };
  /** A controlled value arriving as a value; never reported back. */
  syncValue: { value: string };
}

export const autocomplete = defineComponent({
  name: "autocomplete",
  props: {
    /** A present value makes the field's value controlled. */
    value: prop.data<string>(),
    /** The value before the host controls it. */
    defaultValue: prop.text(""),
    /** A present value makes the field's text controlled. */
    query: prop.data<string>(),
    /** The suggestions, in the order the host wants them. */
    options: prop.list<string>([]),
    /** The field's accessible name. */
    label: prop.text(""),
    /** Renders a visible `<label>` for the field. The reference's
     * `AutocompleteLabel` is a part its host adds, so this is an opt-in. */
    showLabel: prop.boolean(false),
    /** Renders the reference's trigger button that opens and closes the
     * suggestions. It stays out of the tab order; the field does the work. */
    trigger: prop.boolean(false),
    /** Icons for suggestions, keyed by the suggestion's value. The reference's
     * `AutocompleteItemIcon` is a part its host adds inside an item; here the
     * value is a string, so the host opts in with this map. */
    optionIcons: prop.data<Record<string, Child>>(),
    /** Disables typing, opening and selection. */
    disabled: prop.boolean(false),
    /** Shows a loading status instead of suggestions. */
    loading: prop.boolean(false),
    /** Reports a committed value. */
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
    /** Reports every keystroke, including text the host controls. */
    onInput: prop.fn<(query: string) => void>().aliasedAs("onQueryChange"),
    /** Overrides the case-insensitive substring match. */
    filter: prop.fn<AutocompleteFilter>(),
    /** Id prefix for the field, popup and listbox. Pass it for a stable id in
     * server-rendered output; generated when absent. */
    id: prop.text(""),
  },
  setup({ props, machine, scope }) {
    // One id per instance, allocated on first use so a host id costs no counter
    // value. Every element that needs one derives from it, which is what keeps
    // the input's aria-controls and aria-activedescendant resolvable.
    const autoId = lazyInstanceId("autocomplete");
    const uid = (): string => instanceIdFor(props.peek().id, autoId);
    const listboxId = (): string => uid() + "-listbox";
    const popupId = (): string => uid() + "-popup";
    const inputId = (): string => uid() + "-input";

    let input: HTMLInputElement | undefined;
    let mounted = false;

    const activeOption = atom<string | undefined>(undefined);

    const initialValue = props.peek().value ?? props.peek().defaultValue;
    const initialText = props.peek().query ?? initialValue;

    const m = machine<AutocompleteStates, AutocompleteContext, AutocompleteEvents>({
      initial: "closed",
      create: () => ({ value: initialValue, text: initialText }),
      states: {
        closed: {
          on: {
            open: { to: "open" },
            type: { to: "open", assign: (context, event) => ({ ...context, text: event.text }) },
            clear: {
              to: "closed",
              assign: () => ({ value: "", text: "" }),
            },
            select: {
              to: "closed",
              assign: (_context, event) => ({ value: event.option, text: event.option }),
            },
            // Only a differing value is a transition, so a host re-rendering with
            // the same value never resets text the user is typing into.
            syncValue: {
              guard: (context, event) => event.value !== context.value,
              to: "closed",
              assign: (_context, event) => ({ value: event.value, text: event.value }),
            },
          },
        },
        open: {
          on: {
            close: { to: "closed" },
            type: { to: "open", assign: (context, event) => ({ ...context, text: event.text }) },
            clear: {
              to: "closed",
              assign: () => ({ value: "", text: "" }),
            },
            select: {
              to: "closed",
              assign: (_context, event) => ({ value: event.option, text: event.option }),
            },
            syncValue: {
              guard: (context, event) => event.value !== context.value,
              to: "open",
              assign: (_context, event) => ({ value: event.value, text: event.value }),
            },
          },
        },
      },
    });

    // The uncontrolled value is the machine's; the controlled value is the prop.
    scope.effect(() => {
      const controlled = props().value;
      if (controlled !== undefined) {
        m.send("syncValue", { value: controlled });
      }
    });

    const resolvedValue = (): string => props.peek().value ?? m.context.peek().value;
    const resolvedText = (): string => props.peek().query ?? m.context.peek().text;
    const isOpenNow = (): boolean => m.state.peek() === "open";

    /**
     * What the field is searching for.
     *
     * After a choice the text is the value; filtering by it would show the one
     * row the user just picked, so the filter opens up instead.
     */
    const searchText = (): string => {
      const text = resolvedText();
      return text === resolvedValue() ? "" : text;
    };

    const visibleOptions = (): string[] =>
      filterOptions(
        props.peek().options,
        searchText(),
        props.peek().filter ?? defaultAutocompleteFilter,
      );

    const optionId = (index: number): string => uid() + "-option-" + String(index);

    /** The active row's index, or -1 when no row is highlighted. */
    const activeIndexOf = (visible: readonly string[]): number => {
      const current = activeOption.peek();
      if (current === undefined) {
        return -1;
      }
      return visible.findIndex((option) => option === current);
    };

    const openPopup = (reason: AutocompleteReason): void => {
      if (props.peek().disabled || isOpenNow()) {
        return;
      }
      m.send("open", { reason });
    };

    const closePopup = (reason: AutocompleteReason): void => {
      if (!isOpenNow()) {
        return;
      }
      activeOption.set(undefined);
      m.send("close", { reason });
    };

    const selectOption = (option: string): void => {
      const current = props.peek();
      if (current.disabled) {
        return;
      }
      activeOption.set(undefined);
      m.send("select", { option });
      current.onChange?.(option);
    };

    /** Empties the field and the value; empty text is the autocomplete's
     * cleared state, so it reports the empty string like any other choice. */
    const clear = (): void => {
      if (props.peek().disabled) {
        return;
      }
      m.send("clear", { reason: "clear-press" });
      props.peek().onChange?.("");
      props.peek().onInput?.("");
      input?.focus();
    };

    const toggleFromTrigger = (): void => {
      if (props.peek().disabled) {
        return;
      }
      if (isOpenNow()) {
        closePopup("trigger-press");
      } else {
        openPopup("trigger-press");
      }
      input?.focus();
    };

    /** One step of the list's keyboard model: a count of rows, or an end.
     * A suggestion is its own id, so keyboard.ts' `moveTarget` navigates the
     * strings directly — no position to map back from. */
    const move = (step: ListStep): void => {
      if (props.peek().disabled) {
        return;
      }
      const visible = visibleOptions();
      if (visible.length === 0) {
        return;
      }
      openPopup("keyboard");
      const rows = visible.map((option) => ({ id: option }));
      const target = moveTarget(rows, activeOption.peek() ?? null, step, { wrap: false });
      if (target !== null) {
        activeOption.set(target);
      }
    };

    const chooseActive = (): void => {
      const visible = visibleOptions();
      const index = activeIndexOf(visible);
      const candidate = index === -1 ? undefined : visible[index];
      if (candidate !== undefined) {
        selectOption(candidate);
      }
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
        return;
      }
      const open = isOpenNow();
      const key = event.key;
      // Home and End belong to the text caret while the popup is closed; only an
      // open list has options for them to jump between. keyboard.ts owns that
      // switch as `homeEnd`.
      const intent = listIntent(event, { homeEnd: open });
      if (intent === undefined) {
        if (key === "Escape" || key === "Esc") {
          closePopup("escape-key");
          event.preventDefault();
        }
        return;
      }
      if (intent.kind === "type") {
        // The field types it.
        return;
      }
      if (intent.kind === "activate") {
        if (key === " " || key === "Spacebar") {
          // A space in the field is a space in the text being searched.
          return;
        }
        event.preventDefault();
        chooseActive();
        return;
      }
      // A move. Closed, only an arrow has a list to move through: Home, End and
      // the page keys stay the caret's until the popup opens.
      if (!open && key !== "ArrowDown" && key !== "ArrowUp") {
        return;
      }
      event.preventDefault();
      move(intent.step);
    };

    const onInput = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement) || props.peek().disabled) {
        return;
      }
      const text = target.value;
      // The machine records the text even when the query prop controls it: the
      // record is the uncontrolled fallback, and the view reads the prop first.
      m.send("type", { text });
      props.peek().onInput?.(text);
      activeOption.set(undefined);
    };

    /**
     * Brings the input's value property in line with the rendered text. The
     * description tree can only write the `value` attribute, and a dirty input
     * ignores it, so the property is synced after every patch.
     */
    const sync = (): void => {
      if (!mounted || !input) {
        return;
      }
      const text = resolvedText();
      if (input.value !== text) {
        input.value = text;
      }
    };

    return {
      api: {
        value: resolvedValue,
        text: resolvedText,
        isOpen: isOpenNow,
        open: () => {
          if (!props.peek().disabled) {
            m.send("open", { reason: "imperative" });
          }
        },
        close: () => closePopup("imperative"),
        setValue(value: string) {
          selectOption(value);
        },
      },
      mount(element) {
        mounted = true;
        const onFocusOut = (event: Event): void => {
          const next = event instanceof FocusEvent ? event.relatedTarget : null;
          if (next instanceof Node && element.contains(next)) {
            return;
          }
          closePopup("blur");
        };
        element.addEventListener("focusout", onFocusOut);
        sync();
        return () => {
          mounted = false;
          element.removeEventListener("focusout", onFocusOut);
          input = undefined;
        };
      },
      view() {
        const current = props();
        const open = m.state() === "open";
        const text = current.query ?? m.context().text;
        const value = current.value ?? m.context().value;
        const visible = filterOptions(
          current.options,
          text === value ? "" : text,
          current.filter ?? defaultAutocompleteFilter,
        );
        const icons = current.optionIcons;
        const iconOf = (option: string): Child =>
          icons === undefined ? undefined : icons[option];
        const active = activeOption();
        const activeIndex =
          active === undefined ? -1 : visible.findIndex((option) => option === active);
        const activeDescendant =
          open && activeIndex !== -1 ? optionId(activeIndex) : undefined;

        // Nothing is rendered while closed: a suggestion list nobody can see is
        // a subtree to patch on every keystroke for no consumer, and `hidden`
        // already keeps it out of the accessibility tree when open.
        const popupChildren: Child[] = [];
        if (!open) {
          // The popup element stays mounted (its id is the input's aria-controls)
          // but carries no rows.
        } else if (current.loading) {
          popupChildren.push({
            tag: "div",
            key: "loading",
            attrs: {
              role: "status",
              "data-part": "loading",
              "data-slot": "autocomplete-status",
            },
            children: ["Loading"],
          });
        } else if (visible.length === 0) {
          popupChildren.push({
            tag: "div",
            key: "empty",
            attrs: {
              role: "status",
              "data-part": "empty",
              "data-slot": "autocomplete-empty",
            },
            children: ["No suggestions"],
          });
        } else {
          const rows: Child[] = [];
          for (let index = 0; index < visible.length; index += 1) {
            const option = visible[index];
            if (option === undefined) {
              continue;
            }
            rows.push({
              tag: "div",
              key: option + ":" + String(index),
              attrs: {
                id: optionId(index),
                role: "option",
                "aria-selected": index === activeIndex ? "true" : "false",
                "data-value": option,
                "data-part": "option",
                "data-slot": "autocomplete-item",
                "data-active": index === activeIndex ? "" : undefined,
                "data-highlighted": index === activeIndex ? "" : undefined,
              },
              on: {
                click: () => selectOption(option),
              },
              children: [
                iconOf(option) === undefined
                  ? null
                  : {
                      tag: "span",
                      attrs: {
                        "data-part": "icon",
                        "data-slot": "autocomplete-item-icon",
                        "aria-hidden": "true",
                      },
                      children: [iconOf(option)],
                    },
                {
                  tag: "span",
                  attrs: { "data-part": "label", "data-slot": "autocomplete-item-text" },
                  // A plain string suggestion is the text of the item; the
                  // wrapper is the reference's item-text part, and a matched
                  // fragment can be marked inside it by a stylesheet.
                  children: [option],
                },
              ],
            });
          }
          popupChildren.push({
            tag: "div",
            key: "listbox",
            attrs: {
              id: listboxId(),
              role: "listbox",
              "aria-label": current.label === "" ? "Suggestions" : current.label + " suggestions",
              "data-slot": "autocomplete-list",
            },
            children: rows,
          });
        }

        return {
          tag: "div",
          ref: (element) => {
            if (element instanceof HTMLElement) {
              sync();
            }
          },
          attrs: {
            "data-part": "root",
            "data-slot": "autocomplete",
            "data-state": open ? "open" : "closed",
            "data-disabled": current.disabled ? "" : undefined,
          },
          on: { keydown: onKeyDown },
          children: [
            current.showLabel && current.label !== ""
              ? {
                  tag: "label",
                  attrs: {
                    id: uid() + "-label",
                    for: inputId(),
                    "data-part": "label",
                    "data-slot": "autocomplete-label",
                    "data-disabled": current.disabled ? "" : undefined,
                  },
                  children: [current.label],
                }
              : null,
            {
              tag: "input",
              ref: (element) => {
                input = element instanceof HTMLInputElement ? element : undefined;
                sync();
              },
              attrs: {
                id: inputId(),
                type: "text",
                role: "combobox",
                value: text,
                disabled: current.disabled ? true : undefined,
                "aria-disabled": current.disabled ? "true" : undefined,
                "aria-label": current.label === "" ? undefined : current.label,
                "aria-expanded": open ? "true" : "false",
                "aria-controls": popupId(),
                "aria-autocomplete": "list",
                "aria-activedescendant": activeDescendant,
                autocomplete: "off",
                spellcheck: false,
                "data-part": "input",
                "data-slot": "autocomplete-input",
              },
              on: {
                input: onInput,
                focus: () => openPopup("focus"),
              },
            },
            current.trigger
              ? {
                  tag: "button",
                  attrs: {
                    type: "button",
                    tabindex: -1,
                    "aria-label":
                      current.label === ""
                        ? "Show suggestions"
                        : `Show ${current.label} suggestions`,
                    "aria-expanded": open ? "true" : "false",
                    "aria-controls": popupId(),
                    disabled: current.disabled ? true : undefined,
                    "data-part": "trigger",
                    "data-slot": "autocomplete-trigger",
                    "data-state": open ? "open" : "closed",
                    "data-disabled": current.disabled ? "" : undefined,
                  },
                  on: { click: () => toggleFromTrigger() },
                  children: [
                    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u25be"] },
                  ],
                }
              : null,
            !current.disabled && (value !== "" || text !== "")
              ? {
                  tag: "button",
                  attrs: {
                    type: "button",
                    tabindex: -1,
                    "aria-label": "Clear",
                    disabled: current.disabled ? true : undefined,
                    "data-part": "clear",
                    "data-slot": "autocomplete-clear",
                  },
                  on: { click: () => clear() },
                  children: ["\u00d7"],
                }
              : null,
            {
              tag: "div",
              attrs: {
                id: popupId(),
                "data-part": "popup",
                "data-slot": "autocomplete-content",
                "data-state": open ? "open" : "closed",
                hidden: open ? undefined : true,
              },
              // Keeps focus in the field when a suggestion is pressed, so the
              // click that follows is not preceded by a blur that closes the
              // popup out from under the pointer.
              on: {
                pointerdown: (event) => {
                  event.preventDefault();
                },
              },
              children: popupChildren,
            },
          ],
        };
      },
    };
  },
});
