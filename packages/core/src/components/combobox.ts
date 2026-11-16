// A combobox: a text input that filters a listbox in a positioned, portalled
// panel.
//
// Focus never leaves the input. Typing filters, opens the panel and names the
// first match with aria-activedescendant; the arrows move that pointer without
// moving focus; Enter takes the active option and keeps focus where it was. The
// input owns the panel's lifetime, so a mouse press on an option selects without
// stealing the caret.
//
// The query and the visible text are deliberately different things. After a
// selection the input shows the option's label, but the panel must reopen
// showing every option rather than only the one whose label is in the field.
// The filter therefore treats "the text equals the selected label" as an empty
// query, and a cancelled edit (Escape, outside press) puts the selected label
// back. A host that controls `inputValue` keeps that decision: the component
// only reports what the user typed and never overwrites a controlled value.
//
// Selection is single-value here. Multi-value entry needs chips and a different
// keyboard contract, and pretending this component has it would hide that.
//
// The filtering and the keyboard model are foundation/lists': filter.ts folds
// the query once and answers "which rows survive", keyboard.ts answers which key
// moves the highlight and how far. What is left here is the combobox's own
// policy — that the displayed label is not a query, when the panel opens, and
// what a choice fills the field with.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { filterItems, listIntent, matchesQuery } from "../foundation/lists";
import type { ListStep } from "../foundation/lists";
import { instanceIdFor, lazyInstanceId } from "../id";
import { positionElement } from "../engines/positioning";
import type { PositionBinding } from "../engines/positioning";
import { bindDismissals } from "../platform";
import type { DismissReason } from "../platform";
import type { Child, Description } from "../render";
import {
  firstEnabled,
  groupOptionSections,
  indexOptions,
  moveEnabled,
  optionDomId,
  resolveActive,
} from "./listbox";
import type { IndexedOption, ListboxOption } from "./listbox";

type ComboboxState = "closed" | "open";

interface ComboboxEvents {
  open: undefined;
  close: undefined;
  set: { open: boolean };
}

/** The default filter: the folded substring match filter.ts defines, so "cafe"
 * reaches "Café" and a reader never has to type the accent. */
export function defaultOptionFilter(option: ListboxOption, query: string): boolean {
  return matchesQuery(option.label, query);
}

const comboboxProps = {
  /** The host's selected value. A present value makes selection controlled. */
  value: prop.data<string>(),
  /** What is selected when the host does not control it. */
  defaultValue: prop.data<string>(),
  /** Controlled panel state; leave out for the combobox to own it. */
  open: prop.data<boolean>(),
  /** Starting panel state when uncontrolled. */
  defaultOpen: prop.boolean(false),
  /** Controlled input text; leave out for the combobox to own it. */
  inputValue: prop.data<string>(),
  /** Disables the input and every interaction. */
  disabled: prop.boolean(false),
  /** Accessible name of the input. */
  label: prop.text(""),
  /** Renders a visible `<label>` for the input. The reference's
   * `ComboboxLabel` is a part its host adds, so this is an opt-in too. */
  showLabel: prop.boolean(false),
  /** Renders the reference's chevron trigger button beside the input. The
   * button opens and closes the panel and never moves focus out of the input. */
  trigger: prop.boolean(false),
  /** Renders the reference's clear button while a value or query is present.
   * Clearing a single-value combobox reports the empty string. */
  clearable: prop.boolean(false),
  /** Offers a `Create “…”` row for the typed text. Pressing it reports the
   * text through `onCreate` and selects it, like choosing an option. */
  create: prop.boolean(false),
  /** Reports the text a create row would add. */
  onCreate: prop.fn<(value: string) => void>(),
  /** Renders a check inside every selected row. The reference's
   * `ComboboxItemIndicator` is an optional part its host adds. */
  indicator: prop.boolean(false),
  /** Text for a polite live region in the panel, usually a loading state or a
   * result count. Absent means no region. */
  status: prop.data<string>(),
  /** Copies the selected option's icon next to the input. The reference's
   * `ComboboxValueIcon` is an optional part its host adds. */
  valueIcon: prop.boolean(false),
  /** The candidates the panel filters. */
  options: prop.list<ListboxOption>([]),
  /** Decides which candidates match the current query. */
  filter: prop.fn<(option: ListboxOption, query: string) => boolean>(),
  /** Reports a chosen option. */
  onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
  /** Reports the text the user typed or chose. */
  onInput: prop.fn<(value: string) => void>().aliasedAs("onInputChange"),
  /** Reports a panel state change. Not in the original prop list; kept for
   * symmetry with select so a host can mirror both widgets' state. */
  onOpenChange: prop.fn<(open: boolean) => void>(),
  /** Id prefix for the input and listbox. Pass it for a stable id in
   * server-rendered output; generated when absent. */
  id: prop.text(""),
};

export const combobox = defineComponent({
  name: "combobox",
  props: comboboxProps,
  setup({ props, scope, signal, machine }) {
    // Lazy, so a host id costs no counter value.
    const autoId = lazyInstanceId("combobox");
    const instanceId = (): string => instanceIdFor(props.peek().id, autoId);
    const listboxId = (): string => `${instanceId()}-listbox`;
    const internalValue = signal<string | undefined>(props.peek().defaultValue);
    const internalText = signal<string>(
      (() => {
        // A controlled value has no internal copy, but the field still has to
        // show its label; the effect below keeps the copy in step afterwards.
        const value = props.peek().value ?? props.peek().defaultValue;
        if (value === undefined) {
          return "";
        }
        return props.peek().options.find((option) => option.value === value)?.label ?? "";
      })(),
    );
    const active = signal<string | undefined>(undefined);
    /** The value of the create row, which has no host option behind it. */
    const CREATE = "\u0000create";

    let input: HTMLInputElement | undefined;
    let panel: HTMLElement | undefined;
    let binding: PositionBinding | undefined;
    let releaseDismiss: (() => void) | undefined;
    let disposed = false;

    const m = machine<ComboboxState, Record<never, never>, ComboboxEvents>({
      initial:
        (props.peek().open ?? props.peek().defaultOpen) === true && !props.peek().disabled
          ? "open"
          : "closed",
      create: () => ({}),
      states: {
        closed: {
          on: {
            open: {
              guard: () => !props.peek().disabled,
              to: "open",
              effect: () => props.peek().onOpenChange?.(true),
            },
            set: {
              guard: (_context, event) => event.open && !props.peek().disabled,
              to: "open",
            },
          },
        },
        open: {
          on: {
            close: {
              to: "closed",
              effect: () => props.peek().onOpenChange?.(false),
            },
            set: {
              guard: (_context, event) => !event.open,
              to: "closed",
            },
          },
        },
      },
    });

    scope.effect(() => {
      const p = props();
      if (p.open !== undefined) {
        m.send("set", { open: p.open });
      }
    });

    scope.effect(() => {
      const p = props();
      if (p.disabled && m.state() === "open") {
        m.send("close", undefined);
      }
    });

    const isOpen = (): boolean => {
      const p = props.peek();
      if (p.disabled) {
        return false;
      }
      return p.open ?? m.state() === "open";
    };

    const labelFor = (value: string | undefined, options: readonly ListboxOption[]): string => {
      if (value === undefined) {
        return "";
      }
      return options.find((option) => option.value === value)?.label ?? "";
    };

    const currentValue = (): string | undefined => props.peek().value ?? internalValue.peek();

    const displayedText = (): string => props.peek().inputValue ?? internalText();

    /** The text the filter should use: a field that shows the selected label is
     * not a query, it is an idle combobox. */
    const effectiveQuery = (): string => {
      const p = props.peek();
      const text = p.inputValue ?? internalText();
      const label = labelFor(p.value ?? internalValue(), p.options);
      return text === label ? "" : text;
    };

    const filterEntries = (rawQuery: string): IndexedOption[] => {
      const p = props.peek();
      const query = rawQuery.trim();
      const all = indexOptions(p.options);
      if (query === "") {
        return all;
      }
      // A host's predicate is asked the trimmed query, exactly as before. The
      // default is filter.ts' folded match, which is also the one
      // defaultOptionFilter publishes.
      const filter = p.filter;
      return filter === undefined
        ? filterItems(all, query, (entry) => entry.option.label)
        : all.filter((entry) => filter(entry.option, query));
    };

    const visibleEntries = (): IndexedOption[] => filterEntries(effectiveQuery());

    /** The text a create row would add, or "" when the row is not offered. */
    const createText = (): string => {
      const p = props.peek();
      if (!p.create) {
        return "";
      }
      const query = (p.inputValue ?? internalText.peek()).trim();
      if (query === "") {
        return "";
      }
      // A row that only repeats an existing choice is not a create row.
      const exists = p.options.some(
        (option) =>
          option.value === query || option.label.toLowerCase() === query.toLowerCase(),
      );
      return exists ? "" : query;
    };

    const createEntry = (): IndexedOption => ({
      option: { value: CREATE, label: `Create “${createText()}”` },
      index: -1,
    });

    /** The rows the keyboard walks, with the create row after the matches. */
    const navEntries = (): IndexedOption[] => {
      const entries = visibleEntries();
      return createText() === "" ? entries : [...entries, createEntry()];
    };

    // A controlled value that changes from outside replaces the label in the
    // field; an uncontrolled one already wrote it when it was chosen.
    let syncedValue: string | undefined = props.peek().value;
    scope.effect(() => {
      const p = props();
      if (p.inputValue !== undefined || p.value === syncedValue) {
        return;
      }
      syncedValue = p.value;
      internalText.set(labelFor(p.value, p.options));
    });

    const openPicker = (): void => {
      if (props.peek().disabled) {
        return;
      }
      m.send("open", undefined);
      const entries = navEntries();
      const index = firstEnabled(entries);
      const entry = index === undefined ? undefined : entries[index];
      active.set(entry?.option.value);
    };

    const closeWithoutChoosing = (focus: boolean): void => {
      m.send("close", undefined);
      active.set(undefined);
      const p = props.peek();
      if (p.inputValue === undefined) {
        internalText.set(labelFor(p.value ?? internalValue.peek(), p.options));
      } else if (input !== undefined && input.value !== p.inputValue) {
        // A controlled field shows the host's text, not the abandoned edit.
        input.value = p.inputValue;
      }
      if (focus) {
        input?.focus();
      }
    };

    const writeValue = (value: string): void => {
      const p = props.peek();
      if (p.value === undefined) {
        internalValue.set(value);
      }
      p.onChange?.(value);
    };

    const choose = (option: ListboxOption): void => {
      const p = props.peek();
      if (disposed || p.disabled) {
        return;
      }
      if (option.value === CREATE) {
        createValue();
        return;
      }
      if (option.disabled === true) {
        return;
      }
      const previousText = displayedText();
      const changed = currentValue() !== option.value;
      if (changed) {
        writeValue(option.value);
      }
      active.set(undefined);
      m.send("close", undefined);
      if (p.inputValue === undefined) {
        internalText.set(option.label);
      }
      if (p.inputValue === undefined && previousText !== option.label) {
        p.onInput?.(option.label);
      }
      input?.focus();
    };

    /** Creates the typed value through the same path a create press takes. */
    const createValue = (): void => {
      const p = props.peek();
      const text = createText();
      if (disposed || p.disabled || text === "") {
        return;
      }
      active.set(undefined);
      m.send("close", undefined);
      // The host hears about the new value before it hears the selection, so a
      // list it adds in response already contains the chosen option.
      p.onCreate?.(text);
      writeValue(text);
      if (p.inputValue === undefined) {
        internalText.set(text);
      }
      input?.focus();
    };

    /** Clears the selection and the query, reporting the empty string. */
    const clear = (): void => {
      const p = props.peek();
      if (disposed || p.disabled) {
        return;
      }
      active.set(undefined);
      if (p.inputValue === undefined) {
        internalText.set("");
      }
      if (p.value === undefined) {
        internalValue.set(undefined);
      }
      p.onInput?.("");
      p.onChange?.("");
      input?.focus();
    };

    const chooseActive = (): void => {
      const entries = navEntries();
      const index = resolveActive(entries, active.peek());
      const entry = index === undefined ? undefined : entries[index];
      if (entry !== undefined) {
        choose(entry.option);
      }
    };

    /** One step of the list's keyboard model: a count of rows, or an end. */
    const moveActive = (step: ListStep): void => {
      const entries = navEntries();
      const index = moveEnabled(entries, resolveActive(entries, active.peek()), step);
      const entry = index === undefined ? undefined : entries[index];
      if (entry !== undefined) {
        active.set(entry.option.value);
      }
    };

    const onInput = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) {
        return;
      }
      const p = props.peek();
      if (disposed || p.disabled) {
        return;
      }
      const text = target.value;
      if (p.inputValue === undefined) {
        internalText.set(text);
      }
      p.onInput?.(text);
      // A controlled field's text is the host's; when the host has not changed
      // it, the DOM must not keep a value the prop does not describe.
      const controlled = props.peek().inputValue;
      if (controlled !== undefined && target.value !== controlled) {
        target.value = controlled;
      }
      if (!isOpen()) {
        m.send("open", undefined);
      }
      const entries = filterEntries(text);
      const index = firstEnabled(entries);
      const entry = index === undefined ? undefined : entries[index];
      active.set(entry?.option.value);
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || disposed || props.peek().disabled) {
        return;
      }
      const open = isOpen();
      const key = event.key;
      // The field is a text field, so Home and End belong to the caret until the
      // panel is open. That "when is the key the list's" decision is keyboard.ts'
      // `homeEnd` option, asked here rather than re-derived.
      const intent = listIntent(event, { homeEnd: open });
      if (intent === undefined) {
        if (key === "Escape") {
          if (!open) {
            return;
          }
          event.preventDefault();
          closeWithoutChoosing(true);
          return;
        }
        if (key === "Tab" && open) {
          closeWithoutChoosing(false);
        }
        return;
      }
      if (intent.kind === "type") {
        // The field types it.
        return;
      }
      if (intent.kind === "activate") {
        if (key === " " || key === "Spacebar") {
          // A space in a combobox's field is a space in its query; only a list
          // with real focus activates on one.
          return;
        }
        event.preventDefault();
        if (!open) {
          openPicker();
          return;
        }
        chooseActive();
        return;
      }
      // A move. Closed, only an arrow opens the panel; Home, End and the page
      // keys need a list on screen to move through and stay unclaimed.
      if (!open) {
        if (key !== "ArrowDown" && key !== "ArrowUp") {
          return;
        }
        event.preventDefault();
        openPicker();
        if (key === "ArrowUp") {
          moveActive("last");
        }
        return;
      }
      event.preventDefault();
      moveActive(intent.step);
    };

    const deactivatePanel = (): void => {
      releaseDismiss?.();
      releaseDismiss = undefined;
      binding?.destroy();
      binding = undefined;
      const detached = panel;
      panel = undefined;
      // A host that disposes the instance expects the portalled panel to leave
      // with it; the renderer only removes the node when its parent patches.
      detached?.remove();
    };

    const onDismiss = (reason: DismissReason, event: Event): boolean => {
      const target = event.target;
      if (
        reason === "outside-press" &&
        input !== undefined &&
        target instanceof Node &&
        input.contains(target)
      ) {
        // The input owns its own press; closing here would close and refocus it
        // in the same gesture.
        return false;
      }
      closeWithoutChoosing(reason === "escape-key");
      return true;
    };

    const panelRef = (element: Element | null): void => {
      if (!(element instanceof HTMLElement)) {
        deactivatePanel();
        return;
      }
      panel = element;
      element.style.position = "fixed";
      element.style.left = "0";
      element.style.top = "0";
      if (input !== undefined) {
        binding = positionElement(input, element);
      }
      releaseDismiss = bindDismissals(element, onDismiss);
    };

    const inputRef = (element: Element | null): void => {
      input = element instanceof HTMLInputElement ? element : undefined;
    };

    return {
      api: {
        /** The selected value in effect. */
        value(): string | undefined {
          return currentValue();
        },
        /** The text the input currently shows. */
        inputValue(): string {
          return displayedText();
        },
        isOpen,
        open(): void {
          if (!disposed) {
            openPicker();
          }
        },
        close(): void {
          if (!disposed) {
            closeWithoutChoosing(true);
          }
        },
        /** Selects a value through the same path a press takes. */
        choose(value: string): void {
          const option = props.peek().options.find((candidate) => candidate.value === value);
          if (option !== undefined) {
            choose(option);
          }
        },
        focus(): void {
          input?.focus();
        },
      },
      mount() {
        // A controlled or internal text change must reach the live input's
        // property: the value attribute alone is only the initial content.
        scope.effect(() => {
          props();
          const text = displayedText();
          if (input !== undefined && input.value !== text) {
            input.value = text;
          }
        });
        scope.effect(() => {
          props();
          isOpen();
          if (panel === undefined || input === undefined) {
            return;
          }
          if (binding !== undefined) {
            binding.update();
          }
        });
        return () => {
          disposed = true;
          deactivatePanel();
          input = undefined;
        };
      },
      view() {
        const p = props();
        const open = p.disabled ? false : (p.open ?? m.state() === "open");
        const text = p.inputValue ?? internalText();
        const entries = visibleEntries();
        const nav = navEntries();
        const activeEntryIndex = open ? resolveActive(nav, active()) : undefined;
        const activeEntry = activeEntryIndex === undefined ? undefined : nav[activeEntryIndex];
        const createQuery = createText();
        const createRow: Description | null =
          createQuery === ""
            ? null
            : {
                tag: "div",
                key: "create",
                attrs: {
                  role: "option",
                  id: optionDomId(instanceId(), -1),
                  "aria-selected": "false",
                  "data-part": "create",
                  "data-slot": "combobox-create",
                  "data-active": active() === CREATE ? "" : undefined,
                  "data-highlighted": active() === CREATE ? "" : undefined,
                },
                on: { click: () => createValue() },
                children: [`Create “${createQuery}”`],
              };

        const optionDescription = (entry: IndexedOption): Description => {
          const option = entry.option;
          const optionDisabled = option.disabled === true;
          const optionSelected = (p.value ?? internalValue()) === option.value;
          const isActive = activeEntryIndex === entry.index;
          const click = optionDisabled ? {} : { click: () => choose(option) };
          return {
            tag: "div",
            key: option.value,
            attrs: {
              role: "option",
              id: optionDomId(instanceId(), entry.index),
              "aria-selected": optionSelected ? "true" : "false",
              "aria-disabled": optionDisabled ? "true" : undefined,
              "data-value": option.value,
              "data-state": optionDisabled ? "disabled" : optionSelected ? "selected" : "idle",
              "data-selected": optionSelected ? "" : undefined,
              "data-disabled": optionDisabled ? "" : undefined,
              "data-active": isActive ? "" : undefined,
              "data-highlighted": isActive ? "" : undefined,
              "data-slot": "combobox-item",
              "data-has-icon": option.icon === undefined ? undefined : "",
            },
            ...(Object.keys(click).length === 0 ? {} : { on: click }),
            children: [
              option.icon === undefined
                ? null
                : {
                    tag: "span",
                    attrs: {
                      "data-part": "icon",
                      "data-slot": "combobox-item-icon",
                      "aria-hidden": "true",
                    },
                    children: [option.icon],
                  },
              {
                tag: "span",
                attrs: { "data-part": "label", "data-slot": "combobox-item-text" },
                children: [option.label],
              },
              p.indicator && optionSelected
                ? {
                    tag: "span",
                    attrs: {
                      "data-part": "indicator",
                      "data-slot": "combobox-item-indicator",
                      "data-selected": "",
                      "aria-hidden": "true",
                    },
                    children: ["\u2713"],
                  }
                : null,
            ],
          };
        };

        const selectedOption = p.options.find(
          (option) => option.value === (p.value ?? internalValue()),
        );
        const showClear =
          p.clearable &&
          !p.disabled &&
          ((p.value ?? internalValue()) !== undefined || text !== "");

        const rows: Child[] = [];
        groupOptionSections(entries).forEach((section, sectionIndex) => {
          if (section.group === undefined) {
            for (const entry of section.options) {
              rows.push(optionDescription(entry));
            }
            return;
          }
          rows.push({
            tag: "div",
            key: `section:${sectionIndex}`,
            attrs: { role: "group", "data-slot": "combobox-group", "aria-label": section.group },
            children: [
              {
                tag: "span",
                attrs: {
                  "data-part": "label",
                  "data-slot": "combobox-group-label",
                  "aria-hidden": "true",
                },
                children: [section.group],
              },
              ...section.options.map(optionDescription),
            ],
          });
        });

        const panelDescription = (): Description => ({
          tag: "div",
          portal: true,
          ref: panelRef,
          attrs: {
            "data-combobox-panel": "",
            "data-state": "open",
            "data-slot": "combobox-content",
          },
          children: [
            {
              tag: "div",
              attrs: {
                role: "listbox",
                id: listboxId(),
                tabindex: -1,
                "aria-label": p.label === "" ? undefined : p.label,
                "data-slot": "combobox-list",
                "data-count": entries.length,
                "data-has-icons": p.options.some((option) => option.icon !== undefined)
                  ? ""
                  : undefined,
              },
              children: createRow === null ? rows : [...rows, createRow],
            },
            entries.length === 0
              ? {
                  tag: "div",
                  attrs: { role: "status", "data-empty": "", "data-slot": "combobox-empty" },
                  children: ["No results"],
                }
              : null,
            p.status === undefined
              ? null
              : {
                  tag: "div",
                  attrs: {
                    role: "status",
                    "aria-live": "polite",
                    "aria-atomic": "true",
                    "data-part": "status",
                    "data-slot": "combobox-status",
                  },
                  children: [p.status],
                },
          ],
        });

        return {
          tag: "div",
          attrs: {
            "data-slot": "combobox",
            "data-state": open ? "open" : "closed",
            "data-disabled": p.disabled ? "" : undefined,
            "data-value": currentValue() ?? "",
          },
          children: [
            p.valueIcon && selectedOption?.icon !== undefined
              ? {
                  tag: "span",
                  attrs: {
                    "data-part": "icon",
                    "data-slot": "combobox-value-icon",
                    "aria-hidden": "true",
                  },
                  children: [selectedOption.icon],
                }
              : null,
            p.showLabel && p.label !== ""
              ? {
                  tag: "label",
                  attrs: {
                    id: `${instanceId()}-label`,
                    for: `${instanceId()}-input`,
                    "data-part": "label",
                    "data-slot": "combobox-label",
                    "data-disabled": p.disabled ? "" : undefined,
                  },
                  children: [p.label],
                }
              : null,
            {
              tag: "input",
              ref: inputRef,
              attrs: {
                type: "text",
                role: "combobox",
                id: p.showLabel ? `${instanceId()}-input` : undefined,
                autocomplete: "off",
                value: text,
                disabled: p.disabled ? true : undefined,
                "aria-label": p.label === "" ? undefined : p.label,
                "aria-expanded": open ? "true" : "false",
                // The listbox only exists while the popup is open, so the
                // reference does too (select and date-picker do the same).
                "aria-controls": open ? listboxId() : undefined,
                "aria-autocomplete": "list",
                "aria-activedescendant":
                  activeEntry === undefined
                    ? undefined
                    : optionDomId(instanceId(), activeEntry.index),
                "data-disabled": p.disabled ? "" : undefined,
                "data-state": open ? "open" : "closed",
                "data-slot": "combobox-input",
              },
              on: {
                input: onInput,
                keydown: onKeyDown,
                click: () => {
                  if (!isOpen()) {
                    openPicker();
                  }
                },
              },
            },
            p.trigger
              ? {
                  tag: "button",
                  attrs: {
                    type: "button",
                    tabindex: -1,
                    "aria-label":
                      p.label === "" ? "Show options" : `Show ${p.label} options`,
                    "aria-expanded": open ? "true" : "false",
                    "aria-controls": open ? listboxId() : undefined,
                    disabled: p.disabled ? true : undefined,
                    "data-part": "trigger",
                    "data-slot": "combobox-trigger",
                    "data-state": open ? "open" : "closed",
                    "data-disabled": p.disabled ? "" : undefined,
                  },
                  on: {
                    click: () => {
                      input?.focus();
                      if (isOpen()) {
                        closeWithoutChoosing(false);
                      } else {
                        openPicker();
                      }
                    },
                  },
                  children: [
                    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u25be"] },
                  ],
                }
              : null,
            showClear
              ? {
                  tag: "button",
                  attrs: {
                    type: "button",
                    tabindex: -1,
                    "aria-label": "Clear",
                    disabled: p.disabled ? true : undefined,
                    "data-part": "clear",
                    "data-slot": "combobox-clear",
                  },
                  on: { click: () => clear() },
                  children: ["\u00d7"],
                }
              : null,
            open ? panelDescription() : null,
          ],
        };
      },
    };
  },
});
