// The editor half of a trigger menu: a text field where typing a trigger
// character ("/", "@", "#") opens a menu of items for the text after it.
//
// The adapter owns the field, its listener and any loading; these functions
// decide what a caret position means (is a trigger active, what is its query)
// and which items a query keeps, so every framework reads a field the same way.
//
// Internal module: not a public subpath.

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

const WHITESPACE = /\s/u;

/**
 * The trigger the caret is inside, if any. The text before the caret is read
 * back to the trigger's last occurrence; the first trigger, in the host's
 * order, whose boundary, space and length rules hold wins.
 */
export function matchTrigger(
  text: string,
  caret: number,
  triggers: readonly TriggerDefinition[],
): TriggerMatch | undefined {
  const before = text.slice(0, caret);
  for (const trigger of triggers) {
    if (trigger.char === "") continue;
    const start = before.lastIndexOf(trigger.char);
    if (start === -1) continue;
    const boundary = trigger.boundary ?? "word";
    const atBoundary =
      boundary === "any" ||
      start === 0 ||
      (boundary === "word" && WHITESPACE.test(before[start - 1] ?? ""));
    if (!atBoundary) continue;
    const query = before.slice(start + trigger.char.length);
    const spaces = query.match(/\s/gu)?.length ?? 0;
    if (spaces > (trigger.spaces ?? 0)) continue;
    if (trigger.maxLength !== undefined && query.length > trigger.maxLength) continue;
    if (trigger.pattern !== undefined && query !== "" && !trigger.pattern.test(query)) continue;
    return { trigger, start, query };
  }
  return undefined;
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
  const needle = query.toLowerCase();
  const pieces = (item: TriggerMenuDataItem): readonly string[] => [
    (item.label ?? item.value).toLowerCase(),
    ...(item.keywords ?? []).map((keyword) => keyword.toLowerCase()),
  ];
  return items.filter((item) =>
    pieces(item).some((piece) => (filter === "startsWith" ? piece.startsWith(needle) : piece.includes(needle))),
  );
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
