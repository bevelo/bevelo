// A listbox on the headless kernel: one tab stop, real focus on the options,
// no DOM of its own.
//
// It follows the APG listbox pattern. Each option is focusable and exactly one
// holds the list's tab stop: the option focused last, else the first enabled
// selected one, else the first enabled one. With `virtualFocus`, focus stays on
// the list and aria-activedescendant names the highlighted option instead.
//
// What the primitive owns:
//
// - **Selection.** `value` is controlled when the host supplies it; the
//   kernel's controlled latch keeps the local write out. Every change goes
//   through `onChange(value, details)` with a reason, and `details.cancel()`
//   refuses it. A single list reports `null` for no selection, which a
//   controlled host can pass back as is.
// - **Activation.** With "automatic" (a single list's default) the selection
//   follows the keys; with "manual" (a multiple list's default) Space and Enter
//   choose. A multiple list takes Shift ranges from an anchor, Ctrl or Cmd to
//   move or toggle without replacing, and Ctrl+A for everything
//   (./listbox-selection holds the maths).
// - **The active option.** It is the option's value, so it survives a
//   re-render that moves or removes rows. `focusRequest` asks the bound root to
//   move DOM focus to the tab stop, which only the binding can do.
// - **The form.** One hidden input per selected value under `name`, and with
//   `required` a hidden input that blocks submission while nothing is chosen.
//
// The DOM facts (which option took focus, focus that left the list, a form
// reset, a disabled fieldset, scrolling an option into view) live in
// ../bindings/listbox-focus.
//
// Option ids are derived from the position in the host's array, so an id stays
// stable while the rows around it change. The seed comes from the adapter
// (`idSeed`) so a server render and hydration agree.
//
// @stable

import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import type { ReadingDirectionProbe } from "../kernel/input";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { bindListboxFocus } from "../bindings/listbox-focus";
import { readDirectionForKey } from "../bindings/roving-dom";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import {
  asValues,
  groupOptionSections,
  indexOptions,
  isSelected,
  optionDomId,
  resolveActive,
} from "./listbox-logic";
import type { IndexedOption, ListboxOption, OptionSection } from "./listbox-logic";
import {
  allToggled,
  listboxStep,
  rangeSelection,
  sameValues,
  stepFrom,
  toggledValues,
} from "./listbox-selection";
import type { ListboxStep, RangeAnchor, StepRow } from "./listbox-selection";
import { isTypeaheadKey, typeaheadStep } from "../foundation/lists";
import type { TypeaheadRow } from "../foundation/lists";
import { ariaFlag, ariaTrue, attrFlag } from "./internal-attrs";

// ---------------------------------------------------------------------------
// The option model (re-exported from ./listbox-logic)
// ---------------------------------------------------------------------------
//
// The mention menu consumes these helpers too. They are implemented in
// ./listbox-logic and this module owns no second copy, so the consumers can
// never disagree about an id, a selection or a type-ahead step.
export {
  asValues,
  enabledValues,
  firstEnabled,
  firstSelectedEnabled,
  groupOptionSections,
  indexOptions,
  isSelected,
  moveEnabled,
  optionDomId,
  resolveActive,
  typeaheadEnabled,
} from "./listbox-logic";
export type { IndexedOption, ListboxOption, OptionSection, ValueChange } from "./listbox-logic";

/** Why a listbox's selection changed. */
export type ListboxChangeReason = "item-press" | "list-navigation" | "reset" | "imperative";

/** A listbox's selection as it reports it: a value, the values with `multiple`, or `null` for none. */
export type ListboxValue = string | string[] | null;

/** Reports a listbox's next selection and why. `details.cancel()` keeps the current one. */
export type ListboxValueChange = (
  value: ListboxValue,
  details: ChangeDetails<ListboxChangeReason>,
) => void;

export type PrimitiveListboxOptions = {
  /** The host's selection. A present value makes selection controlled; `null` is none. */
  value?: string | readonly string[] | null;
  /** What is selected when the host does not control it, and what a form reset returns to. */
  defaultValue?: string | readonly string[] | null;
  /** Whether more than one option can be selected. */
  multiple?: boolean;
  /** Disables the whole list: no tab stop, no keys, no selection, nothing submitted. */
  disabled?: boolean;
  /** Keeps the selection: keys and presses still move focus. */
  readOnly?: boolean;
  /** Blocks the form's submission while nothing is selected. */
  required?: boolean;
  /** Whether the selection follows the keys ("automatic") or waits for Space and Enter ("manual"). Defaults to automatic for one value, manual with `multiple`. */
  activation?: "automatic" | "manual";
  /** Whether a press on the selected option of a single list unselects it. */
  deselectable?: boolean;
  /** Whether the arrows wrap from one end to the other. Defaults to true. */
  loop?: boolean;
  /** Keeps focus on the list, which names the highlighted option through aria-activedescendant. */
  virtualFocus?: boolean;
  /** Axis for arrow navigation. */
  orientation?: "horizontal" | "vertical";
  /** Accessible name of the listbox. */
  label?: string;
  /** Form field name: each selected value is submitted under it. */
  name?: string;
  /** Id of a form elsewhere on the page that the list belongs to. */
  form?: string;
  /** The rows. */
  options?: readonly ListboxOption[];
  /** Publishes the indicator part for a selected row. */
  indicator?: boolean;
  /** Reports a new selection. */
  onChange?: ListboxValueChange;
  /** Reads the writing direction a key was pressed in, for a horizontal list. */
  directionForKey?: ReadingDirectionProbe;
  /** Id prefix for the option ids. A host value wins over a generated id. */
  id?: string;
  /**
   * A stable seed for the generated id, supplied by an adapter that can make one
   * that agrees across a server render and hydration. Never written to the DOM.
   */
  idSeed?: string;
};

export type PrimitiveListboxState = {
  /** The selection in effect: the host's value, or the uncontrolled copy. */
  value: string | readonly string[] | null | undefined;
  /** The option focused or highlighted last, by value. */
  active: string | undefined;
  /** Whether focus is in the list. */
  inside: boolean;
  /** Bumped to ask the bound root to move focus to the tab stop. */
  focusRequest: number;
  /** Whether a disabled fieldset around the list disables it. */
  formDisabled: boolean;
  /** The type-ahead buffer, extended/restarted/emptied per keystroke. */
  typed: string;
  /** The id this instance's option ids are built from when the host gave none. */
  autoId: string;
};

export type PrimitiveListboxApi = {
  /** The selection as the listbox renders it. */
  values(): string[];
  /** The single selected value, or the first of a multi-select. */
  value(): string | undefined;
  /** The option focused or highlighted last. */
  activeValue(): string | undefined;
  /** The option that holds the tab stop. */
  stop(): string | undefined;
  /** Selects a value as a press on its option would, without moving focus. */
  select(value: string, event?: unknown): void;
  /** Moves the highlight without selecting anything. */
  setActive(value: string | undefined): void;
  /** The host's rows, indexed by position in its array. */
  entries(): IndexedOption[];
  /** The rows split into consecutive runs sharing a group heading. */
  sections(): OptionSection[];
  /** The position of the active row in the rendered options, or undefined. */
  activeIndex(): number | undefined;
  /** The option id at a host-array position. */
  optionId(index: number): string;
  /** The id prefix the option ids use. */
  instanceId(): string;
  /** Asks for a selection and reports it; returns whether it went through. */
  writeSelection(next: readonly string[], reason?: ListboxChangeReason, event?: unknown): boolean;
  /** Selects every enabled option of a multiple list. */
  selectAll(): boolean;
  /** Selects nothing. */
  clear(): boolean;
  /** Returns to `defaultValue`, as a form reset does. */
  reset(): void;
  /** The key model, for the root's keydown. */
  keyDown(event: unknown): void;
  /** A press on an option. */
  press(value: string, event?: unknown): void;
  /** Focus landed on an option. */
  focused(value: string): void;
  /** Focus landed on the list itself: virtual focus highlights the tab stop, real focus asks to move to it. */
  enter(): void;
  /** Focus left the list. */
  leave(): void;
  /** Asks the bound root to move focus to the tab stop, or to the list with virtual focus. */
  requestFocus(): void;
  /** Whether a disabled fieldset disables the list. */
  setFormDisabled(disabled: boolean): void;
  /** Whether the list takes no input: disabled, or in a disabled fieldset. */
  isDisabled(): boolean;
  /** Advances the type-ahead buffer the key handler keeps across keystrokes. */
  setTyped(typed: string): void;
  /** The current type-ahead buffer. */
  typed(): string;
};

/** The id prefix for an instance: the host's when it gave one. */
function instanceIdOf(state: PrimitiveListboxState, options: PrimitiveListboxOptions): string {
  const host = options.id;
  return host !== undefined && host !== "" ? host : state.autoId;
}

/** The option a slot address names; no address means the first repetition. */
function optionAt(
  options: PrimitiveListboxOptions,
  index: number | undefined,
): ListboxOption | undefined {
  return index === undefined ? options.options?.[0] : options.options?.[index];
}

/** The activation in effect: the host's, or the APG's default for the mode. */
function activationOf(options: PrimitiveListboxOptions): "automatic" | "manual" {
  return options.activation ?? (options.multiple === true ? "manual" : "automatic");
}

let cachedStopOptions: readonly ListboxOption[] | undefined;
let cachedStopActive: string | undefined;
let cachedStopSelected: readonly string[] | undefined;
let cachedStopResult: string | undefined;

/**
 * The option that holds the tab stop: the one focused last while it is in the
 * list, else the first enabled selected one, else the first enabled one, else
 * the first.
 */
function stopOf(
  options: readonly ListboxOption[],
  active: string | undefined,
  selected: readonly string[],
): string | undefined {
  if (
    cachedStopOptions === options &&
    cachedStopActive === active &&
    cachedStopSelected === selected
  ) {
    return cachedStopResult;
  }
  let result: string | undefined;
  if (active !== undefined && options.some((option) => option.value === active)) {
    result = active;
  } else {
    const selectedSet = new Set(selected);
    let firstEnabledOpt: ListboxOption | undefined;
    let firstSelectedOpt: ListboxOption | undefined;
    for (const option of options) {
      if (option.disabled === true) continue;
      if (firstEnabledOpt === undefined) firstEnabledOpt = option;
      if (selectedSet.has(option.value)) {
        firstSelectedOpt = option;
        break;
      }
    }
    result = (firstSelectedOpt ?? firstEnabledOpt ?? options[0])?.value;
  }
  cachedStopOptions = options;
  cachedStopActive = active;
  cachedStopSelected = selected;
  cachedStopResult = result;
  return result;
}

let cachedListboxRawVal: string | readonly string[] | null | undefined;
let cachedListboxValSet: ReadonlySet<string> = new Set();

function selectedSetOf(value: string | readonly string[] | null | undefined): ReadonlySet<string> {
  if (value === cachedListboxRawVal) {
    return cachedListboxValSet;
  }
  cachedListboxRawVal = value;
  cachedListboxValSet = new Set(asValues(value));
  return cachedListboxValSet;
}

/** Ctrl on Windows and Linux, Cmd on Apple platforms. */
function withModifier(event: unknown): boolean {
  const raw = event as { ctrlKey?: unknown; metaKey?: unknown } | null | undefined;
  return raw?.ctrlKey === true || raw?.metaKey === true;
}

/** Whether a press came from a pointer that has modifier keys, unlike touch or a screen reader. */
function hasModifierKeys(event: unknown): boolean {
  const raw = event as { pointerType?: unknown; detail?: unknown; type?: unknown } | null | undefined;
  if (raw === undefined || raw === null || raw.type !== "click") {
    return false;
  }
  if (raw.pointerType === "touch" || raw.pointerType === "pen") {
    return false;
  }
  // A click a screen reader or a key synthesized has no pointer behind it.
  return raw.pointerType === "mouse" || raw.detail !== 0;
}

/** Whether a keydown landed on an option rendered as a link, which follows itself on Enter. */
function onLink(event: unknown): boolean {
  const target = (event as { target?: unknown } | null)?.target as
    | { matches?: (selector: string) => boolean }
    | undefined;
  return typeof target?.matches === "function" && target.matches("a[href]");
}

export const listboxPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveListboxOptions,
  PrimitiveListboxState,
  PrimitiveListboxApi
>({
  name: "listbox",
  defaults: {
    multiple: false,
    disabled: false,
    readOnly: false,
    required: false,
    deselectable: false,
    loop: true,
    virtualFocus: false,
    label: "",
    options: [],
    indicator: false,
    directionForKey: readDirectionForKey,
  },
  options: {
    value: "value",
    defaultValue: "value",
    multiple: "boolean",
    disabled: "boolean",
    readOnly: "boolean",
    required: "boolean",
    activation: "string",
    deselectable: "boolean",
    loop: "boolean",
    virtualFocus: "boolean",
    orientation: "string",
    label: "string",
    name: "string",
    form: "string",
    options: "value",
    indicator: "boolean",
    onChange: "callback",
    directionForKey: "callback",
    id: "id",
    idSeed: "id",
  },
  live: ["inside", "typed"],
  controlled: ["value"],
  state: (options) => ({
    value: options.value !== undefined ? options.value : options.defaultValue,
    active: undefined,
    inside: false,
    focusRequest: 0,
    formDisabled: false,
    typed: "",
    autoId:
      options.id !== undefined && options.id !== "" ? "" : generateId("listbox", options.idSeed),
  }),
  api: ({ get, set, options, emit }) => {
    const rows = (): readonly ListboxOption[] => options().options ?? [];
    const entriesNow = (): IndexedOption[] => indexOptions(rows());
    const currentValues = (): readonly string[] => asValues(get().value);
    const instanceId = (): string => instanceIdOf(get(), options());
    const isDisabled = (): boolean => options().disabled === true || get().formDisabled;
    const order = (): string[] => rows().map((option) => option.value);
    const enabledSet = (): Set<string> => {
      const set = new Set<string>();
      for (const option of rows()) {
        if (option.disabled !== true) set.add(option.value);
      }
      return set;
    };
    const selectable = (value: string): boolean =>
      rows().some((option) => option.value === value && option.disabled !== true);
    const stop = (): string | undefined => stopOf(rows(), get().active, currentValues());

    // Where Shift ranges start, set by every choice made without Shift.
    let anchor: RangeAnchor | null = null;

    const commit = (
      next: readonly string[],
      reason: ListboxChangeReason,
      event?: unknown,
    ): boolean => {
      if (reason !== "reset" && (isDisabled() || options().readOnly === true)) {
        return false;
      }
      const reported: ListboxValue =
        options().multiple === true ? [...next] : (next[0] ?? null);
      const details = createDetails<ListboxChangeReason>({
        reason,
        ...(event === undefined ? {} : { event }),
      });
      emit("onChange", reported, details);
      if (details.canceled) {
        return false;
      }
      set({ value: reported });
      if (next.length === 0) {
        anchor = null;
      }
      // A selection set from outside the list starts ranges and the tab stop over.
      if (reason === "reset" || reason === "imperative") {
        anchor = null;
        if (!get().inside) {
          set({ active: undefined });
        }
      }
      return true;
    };

    // Chooses an option of a single list. Choosing the selected one again
    // keeps it, or unselects it with `deselectable`.
    const choose = (value: string, reason: ListboxChangeReason, event?: unknown): void => {
      if (!selectable(value)) {
        return;
      }
      if (currentValues().includes(value)) {
        if (options().deselectable === true && reason === "item-press") {
          commit([], reason, event);
        }
        return;
      }
      commit([value], reason, event);
    };

    const toggle = (value: string, reason: ListboxChangeReason, event?: unknown): void => {
      if (!selectable(value)) {
        return;
      }
      const next = toggledValues(currentValues(), value);
      if (commit(next, reason, event)) {
        anchor = { value, base: next };
      }
    };

    const replace = (value: string, reason: ListboxChangeReason, event?: unknown): void => {
      if (!selectable(value)) {
        return;
      }
      if (!sameValues(currentValues(), [value]) && !commit([value], reason, event)) {
        return;
      }
      anchor = { value, base: [value] };
    };

    // Selects from the anchor to `to`. Without an anchor, the range starts at
    // `from`, the option focus was on, or at `to` itself.
    const extend = (
      to: string,
      from: string | undefined,
      additive: boolean,
      reason: ListboxChangeReason,
      event?: unknown,
    ): void => {
      const list = order();
      if (anchor === null || !list.includes(anchor.value)) {
        anchor = { value: from ?? to, base: [...currentValues()] };
      }
      const allowed = enabledSet();
      const next = rangeSelection(list, anchor, to, additive, (value) => allowed.has(value));
      if (!sameValues(next, currentValues())) {
        commit(next, reason, event);
      }
    };

    const activate = (value: string): void => {
      if (get().active !== value) {
        set({ active: value });
      }
    };

    const requestFocus = (): void => {
      set({ focusRequest: get().focusRequest + 1 });
    };

    // Moves to an option from a key, and focus with it.
    const moveTo = (value: string): void => {
      activate(value);
      requestFocus();
    };

    // A range adds to the selection always when choosing waits for Space, and
    // with Ctrl or Cmd when a press replaces it.
    const additive = (event: unknown): boolean =>
      activationOf(options()) === "manual" || withModifier(event);

    const navigate = (event: unknown, step: ListboxStep, current: string | undefined, shiftKey: boolean): void => {
      const p = options();
      const extending = shiftKey && p.multiple === true;
      const stepRows: StepRow[] = rows().map((option) => ({
        value: option.value,
        disabled: option.disabled === true,
      }));
      const next = stepFrom(stepRows, current, step, extending ? false : p.loop !== false);
      if (next === undefined) {
        return;
      }
      preventInputDefault(event);
      if (next !== current) {
        moveTo(next);
      }
      if (extending) {
        extend(next, current, additive(event), "list-navigation", event);
        return;
      }
      if (activationOf(p) !== "automatic" || withModifier(event)) {
        return;
      }
      if (p.multiple === true) {
        replace(next, "list-navigation", event);
      } else {
        choose(next, "list-navigation", event);
      }
    };

    // Space or Enter on the focused option.
    const activateKey = (event: unknown, current: string | undefined, shiftKey: boolean): void => {
      if (current === undefined) {
        return;
      }
      if (onLink(event)) {
        return;
      }
      preventInputDefault(event);
      const p = options();
      if (p.multiple !== true) {
        choose(current, "item-press", event);
        return;
      }
      if (shiftKey) {
        extend(current, anchor?.value, additive(event), "item-press", event);
        return;
      }
      if (activationOf(p) === "manual" || withModifier(event)) {
        toggle(current, "item-press", event);
        return;
      }
      replace(current, "item-press", event);
    };

    // Moves to the next option whose label starts with what was typed, and
    // selects it when the selection follows focus. Returns whether one matched.
    const typed = (event: unknown, text: string, current: string | undefined): boolean => {
      const typeRows: TypeaheadRow[] = rows().map((option) => ({
        id: option.value,
        label: option.label,
        disabled: option.disabled === true,
      }));
      const buffer = get().typed;
      // A longer search matches from the top, so the option it started on can match again.
      let step = buffer === "" ? undefined : typeaheadStep(typeRows, null, buffer, text);
      if (step === undefined || step.buffer !== buffer + text) {
        step = typeaheadStep(typeRows, current ?? null, "", text);
      }
      set({ typed: step.buffer });
      if (!step.claimed || step.target === null) {
        return false;
      }
      preventInputDefault(event);
      moveTo(step.target);
      const p = options();
      if (activationOf(p) !== "automatic") {
        return true;
      }
      if (p.multiple === true) {
        replace(step.target, "list-navigation", event);
      } else {
        choose(step.target, "list-navigation", event);
      }
      return true;
    };

    const keyDown = (event: unknown): void => {
      const stroke = inputKeyStroke(event);
      if (stroke === undefined || isDisabled() || stroke.altKey) {
        return;
      }
      const p = options();
      const current = stop();
      const key = stroke.key;
      if (withModifier(stroke) && key.toLowerCase() === "a" && !stroke.shiftKey) {
        if (p.multiple !== true) {
          return;
        }
        preventInputDefault(event);
        const allowed = enabledSet();
        const next = allToggled(currentValues(), order().filter((value) => allowed.has(value)));
        if (!sameValues(next, currentValues())) {
          commit(next, "list-navigation", event);
        }
        return;
      }
      const orientation = p.orientation ?? "vertical";
      let step = listboxStep(key, orientation);
      if (step !== undefined && orientation === "horizontal" && typeof step === "number") {
        if (p.directionForKey?.(event) === "rtl") {
          step = -step;
        }
      }
      if (step !== undefined) {
        set({ typed: "" });
        navigate(event, step, current, stroke.shiftKey);
        return;
      }
      if (key === " " && get().typed !== "") {
        // Space continues a search while it still matches.
        if (typed(event, key, current)) {
          return;
        }
        set({ typed: "" });
      }
      if (key === " " || key === "Enter") {
        set({ typed: "" });
        activateKey(event, current, stroke.shiftKey);
        return;
      }
      if (isTypeaheadKey(stroke)) {
        typed(event, key, current);
        return;
      }
      set({ typed: "" });
    };

    // A click, a tap or a screen reader's activation on an option. Touch and
    // screen readers have no modifier keys, so where a press would replace the
    // selection, theirs toggles.
    const pressSelect = (value: string, event?: unknown): void => {
      const p = options();
      if (p.multiple !== true) {
        choose(value, "item-press", event);
        return;
      }
      const modifiers = hasModifierKeys(event);
      const shiftKey = (event as { shiftKey?: unknown } | undefined)?.shiftKey === true;
      if (modifiers && shiftKey) {
        extend(value, undefined, additive(event), "item-press", event);
        return;
      }
      if (activationOf(p) === "manual" || !modifiers || withModifier(event)) {
        toggle(value, "item-press", event);
        return;
      }
      replace(value, "item-press", event);
    };

    // A press also moves focus to the option, or to the list with virtual focus.
    const press = (value: string, event?: unknown): void => {
      if (isDisabled() || !selectable(value)) {
        return;
      }
      activate(value);
      requestFocus();
      pressSelect(value, event);
    };

    return {
      values() {
        return [...currentValues()];
      },
      value() {
        return currentValues()[0];
      },
      activeValue() {
        return get().active;
      },
      stop,
      select(value, event) {
        if (!isDisabled()) {
          pressSelect(value, event);
        }
      },
      setActive(value) {
        if (value !== undefined && !selectable(value)) {
          return;
        }
        if (get().active !== value) {
          set({ active: value });
        }
      },
      entries() {
        return entriesNow();
      },
      sections() {
        return groupOptionSections(entriesNow());
      },
      activeIndex() {
        return resolveActive(entriesNow(), get().active);
      },
      optionId(index) {
        return optionDomId(instanceId(), index);
      },
      instanceId,
      writeSelection(next, reason = "imperative", event) {
        return commit(next, reason, event);
      },
      selectAll() {
        if (options().multiple !== true) {
          return false;
        }
        const selected = currentValues();
        const selectedSet = new Set(selected);
        const allowed = enabledSet();
        const missing = order().filter((value) => allowed.has(value) && !selectedSet.has(value));
        return missing.length > 0 && commit([...selected, ...missing], "imperative");
      },
      clear() {
        return commit([], "imperative");
      },
      reset() {
        const p = options();
        if (p.value !== undefined && p.defaultValue === undefined) {
          return;
        }
        const next = asValues(p.defaultValue);
        if (!sameValues(next, currentValues())) {
          commit(next, "reset");
        }
      },
      keyDown,
      press,
      focused(value) {
        set({ active: value, inside: true });
      },
      enter() {
        if (isDisabled()) {
          return;
        }
        if (options().virtualFocus === true) {
          set({ inside: true, ...(get().active === undefined ? { active: stop() } : {}) });
          return;
        }
        requestFocus();
      },
      leave() {
        set({ inside: false, typed: "" });
      },
      requestFocus,
      setFormDisabled(disabled) {
        if (get().formDisabled !== disabled) {
          set({ formDisabled: disabled });
        }
      },
      isDisabled,
      setTyped(value) {
        if (get().typed !== value) {
          set({ typed: value });
        }
      },
      typed() {
        return get().typed;
      },
    };
  },
  slots: (state, options) => {
    const values = asValues(state.value);
    const selectedSet = selectedSetOf(state.value);
    const instanceId = (): string => instanceIdOf(state, options);
    const listDisabled = options.disabled === true || state.formDisabled;
    const virtual = options.virtualFocus === true;
    const orientation = options.orientation ?? "vertical";
    const stop = stopOf(options.options ?? [], state.active, values);
    const disabledRow = (option: ListboxOption | undefined): boolean =>
      listDisabled || option?.disabled === true;
    let cachedSections: OptionSection[] | undefined;
    const groupAt = (index: number | undefined): OptionSection | undefined => {
      cachedSections ??= groupOptionSections(indexOptions(options.options ?? []));
      return cachedSections[index ?? 0];
    };
    const name = options.name ?? "";
    const optionTabIndex = (option: ListboxOption): number | undefined => {
      if (listDisabled || virtual) {
        return undefined;
      }
      return option.value === stop ? 0 : -1;
    };

    const slots: Record<
      string,
      SlotDefinition<PrimitiveListboxOptions, PrimitiveListboxState, PrimitiveListboxApi>
    > = {
      root: {
        tag: "div",
        role: "listbox",
        state: () => {
          const entries = indexOptions(options.options ?? []);
          return {
            value: state.value,
            values,
            activeValue: state.active,
            activeIndex: resolveActive(entries, state.active),
            multiple: options.multiple === true,
            disabled: listDisabled,
          };
        },
        attrs: (): Record<string, AttrValue> => {
          // The list takes focus itself only with virtual focus, or when no
          // option is left to hold the tab stop. Otherwise a press on its
          // padding focuses it, and it hands focus to the tab stop.
          const tabindex = listDisabled
            ? undefined
            : virtual || stop === undefined
              ? 0
              : -1;
          return {
            role: "listbox",
            "data-slot": "listbox",
            "aria-multiselectable": ariaFlag(options.multiple === true),
            "aria-orientation": orientation,
            "aria-label":
              options.label === "" || options.label === undefined ? undefined : options.label,
            "aria-disabled": ariaTrue(listDisabled),
            "aria-readonly": ariaTrue(options.readOnly === true),
            "aria-required": ariaTrue(options.required === true),
            tabindex,
            "data-orientation": orientation,
            "data-multiple": attrFlag(options.multiple === true),
            "data-disabled": attrFlag(listDisabled),
            "data-readonly": attrFlag(options.readOnly === true),
            "data-value": values.length === 0 ? undefined : values.join(" "),
            "data-has-icons": attrFlag((options.options ?? []).some((option) => option.icon !== undefined)),
          };
        },
        live: (current, opts) => {
          if (opts.virtualFocus !== true || !current.inside) {
            return { "aria-activedescendant": undefined };
          }
          const activeIndex = resolveActive(indexOptions(opts.options ?? []), current.active);
          return {
            "aria-activedescendant":
              activeIndex === undefined
                ? undefined
                : optionDomId(instanceIdOf(current, opts), activeIndex),
          };
        },
        on: (_current, _options, ctx) => ({
          keydown: (event) => ctx.api.keyDown(event),
        }),
        bind: (el, ctx) => bindListboxFocus(el, ctx),
      },
      option: {
        tag: "div",
        role: "option",
        selects: (current, opts, address) => {
          const option = optionAt(opts, address.index);
          const selected = asValues(current.value);
          const currentSelected = selectedSetOf(current.value);
          return [
            option?.value,
            option?.label,
            option?.disabled === true,
            option?.icon,
            option !== undefined && currentSelected.has(option.value),
            opts.disabled === true || current.formDisabled,
            opts.virtualFocus === true,
            option !== undefined && stopOf(opts.options ?? [], current.active, selected) === option.value,
            instanceIdOf(current, opts),
            address.index,
          ];
        },
        when: (_current, _options, address) => optionAt(options, address.index) !== undefined,
        state: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          return {
            index: address.index ?? 0,
            value: option?.value,
            label: option?.label,
            disabled: disabledRow(option),
            selected: option === undefined ? false : selectedSet.has(option.value),
            active: option !== undefined && state.active === option.value,
          };
        },
        attrs: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          if (option === undefined) {
            return {};
          }
          const optionDisabled = disabledRow(option);
          const optionSelected = selectedSet.has(option.value);
          return {
            role: "option",
            id: optionDomId(instanceId(), address.index ?? 0),
            tabindex: optionTabIndex(option),
            "aria-selected": ariaFlag(optionSelected),
            "aria-disabled": ariaTrue(optionDisabled),
            "data-value": option.value,
            "data-state": optionDisabled ? "disabled" : optionSelected ? "selected" : "idle",
            "data-selected": attrFlag(optionSelected),
            "data-disabled": attrFlag(optionDisabled),
            "data-slot": "listbox-item",
            "data-has-icon": attrFlag(option.icon !== undefined),
          };
        },
        live: (current, opts, address) => {
          const option = optionAt(opts, address.index);
          const isActive = option !== undefined && current.inside && current.active === option.value;
          return {
            "data-active": attrFlag(isActive),
            "data-highlighted": attrFlag(isActive),
          };
        },
        on: (_current, _options, ctx, address) => {
          const option = optionAt(options, address.index);
          // A disabled row has no listener at all: "not clickable" is a fact
          // about the markup rather than a guard inside a handler that runs.
          if (option === undefined || disabledRow(option)) {
            return {};
          }
          return {
            // A Shift press would select the page's text. The press moves
            // focus itself.
            mousedown: (event) => {
              if ((event as { shiftKey?: unknown }).shiftKey === true && options.multiple === true) {
                preventInputDefault(event);
              }
            },
            click: (event) => ctx.api.press(option.value, event),
          };
        },
      },
      icon: {
        tag: "span",
        when: (_current, _options, address) =>
          optionAt(options, address.index)?.icon !== undefined,
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "icon",
          "data-slot": "listbox-item-icon",
          "aria-hidden": "true",
        }),
      },
      indicator: {
        tag: "span",
        when: (_current, _options, address) => {
          const option = optionAt(options, address.index);
          return (
            options.indicator === true &&
            option !== undefined &&
            isSelected(values, option.value)
          );
        },
        state: (_current, _options, address) => ({
          value: optionAt(options, address.index)?.value,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "indicator",
          "data-slot": "listbox-item-indicator",
          "data-selected": "",
          "aria-hidden": "true",
        }),
      },
      group: {
        tag: "div",
        role: "group",
        when: (_current, _options, address) => groupAt(address.index)?.group !== undefined,
        state: (_current, _options, address) => ({
          group: groupAt(address.index)?.group,
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "listbox-group",
          "aria-label": groupAt(address.index)?.group,
        }),
      },
      // One hidden input per selected value, so a form submits each under the
      // list's name. A disabled list submits nothing.
      carrier: {
        tag: "input",
        when: (_current, _options, address) =>
          name !== "" &&
          options.disabled !== true &&
          address.index !== undefined &&
          address.index < values.length,
        attrs: (_current, _options, address): Record<string, AttrValue> => ({
          type: "hidden",
          name,
          form: options.form === undefined || options.form === "" ? undefined : options.form,
          value: values[address.index ?? 0] ?? "",
          "data-slot": "listbox-carrier",
        }),
      },
      // With `required`, an input the form validates: empty, and so invalid,
      // while nothing is selected. A blocked submission focuses the list.
      validity: {
        tag: "input",
        when: () => options.required === true && options.disabled !== true,
        attrs: (): Record<string, AttrValue> => ({
          hidden: true,
          "aria-hidden": "true",
          tabindex: -1,
          required: true,
          form: options.form === undefined || options.form === "" ? undefined : options.form,
          value: values.join(","),
          "data-slot": "listbox-validity",
        }),
        on: (_current, _options, ctx) => ({
          invalid: () => ctx.api.requestFocus(),
        }),
      },
    };
    return slots;
  },
  agent: {
    actions: {
      select: { args: { value: "string" } },
    },
    contract: ({ api }) => ({
      state: () => JSON.stringify(api.values()),
      restore: (value) => {
        try {
          const next = JSON.parse(value);
          if (!Array.isArray(next) || !next.every((v) => typeof v === "string")) return false;
          api.writeSelection(next);
          return true;
        } catch {
          return false;
        }
      },
    }),
  },
});
