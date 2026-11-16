// A select: a trigger button and a listbox in a positioned, portalled panel.
//
// The select-only combobox pattern is deliberate. Focus never leaves the
// trigger; the active option is named on the trigger with aria-activedescendant,
// and the listbox inside the panel is taken out of the tab order. That is why
// closing "returns" focus to the trigger without doing anything: it was there
// the whole time, and an outside press is the only gesture that can move it —
// which is the user's own focus change and not ours to undo.
//
// The trigger declines an outside press on itself (the panel's dismissal
// handler returns false for a press inside the trigger) so the trigger's own
// click owns the toggle. Without that, the press would close and the click would
// reopen in one gesture.
//
// The listbox markup is built here from the shared option helpers rather than by
// mounting a listbox component. A nested listbox would own keyboard navigation
// and its own active row, and the select would then have two components arguing
// over what the active row is while focus is on the trigger.
//
// Decisions worth naming:
//
// - Enter/Space selects and closes in single mode. In multiple mode the same
//   keys toggle the active row and leave the panel open, because a multi-select
//   that closes after every choice cannot express more than one choice.
// - `clearable` renders the clear button inside the trigger, as specified. A
//   button inside a button is not valid HTML, so the clear button stops click
//   propagation and the trigger never sees it; the DOM is created with
//   createElement, so no parser hoists it out in practice. Delete on the trigger
//   is the same command for a keyboard user, claimed only while `clearable` is
//   on so it cannot clear a select the host marked as not clearable.
// - "Controlled" is "the host passed `value`", and a controlled single select
//   writes the empty choice as `null`: `undefined` already means "the host does
//   not control me", so it cannot also mean "controlled and empty". A clear
//   therefore reports `null` (an empty array in multiple mode) and changes
//   nothing until the host writes that value back — which is what keeps a host's
//   state the only source of truth.
// - The trigger's aria-controls names the listbox only while the panel is open:
//   a combobox must not point at an id that is not in the document.
// - The keyboard model (which key moves where, how far PageUp goes, whether an
//   end wraps), the search filter and "select all" are foundation/lists'
//   decisions. This file decides only what a select does with them: opening,
//   closing, what a choice reports, and that a closed trigger keeps Home and End
//   for itself.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import {
  filterItems,
  listIntent,
  selectAllIn,
  selectionHas,
  selectionOf,
  toggleRow,
} from "../foundation/lists";
import type { ListStep } from "../foundation/lists";
import { instanceIdFor, lazyInstanceId } from "../id";
import { PLACEMENTS, positionElement } from "../engines/positioning";
import type { Placement, PositionBinding } from "../engines/positioning";
import { bindDismissals } from "../platform";
import type { DismissReason } from "../platform";
import type { Child } from "../render";
import {
  asValues,
  enabledValues,
  firstEnabled,
  firstSelectedEnabled,
  groupOptionSections,
  indexOptions,
  moveEnabled,
  optionDomId,
  resolveActive,
} from "./listbox";
import type { IndexedOption, ListboxOption } from "./listbox";

type SelectState = "closed" | "open";

interface SelectEvents {
  open: undefined;
  close: undefined;
  toggle: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { open: boolean };
}

/** A value report. `null` is a controlled single select's cleared state;
 * `undefined` is an uncontrolled single select's. */
export type SelectValueChange = (value: string | string[] | null | undefined) => void;

const selectProps = {
  /** The host's selection. Passing the prop makes selection controlled, and
   * `null` is controlled and empty (an empty array in multiple mode). */
  value: prop.data<string | readonly string[] | null>(),
  /** What is selected when the host does not control it. */
  defaultValue: prop.data<string | readonly string[]>(),
  /** Whether more than one row can be selected. */
  multiple: prop.boolean(false),
  /** Disables the trigger and the whole list. */
  disabled: prop.boolean(false),
  /** Keeps the trigger focusable but refuses every selection change. */
  readOnly: prop.boolean(false),
  /** Marks the trigger (and the root) invalid for stylesheets and assistive
   * technology. */
  invalid: prop.boolean(false),
  /** Accessible name of the trigger and the listbox. */
  label: prop.text(""),
  /** The rows offered by the panel. */
  options: prop.list<ListboxOption>([]),
  /** What the trigger shows when nothing is selected. */
  placeholder: prop.text("Select"),
  /** Whether a clear button is rendered while something is selected. */
  clearable: prop.boolean(false),
  /** Puts a search field at the top of the panel that filters the rows by
   * label while focus stays in it, as the reference's `SelectInput` part asks. */
  searchable: prop.boolean(false),
  /** Renders the reference's select-all row above the options: a real option
   * that checks or clears every enabled row it covers. Only with `multiple`. */
  selectAll: prop.boolean(false),
  /** Text for a polite live region at the bottom of the panel, usually a
   * loading state or a result count. Absent means no region. */
  status: prop.data<string>(),
  /** Renders a check inside every selected row. The reference's
   * `SelectItemIndicator` is an optional part its host adds, so this is an
   * opt-in too; the check reflects the row's selected state and is hidden from
   * assistive technology, which already hears `aria-selected`. */
  indicator: prop.boolean(false),
  /** Copies the selected row's icon into the trigger, before the value. The
   * reference's `SelectValueIcon` is an optional part its host adds. */
  valueIcon: prop.boolean(false),
  /** Preferred panel side; the engine flips it when there is no room. */
  placement: prop.choice(PLACEMENTS, "bottom"),
  /** Controlled panel state; leave out for the select to own it. */
  open: prop.data<boolean>(),
  /** Starting panel state when uncontrolled. */
  defaultOpen: prop.boolean(false),
  /** Reports a new selection. */
  onChange: prop.fn<SelectValueChange>().aliasedAs("onValueChange"),
  /** Reports a panel state change. */
  onOpenChange: prop.fn<(open: boolean) => void>(),
  /** Reports that the clear button cleared the selection. */
  onClear: prop.fn<() => void>(),
  /** Id prefix for the trigger and listbox. Pass it for a stable id in
   * server-rendered output; generated when absent. */
  id: prop.text(""),
};

export const select = defineComponent({
  name: "select",
  props: selectProps,
  setup({ props, scope, signal, machine }) {
    // Lazy, so a host id costs no counter value.
    const autoId = lazyInstanceId("select");
    const instanceId = (): string => instanceIdFor(props.peek().id, autoId);
    const listboxId = (): string => `${instanceId()}-listbox`;
    const internal = signal<string | readonly string[] | undefined>(props.peek().defaultValue);
    const active = signal<string | undefined>(undefined);
    // The search field's text. Owned here rather than as a prop: closing the
    // panel always clears it, so a reopened list shows every row again.
    const query = signal<string>("");

    let trigger: HTMLButtonElement | undefined;
    let searchInput: HTMLInputElement | undefined;
    let panel: HTMLElement | undefined;
    let binding: PositionBinding | undefined;
    let bindingPlacement: Placement | undefined;
    let releaseDismiss: (() => void) | undefined;
    let disposed = false;

    const m = machine<SelectState, Record<never, never>, SelectEvents>({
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
            toggle: {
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
            toggle: {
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

    // Controlled state is the prop; the machine only mirrors it so an
    // uncontrolled select has somewhere to keep it.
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

    /** A sentinel value for the select-all row, which has no host option. */
    const SELECT_ALL = "\u0000select-all";

    const optionEntries = (): IndexedOption[] => indexOptions(props.peek().options);

    /**
     * The rows the panel shows. A search field filters them by label; the
     * select-all row is navigation-only and never part of the host's options.
     *
     * The match itself is filter.ts' `filterItems` — folded, so "cafe" reaches
     * "Café", and an empty query is the whole list rather than a filter that
     * happens to pass everything.
     */
    const visibleEntries = (): IndexedOption[] => {
      const entries = optionEntries();
      if (!props.peek().searchable) {
        return entries;
      }
      return filterItems(entries, query.peek(), (entry) => entry.option.label);
    };

    const selectAllEnabled = (): boolean => props.peek().multiple && props.peek().selectAll;

    const selectAllEntry = (): IndexedOption => ({
      option: { value: SELECT_ALL, label: "Select all" },
      index: -1,
    });

    /** The rows keyboard movement walks, with the select-all row first when it
     * is part of the panel. */
    const navEntries = (): IndexedOption[] => {
      const entries = visibleEntries();
      return selectAllEnabled() ? [selectAllEntry(), ...entries] : entries;
    };

    /** The selection as the host expresses it: a passed `value` wins, including
     * `null`, which is the controlled empty choice. */
    const selectedValues = (): readonly string[] => {
      const p = props.peek();
      return asValues(p.value !== undefined ? p.value : internal.peek());
    };

    const setActive = (value: string | undefined): void => {
      active.set(value);
    };

    const openPicker = (): void => {
      if (props.peek().disabled) {
        return;
      }
      m.send("open", undefined);
      if (props.peek().searchable) {
        query.set("");
      }
      const entries = navEntries();
      const index = firstSelectedEnabled(entries, selectedValues()) ?? firstEnabled(entries);
      const entry = index === undefined ? undefined : entries[index];
      setActive(entry?.option.value);
      trigger?.focus();
    };

    const closePicker = (focus: boolean): void => {
      m.send("close", undefined);
      active.set(undefined);
      query.set("");
      if (focus) {
        trigger?.focus();
      }
    };

    const togglePicker = (): void => {
      if (props.peek().disabled) {
        return;
      }
      if (isOpen()) {
        closePicker(true);
      } else {
        openPicker();
      }
    };

    const writeSelection = (next: readonly string[], reported: string | string[]): void => {
      const p = props.peek();
      if (disposed || p.readOnly) {
        return;
      }
      if (p.value === undefined) {
        internal.set(next);
      }
      p.onChange?.(reported);
    };

    const choose = (option: ListboxOption): void => {
      const p = props.peek();
      if (disposed || p.disabled || option.disabled === true) {
        return;
      }
      if (p.multiple && p.selectAll && option.value === SELECT_ALL) {
        toggleAll();
        return;
      }
      active.set(option.value);
      const selected = selectedValues();
      if (p.multiple) {
        // selection.ts decides what a toggle means; a select's own half is that
        // a multi-select stays open, because a panel that closes after every
        // choice cannot express a second one.
        const next = toggleRow(selectionOf(selected), option.value);
        writeSelection(next.ids, [...next.ids]);
        return;
      }
      writeSelection([option.value], option.value);
      closePicker(true);
    };

    /** The enabled rows the select-all row covers, and how many are selected. */
    const selectAllState = (): {
      values: readonly string[];
      checked: boolean;
      indeterminate: boolean;
    } => {
      const values = enabledValues(visibleEntries());
      const selection = selectionOf(selectedValues());
      const chosen = values.filter((value) => selectionHas(selection, value));
      // The tri-state is this row's own presentation (aria-checked="mixed"); the
      // question behind it — is every covered row chosen — is selection.ts'.
      return {
        values,
        checked: values.length > 0 && chosen.length === values.length,
        indeterminate: chosen.length > 0 && chosen.length !== values.length,
      };
    };

    /** Checks every covered row, or clears them once they are all checked. */
    const toggleAll = (): void => {
      const p = props.peek();
      if (disposed || p.disabled || p.readOnly) {
        return;
      }
      const { values } = selectAllState();
      if (values.length === 0) {
        return;
      }
      // selection.ts answers "all of what the query left": every covered row
      // joins, or every one of them leaves once all are chosen, and a chosen
      // value the query hid is left alone.
      const next = selectAllIn(selectionOf(selectedValues()), values);
      writeSelection(next.ids, [...next.ids]);
    };

    /** The search field filters the rows as its text changes. */
    const onSearchInput = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement) || disposed) {
        return;
      }
      query.set(target.value);
      const entries = navEntries();
      const index = firstEnabled(entries);
      const entry = index === undefined ? undefined : entries[index];
      active.set(entry?.option.value);
    };

    const onSearchKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || disposed || props.peek().disabled) {
        return;
      }
      const open = isOpen();
      const key = event.key;
      // The field sits inside an open listbox, so every key keyboard.ts names is
      // the list's: Home and End belong to the highlight here (the list is
      // displayed), and a printable character stays the field's own.
      const intent = listIntent(event);
      if (intent?.kind === "move") {
        if (!open) {
          return;
        }
        event.preventDefault();
        moveActive(intent.step);
        return;
      }
      if (intent?.kind === "activate") {
        event.preventDefault();
        chooseActive();
        if (isOpen()) {
          searchInput?.focus();
        }
        return;
      }
      if (intent?.kind === "type") {
        return;
      }
      if (key === "Escape") {
        if (!open) {
          return;
        }
        event.preventDefault();
        closePicker(true);
        return;
      }
      if (key === "Tab" && open) {
        closePicker(false);
      }
    };

    const searchInputRef = (element: Element | null): void => {
      searchInput = element instanceof HTMLInputElement ? element : undefined;
    };

    /** One step of the list's keyboard model: a count of rows, or an end. The
     * target is the option model's (moveEnabled -> keyboard.ts' moveTarget). */
    const moveActive = (step: ListStep): void => {
      const entries = navEntries();
      const index = moveEnabled(entries, resolveActive(entries, active.peek()), step);
      const entry = index === undefined ? undefined : entries[index];
      if (entry !== undefined) {
        active.set(entry.option.value);
      }
    };

    const chooseActive = (): void => {
      const entries = navEntries();
      const index = resolveActive(entries, active.peek());
      const entry = index === undefined ? undefined : entries[index];
      if (entry !== undefined) {
        choose(entry.option);
      }
    };

    const clear = (): void => {
      const p = props.peek();
      if (disposed || p.disabled || p.readOnly || selectedValues().length === 0) {
        return;
      }
      // A controlled select reports the empty choice and keeps rendering the
      // value it was given: the host owns the state, so the trigger goes empty
      // when (and only when) the host writes `null` back.
      const controlled = p.value !== undefined;
      if (!controlled) {
        internal.set(p.multiple ? [] : undefined);
      }
      p.onChange?.(p.multiple ? [] : controlled ? null : undefined);
      p.onClear?.();
      trigger?.focus();
    };

    const onTriggerKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || disposed || props.peek().disabled) {
        return;
      }
      const open = isOpen();
      const key = event.key;
      if (key === "Delete") {
        // The clear button is pointer-only; Delete is its keyboard path. Gated
        // on `clearable` so it matches what the trigger actually offers.
        if (!props.peek().clearable || selectedValues().length === 0) {
          return;
        }
        event.preventDefault();
        clear();
        return;
      }
      // Which keys the list owns is keyboard.ts' intent. It is asked with
      // `homeEnd: open`, because a closed trigger is not a list yet: Home and
      // End belong to the page until the panel is on screen.
      const intent = listIntent(event, { homeEnd: open });
      if (intent === undefined) {
        if (key === "Escape") {
          if (!open) {
            return;
          }
          event.preventDefault();
          closePicker(true);
          return;
        }
        if (key === "Tab" && open) {
          closePicker(false);
        }
        return;
      }
      if (intent.kind === "type") {
        // A select's trigger is a button and has never typed at itself, so the
        // character is left for whatever contains the select.
        return;
      }
      if (intent.kind === "activate") {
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
      bindingPlacement = undefined;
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
        trigger !== undefined &&
        target instanceof Node &&
        trigger.contains(target)
      ) {
        // The trigger's own click decides whether this press closes the panel.
        return false;
      }
      closePicker(reason === "escape-key");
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
      if (trigger !== undefined) {
        const placement = props.peek().placement;
        binding = positionElement(trigger, element, { placement });
        bindingPlacement = placement;
      }
      releaseDismiss = bindDismissals(element, onDismiss);
    };

    const triggerRef = (element: Element | null): void => {
      trigger = element instanceof HTMLButtonElement ? element : undefined;
    };

    return {
      api: {
        /** The selection as the trigger renders it. */
        values(): string[] {
          return [...selectedValues()];
        },
        /** The single selected value, or the first of a multi-select. */
        value(): string | undefined {
          return selectedValues()[0];
        },
        /** Whether the panel is on screen right now. */
        isOpen,
        open(): void {
          if (!disposed) {
            openPicker();
          }
        },
        close(): void {
          if (!disposed) {
            closePicker(true);
          }
        },
        toggle(): void {
          if (!disposed) {
            togglePicker();
          }
        },
        /** Clears the selection through the same path the clear button takes. */
        clear(): void {
          clear();
        },
        focus(): void {
          trigger?.focus();
        },
      },
      mount() {
        // A searchable select moves focus into its field when the panel opens,
        // and keeps it there while rows are pressed, so typing keeps working.
        scope.effect(() => {
          const current = props();
          const open = current.disabled ? false : (current.open ?? m.state() === "open");
          if (current.searchable && open) {
            searchInput?.focus();
          }
        });
        // Panel content can change while open (options, a filtered set); the
        // engine has to remeasure after the patch that changed it.
        scope.effect(() => {
          props();
          isOpen();
          if (panel === undefined || trigger === undefined) {
            return;
          }
          const placement = props.peek().placement;
          if (binding !== undefined && bindingPlacement === placement) {
            binding.update();
            return;
          }
          binding?.destroy();
          binding = positionElement(trigger, panel, { placement });
          bindingPlacement = placement;
        });
        return () => {
          disposed = true;
          deactivatePanel();
          trigger = undefined;
        };
      },
      view() {
        const p = props();
        const open = p.disabled ? false : (p.open ?? m.state() === "open");
        const selected = asValues(p.value !== undefined ? p.value : internal());
        const selectedLabels = p.options
          .filter((option) => selected.includes(option.value))
          .map((option) => option.label);
        const text = selectedLabels.length > 0 ? selectedLabels.join(", ") : p.placeholder;
        const selectedOption =
          selected.length === 1
            ? p.options.find((option) => option.value === selected[0])
            : undefined;

        const optionDescription = (entry: IndexedOption): Child => {
          const option = entry.option;
          const optionDisabled = option.disabled === true;
          const optionSelected = selected.includes(option.value);
          const isActive = open && active() === option.value;
          const click = optionDisabled ? {} : { click: () => choose(option) };
          return {
            tag: "div",
            key: option.value,
            attrs: {
              role: "option",
              // The option row is a part a host may want to own. Its name is the
              // listbox family's ("option", as autocomplete and command use it),
              // so base.css's row rule reaches it the same way it reaches theirs.
              "data-part": "option",
              id: optionDomId(instanceId(), entry.index),
              "aria-selected": optionSelected ? "true" : "false",
              "aria-disabled": optionDisabled ? "true" : undefined,
              "data-value": option.value,
              "data-state": optionDisabled ? "disabled" : optionSelected ? "selected" : "idle",
              "data-selected": optionSelected ? "" : undefined,
              "data-disabled": optionDisabled ? "" : undefined,
              "data-active": isActive ? "" : undefined,
              "data-highlighted": isActive ? "" : undefined,
              "data-slot": "select-item",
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
                      "data-slot": "select-item-icon",
                      "aria-hidden": "true",
                    },
                    children: [option.icon],
                  },
              {
                tag: "span",
                attrs: { "data-part": "label", "data-slot": "select-item-text" },
                children: [option.label],
              },
              p.indicator && optionSelected
                ? {
                    tag: "span",
                    attrs: {
                      "data-part": "indicator",
                      "data-slot": "select-item-indicator",
                      "data-selected": "",
                      "aria-hidden": "true",
                    },
                    children: ["\u2713"],
                  }
                : null,
            ],
          };
        };

        const entries = visibleEntries();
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
            attrs: { role: "group", "data-slot": "select-group", "aria-label": section.group },
            children: [
              // The group's name is the aria-label above; the visible label is
              // the reference's group-label part, hidden so it is not announced
              // a second time.
              {
                tag: "span",
                attrs: {
                  "data-part": "label",
                  "data-slot": "select-group-label",
                  "aria-hidden": "true",
                },
                children: [section.group],
              },
              ...section.options.map(optionDescription),
            ],
          });
        });

        const activeEntryIndex = open ? resolveActive(navEntries(), active()) : undefined;
        const nav = navEntries();
        const activeEntry =
          activeEntryIndex === undefined ? undefined : nav[activeEntryIndex];

        const allState = selectAllState();
        const selectAllRow: Child = selectAllEnabled()
          ? {
              tag: "div",
              key: "select-all",
              attrs: {
                role: "option",
                id: optionDomId(instanceId(), -1),
                "aria-selected": allState.checked ? "true" : "false",
                "aria-checked": allState.checked
                  ? "true"
                  : allState.indeterminate
                    ? "mixed"
                    : "false",
                "aria-disabled": allState.values.length === 0 ? "true" : undefined,
                "data-part": "all",
                "data-slot": "select-select-all",
                "data-state": allState.checked
                  ? "checked"
                  : allState.indeterminate
                    ? "indeterminate"
                    : "unchecked",
                "data-checked": allState.checked ? "" : undefined,
                "data-indeterminate": allState.indeterminate ? "" : undefined,
                "data-disabled": allState.values.length === 0 ? "" : undefined,
                "data-active": open && active() === SELECT_ALL ? "" : undefined,
                "data-highlighted": open && active() === SELECT_ALL ? "" : undefined,
              },
              on: { click: () => toggleAll() },
              children: ["Select all"],
            }
          : null;

        const searchField: Child = p.searchable
          ? {
              tag: "input",
              key: "search",
              ref: searchInputRef,
              attrs: {
                type: "text",
                role: "combobox",
                autocomplete: "off",
                value: query(),
                "aria-label": p.label === "" ? "Search options" : `Search ${p.label}`,
                "aria-autocomplete": "list",
                "aria-expanded": "true",
                "aria-controls": listboxId(),
                "aria-activedescendant":
                  activeEntry === undefined
                    ? undefined
                    : optionDomId(instanceId(), activeEntry.index),
                "data-part": "input",
                "data-slot": "select-input",
              },
              on: { input: onSearchInput, keydown: onSearchKeyDown },
            }
          : null;

        const statusField: Child =
          p.status === undefined
            ? null
            : {
                tag: "div",
                key: "status",
                attrs: {
                  role: "status",
                  "aria-live": "polite",
                  "aria-atomic": "true",
                  "data-part": "status",
                  "data-slot": "select-status",
                },
                children: [p.status],
              };

        const panelDescription = (): Child => ({
          tag: "div",
          portal: true,
          ref: panelRef,
          attrs: {
            "data-select-panel": "",
            "data-slot": "select-content",
            "data-state": "open",
            "data-multiple": p.multiple ? "" : undefined,
          },
          children: [
            searchField,
            {
              tag: "div",
              attrs: {
                role: "listbox",
                id: listboxId(),
                // The panel's list is a part (the panel div around it keeps its
                // data-select-panel hook and stays unmarked: the names a part
                // takes are the ones the stylesheet and the docs already use).
                "data-part": "listbox",
                "data-slot": "select-list",
                // Focus stays on the trigger, so the list itself is not a tab
                // stop; aria-activedescendant on the trigger names the row.
                tabindex: -1,
                "aria-multiselectable": p.multiple ? "true" : "false",
                "aria-label": p.label === "" ? undefined : p.label,
                "data-value": selected.length === 0 ? undefined : selected.join(" "),
                "data-has-icons": p.options.some((option) => option.icon !== undefined)
                  ? ""
                  : undefined,
              },
              children: selectAllRow === null ? rows : [selectAllRow, ...rows],
            },
            statusField,
          ],
        });

        const clearButton: Child = {
          tag: "button",
          key: "clear",
          attrs: {
            type: "button",
            "aria-label": "Clear",
            tabindex: -1,
            "data-clear": "",
            "data-slot": "select-clear",
          },
          on: {
            click: (event) => {
              event.preventDefault();
              event.stopPropagation();
              clear();
            },
          },
          children: ["\u00d7"],
        };

        const showClear = p.clearable && !p.disabled && selected.length > 0;

        return {
          tag: "div",
          attrs: {
            "data-slot": "select",
            "data-state": open ? "open" : "closed",
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "data-multiple": p.multiple ? "" : undefined,
            "data-value": selected.length === 0 ? undefined : selected.join(" "),
          },
          children: [
            {
              tag: "button",
              ref: triggerRef,
              attrs: {
                type: "button",
                role: "combobox",
                // The trigger is the part a host may want to own: it is the
                // element a select looks like, and the one a host wraps.
                "data-part": "button",
                "data-slot": "select-trigger",
                "aria-haspopup": "listbox",
                "aria-expanded": open ? "true" : "false",
                // Only while the listbox exists: a combobox must not reference
                // an id that is not in the document.
                "aria-controls": open ? listboxId() : undefined,
                "aria-label": p.label === "" ? undefined : p.label,
                "aria-disabled": p.disabled ? "true" : undefined,
                "aria-activedescendant":
                  activeEntry === undefined
                    ? undefined
                    : optionDomId(instanceId(), activeEntry.index),
                disabled: p.disabled ? true : undefined,
                "data-value": selected.length === 0 ? undefined : selected.join(" "),
                "data-state": open ? "open" : "closed",
                "data-disabled": p.disabled ? "" : undefined,
                "data-readonly": p.readOnly ? "" : undefined,
                "data-invalid": p.invalid ? "" : undefined,
                "aria-readonly": p.readOnly ? "true" : undefined,
                "aria-invalid": p.invalid ? "true" : undefined,
                "data-placeholder": selected.length === 0 ? "" : undefined,
              },
              on: {
                click: () => togglePicker(),
                keydown: onTriggerKeyDown,
              },
              children: [
                p.valueIcon && selectedOption?.icon !== undefined
                  ? {
                      tag: "span",
                      attrs: {
                        "data-part": "icon",
                        "data-slot": "select-value-icon",
                        "aria-hidden": "true",
                      },
                      children: [selectedOption.icon],
                    }
                  : null,
                {
                  tag: "span",
                  attrs: { "data-select-value": "", "data-slot": "select-value" },
                  children: [text],
                },
                showClear ? clearButton : null,
              ],
            },
            open ? panelDescription() : null,
          ],
        };
      },
    };
  },
});
