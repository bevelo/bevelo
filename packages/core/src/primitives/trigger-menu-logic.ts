// The editor half of a trigger menu: a text field where typing a trigger
// character ("/", "@", "#") opens a menu of items for the text after it.
//
// The adapter owns the field, its listener and any loading; these functions
// decide what a caret position means (is a trigger active, what is its query)
// and which items a query keeps, so every framework reads a field the same way.
//
// Internal module: not a public subpath.

import { matchesQuery } from "../foundation/lists/filter";
import { findTriggerMatch } from "../foundation/text-trigger";

/** Argument metadata a command item carries for a host that prompts for it. */
export interface TriggerMenuArgument {
  readonly name: string;
  readonly hint?: string | undefined;
  readonly required?: boolean | undefined;
  readonly items?:
    | readonly (string | { readonly value: string; readonly label?: string | undefined })[]
    | undefined;
  readonly allowCustomValue?: boolean | undefined;
}

/** One item a trigger offers. Extra fields travel through to the host's rendering. */
export interface TriggerMenuDataItem {
  readonly value: string;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly after?: "submit" | "space" | "none" | undefined;
  readonly arguments?: readonly TriggerMenuArgument[] | undefined;
  readonly [key: string]: unknown;
}

/** A trigger's items: a fixed list, or a loader called with the query. */
export type TriggerItemsSource =
  | readonly (string | TriggerMenuDataItem)[]
  | ((
      query: string,
      context: { readonly signal: AbortSignal },
    ) => Promise<readonly (string | TriggerMenuDataItem)[]>);

/** One trigger character and how it behaves in the field. */
export interface TriggerDefinition {
  readonly char: string;
  readonly type?: string | undefined;
  /**
   * Where the character may appear: `"word"` (the default) after whitespace or
   * at the start, `"start"` only at the start of the field, `"any"` anywhere.
   */
  readonly boundary?: "any" | "word" | "start" | undefined;
  /** How many spaces the query may contain before the trigger stops matching. */
  readonly spaces?: number | undefined;
  /** The longest query the trigger keeps matching. */
  readonly maxLength?: number | undefined;
  readonly pattern?: RegExp | undefined;
  /** How a fixed list filters; `false` keeps every item. Defaults to `"contains"`. */
  readonly filter?:
    | "fuzzy"
    | "contains"
    | "startsWith"
    | false
    | ((item: TriggerMenuDataItem, query: string) => boolean)
    | undefined;
  readonly items?: TriggerItemsSource | undefined;
  /** The text a chosen item writes in place of the trigger and query. */
  readonly insert?: ((item: { readonly value: string; readonly label: string }) => string) | undefined;
}

/** An active trigger: which one, where its character sits, and the text after it. */
export interface TriggerMatch {
  readonly trigger: TriggerDefinition;
  readonly start: number;
  readonly query: string;
}

/**
 * The trigger whose query reaches the caret, if any. The scan runs backward
 * from the caret, so the nearest trigger whose boundary, space and length
 * rules hold wins.
 */
export function matchTrigger(
  text: string,
  caret: number,
  triggers: readonly TriggerDefinition[],
): TriggerMatch | undefined {
  const found = findTriggerMatch(text.slice(0, caret), 0, triggers);
  return found === undefined ? undefined : { trigger: found.trigger, start: found.start, query: found.query };
}

/** Strings become `{ value, label }` items; objects pass through. */
export function normalizeTriggerItems(
  raw: readonly (string | TriggerMenuDataItem)[] | undefined,
): readonly TriggerMenuDataItem[] {
  if (raw === undefined) return [];
  return raw.map((entry) => (typeof entry === "string" ? { value: entry, label: entry } : entry));
}

/** The items of a fixed list that survive a query under the trigger's filter. */
export function filterTriggerItems(
  items: readonly TriggerMenuDataItem[],
  query: string,
  filter: TriggerDefinition["filter"] = "contains",
): readonly TriggerMenuDataItem[] {
  if (filter === false) return items;
  if (typeof filter === "function") return items.filter((item) => filter(item, query));
  if (query === "") return items;
  const pieces = (item: TriggerMenuDataItem): readonly string[] => [item.label ?? item.value, ...(item.keywords ?? [])];
  if (filter === "startsWith") {
    const needle = query.toLowerCase();
    return items.filter((item) => pieces(item).some((piece) => piece.toLowerCase().startsWith(needle)));
  }
  return items.filter((item) => pieces(item).some((piece) => matchesQuery(piece, query)));
}

/** The text a chosen item writes over the trigger and its query: the trigger's `insert`, else the label and a space. */
export function triggerInsertText(
  trigger: TriggerDefinition | undefined,
  item: { readonly value: string; readonly label?: string | undefined },
): string {
  const label = item.label ?? item.value;
  return trigger?.insert === undefined ? label + " " : trigger.insert({ value: item.value, label });
}

/** A field's value with `[from, to)` replaced by `text`, and where the caret lands after it. */
export function spliceFieldText(
  value: string,
  from: number,
  to: number,
  text: string,
): { readonly value: string; readonly caret: number } {
  return { value: value.slice(0, from) + text + value.slice(to), caret: from + text.length };
}
