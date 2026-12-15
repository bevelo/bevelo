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
// Internal module: not a public subpath.

import { matchesQuery } from "../foundation/lists";
import { containsSegments, fuzzySegments } from "../foundation/text-fuzzy";
import type { ListboxOption } from "./listbox";

/** The default filter: the folded substring match filter.ts defines, so "cafe"
 * reaches "Café" and a reader never has to type the accent. */
export function defaultOptionFilter(option: ListboxOption, query: string): boolean {
  return matchesQuery(option.label, query);
}

// The composed combobox: the host writes the markup (an input, the item rows,
// chips, a select-all row) and an adapter wires it. Every adapter keeps the
// same four fields and asks `comboboxStep` what a gesture means, so the reports
// a host sees, their order and their reasons are one decision, not five.
// Selection here may hold many values; the primitive above stays single-value.

/** One row of a composed combobox, as the host declared it. */
export interface ComboboxEntry extends ListboxOption {
  /** Extra words the filter matches besides the label. */
  readonly keywords?: readonly string[] | undefined;
}

/** Decides whether a row survives the typed query. */
export type ComboboxMatch = (entry: ComboboxEntry, query: string) => boolean;

/** How a composed combobox filters: off, a named strategy, or the host's predicate. */
export type ComboboxFilterSpec =
  | boolean
  | "contains"
  | "startsWith"
  | "fuzzy"
  | ((option: ComboboxEntry, query: string) => boolean);

/** The predicate a filter spec means. `"fuzzy"` matches as `"contains"` does. */
export function comboboxMatcher(filter: ComboboxFilterSpec | undefined): ComboboxMatch {
  if (filter === false) return () => true;
  if (typeof filter === "function") return filter;
  const prefix = filter === "startsWith";
  return (entry, query) => {
    const needle = query.trim().toLowerCase();
    if (needle === "") return true;
    const test = (text: string): boolean => {
      const folded = text.toLowerCase();
      return prefix ? folded.startsWith(needle) : folded.includes(needle);
    };
    return test(entry.label) || (entry.keywords?.some(test) ?? false);
  };
}

/** A value prop as the list of values it means; `null` and `""` mean none. */
export function comboboxValueList(value: string | readonly string[] | null | undefined): readonly string[] {
  if (value === undefined || value === null || value === "") return [];
  return typeof value === "string" ? [value] : value;
}

/** A run of a label, marked when it is the typed query. */
export interface ComboboxMatchSegment {
  readonly text: string;
  readonly match: boolean;
}

/**
 * Splits a label around the run the query matched, as the "contains" filter
 * compares them: case and accents folded on both sides.
 */
export function comboboxMatchSegments(text: string, query: string): readonly ComboboxMatchSegment[] {
  return containsSegments(text, query);
}

/**
 * Splits a label at every run a fuzzy match found, which is how a command
 * palette filters: each of the query's letters in order, neighbours joined.
 */
export function comboboxFuzzySegments(text: string, query: string): readonly ComboboxMatchSegment[] {
  return fuzzySegments(text, query);
}

const listFormats = /* @__PURE__ */ new Map<string, Intl.ListFormat>();

/**
 * The selected labels as one string, the tail beyond `maxLabels` folded into a
 * count.
 *
 * Without `maxLabels` the labels are joined with commas. With it, the count
 * joins them as a final list item, the way the locale joins a list, so English
 * reads "Apple, Banana, and 2 more". The default count is English, so its list
 * is joined in English however the page is set; a host that passes `moreLabel`
 * has written the count itself, and its own locale joins the list.
 */
export function comboboxValueText(
  labels: readonly string[],
  maxLabels?: number,
  moreLabel?: (count: number) => string,
  locale = "en-US",
): string {
  if (maxLabels === undefined) return labels.join(", ");
  const shown =
    labels.length > maxLabels
      ? [...labels.slice(0, maxLabels), (moreLabel ?? ((count: number) => `${count} more`))(labels.length - maxLabels)]
      : labels;
  if (typeof Intl.ListFormat !== "function") return shown.join(", ");
  const tag = moreLabel ? locale : "en-US";
  let format = listFormats.get(tag);
  if (format === undefined) {
    format = new Intl.ListFormat(tag, { type: "conjunction" });
    listFormats.set(tag, format);
  }
  return format.format(shown);
}

/** The select-all row's mark for a selection against the rows that match. */
export function comboboxSelectAllState(
  selected: number,
  matching: number,
): { readonly checked: boolean; readonly indeterminate: boolean } {
  return { checked: selected > 0 && selected >= matching, indeterminate: selected > 0 && selected < matching };
}

/** What a composed combobox holds between gestures. */
export interface ComboboxSnapshot {
  readonly values: readonly string[];
  readonly open: boolean;
  readonly query: string;
  /** The highlighted row's value. */
  readonly active: string | undefined;
}

/** The host's settings a gesture is judged against. */
export interface ComboboxPolicy {
  readonly multiple: boolean;
  readonly maxSelected: number | undefined;
  /** Enter with no highlighted row chooses the typed text. */
  readonly allowCustomValue: boolean;
  readonly disabled: boolean;
  /** Shows the value but refuses every change and never opens. */
  readonly readOnly: boolean;
  /** The arrows wrap from the last row to the first. */
  readonly loop: boolean;
  /** The text a chosen value puts in a single-value input. */
  readonly labelFor: (value: string) => string;
}

/**
 * One thing the adapter does, in order: write the field unless the host
 * controls it, then call the matching callback (`onChange`, `onOpenChange`,
 * `onInput`, `onHighlight`).
 */
export type ComboboxReport =
  | { readonly kind: "value"; readonly values: readonly string[]; readonly reason: string }
  | { readonly kind: "open"; readonly open: boolean; readonly reason: string }
  | { readonly kind: "query"; readonly query: string }
  | { readonly kind: "highlight"; readonly value: string | undefined; readonly index: number };

/** A gesture or an imperative call on a composed combobox. */
export type ComboboxCommand =
  | { readonly type: "toggle"; readonly value: string }
  | { readonly type: "remove"; readonly value: string }
  | { readonly type: "selectAll"; readonly enabled: readonly string[] }
  | { readonly type: "clear" }
  | { readonly type: "set"; readonly value: string | readonly string[] | null }
  | { readonly type: "type"; readonly text: string }
  | { readonly type: "query"; readonly text: string }
  | { readonly type: "open"; readonly open: boolean; readonly reason: string }
  | { readonly type: "highlight"; readonly value: string | undefined; readonly index: number }
  | { readonly type: "key"; readonly key: string; readonly visible: readonly string[] };

/** What a command produced; `handled` asks the adapter to prevent the key's default. */
export interface ComboboxStep {
  readonly reports: readonly ComboboxReport[];
  readonly handled: boolean;
}

const IDLE: ComboboxStep = { reports: [], handled: false };

/** Whether `value` is unselected and the selection is already full. */
export function comboboxLimitReached(
  values: readonly string[],
  value: string,
  policy: Pick<ComboboxPolicy, "multiple" | "maxSelected">,
): boolean {
  return (
    policy.multiple &&
    policy.maxSelected !== undefined &&
    values.length >= policy.maxSelected &&
    !values.includes(value)
  );
}

function openReport(state: ComboboxSnapshot, policy: ComboboxPolicy, open: boolean, reason: string): ComboboxReport[] {
  if (policy.disabled || (policy.readOnly && open) || state.open === open) return [];
  return [{ kind: "open", open, reason }];
}

function queryReport(policy: ComboboxPolicy, query: string): ComboboxReport[] {
  return policy.disabled || policy.readOnly ? [] : [{ kind: "query", query }];
}

function toggle(state: ComboboxSnapshot, policy: ComboboxPolicy, value: string): ComboboxReport[] {
  if (policy.disabled || policy.readOnly) return [];
  if (!policy.multiple) {
    return [
      { kind: "value", values: [value], reason: "item-press" },
      ...queryReport(policy, policy.labelFor(value)),
      ...openReport(state, policy, false, "item-press"),
    ];
  }
  if (state.values.includes(value)) {
    return [{ kind: "value", values: state.values.filter((entry) => entry !== value), reason: "item-press" }];
  }
  if (comboboxLimitReached(state.values, value, policy)) return [];
  return [{ kind: "value", values: [...state.values, value], reason: "item-press" }];
}

function highlight(state: ComboboxSnapshot, value: string | undefined, index: number): ComboboxReport[] {
  return state.active === value ? [] : [{ kind: "highlight", value, index }];
}

function arrow(
  state: ComboboxSnapshot,
  policy: ComboboxPolicy,
  visible: readonly string[],
  forward: boolean,
): ComboboxStep {
  const count = visible.length;
  // Rows inside a closed panel are not mounted, so they have not registered:
  // ArrowDown opens it, and the next press finds them.
  if (count === 0) {
    const opening = forward ? openReport(state, policy, true, "keyboard") : [];
    return { reports: opening, handled: opening.length > 0 };
  }
  const from = state.active === undefined ? -1 : visible.indexOf(state.active);
  let to: number;
  if (from === -1) to = forward ? 0 : count - 1;
  else if (policy.loop) to = (from + (forward ? 1 : count - 1)) % count;
  else to = forward ? Math.min(from + 1, count - 1) : Math.max(from - 1, 0);
  return {
    reports: [...(forward ? openReport(state, policy, true, "keyboard") : []), ...highlight(state, visible[to], to)],
    handled: true,
  };
}

function key(state: ComboboxSnapshot, policy: ComboboxPolicy, name: string, visible: readonly string[]): ComboboxStep {
  if (policy.disabled) return IDLE;
  switch (name) {
    case "Escape":
      return state.open ? { reports: openReport(state, policy, false, "escape"), handled: true } : IDLE;
    case "ArrowDown":
      return arrow(state, policy, visible, true);
    case "ArrowUp":
      return arrow(state, policy, visible, false);
    case "Enter": {
      if (state.active !== undefined && visible.includes(state.active)) {
        return { reports: toggle(state, policy, state.active), handled: true };
      }
      const typed = state.query.trim();
      if (policy.allowCustomValue && typed !== "") return { reports: toggle(state, policy, typed), handled: true };
      return IDLE;
    }
    default:
      return IDLE;
  }
}

/** What a gesture or call on a composed combobox reports, in the order to apply it. */
export function comboboxStep(state: ComboboxSnapshot, command: ComboboxCommand, policy: ComboboxPolicy): ComboboxStep {
  const done = (reports: readonly ComboboxReport[]): ComboboxStep => ({ reports, handled: false });
  const locked = policy.disabled || policy.readOnly;
  switch (command.type) {
    case "toggle":
      return done(toggle(state, policy, command.value));
    case "remove":
      return done(
        locked
          ? []
          : [{ kind: "value", values: state.values.filter((entry) => entry !== command.value), reason: "chip-remove" }],
      );
    case "selectAll": {
      if (locked || !policy.multiple) return IDLE;
      const all = command.enabled.length > 0 && command.enabled.every((value) => state.values.includes(value));
      return done([{ kind: "value", values: all ? [] : [...command.enabled], reason: "select-all" }]);
    }
    case "clear":
      return done(locked ? [] : [{ kind: "value", values: [], reason: "clear" }, { kind: "query", query: "" }]);
    case "set": {
      const values = comboboxValueList(command.value);
      const text = typeof command.value === "string" && !policy.multiple ? policy.labelFor(command.value) : undefined;
      return done([
        { kind: "value", values: [...values], reason: "imperative" },
        ...(text === undefined ? [] : queryReport(policy, text)),
      ]);
    }
    case "type":
      return done([...queryReport(policy, command.text), ...openReport(state, policy, true, "input-change")]);
    case "query":
      return done(queryReport(policy, command.text));
    case "open":
      return done(openReport(state, policy, command.open, command.reason));
    case "highlight":
      return done(highlight(state, command.value, command.index));
    case "key":
      return key(state, policy, command.key, command.visible);
  }
}
