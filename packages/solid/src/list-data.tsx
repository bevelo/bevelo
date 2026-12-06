// Shared list-data types, O(1) option lookup cache, and default row rendering
// shared across `Combobox`, `Select`, `Autocomplete`, and `combobox-compound`.
//
// Internal: not exported from any public subpath.
import type { JSX } from "solid-js";
import type { IndexedOption, ListboxOption, PrimitiveOptions } from "@bevelo/core";
import { usePart } from "./headless";
import type { HeadlessHandle } from "./headless";
import { descriptionNodes } from "./headless-props";

/** One entry of `items`: a value, an option, a separator or a labelled group. */
export type ComboboxListItem =
  | string
  | {
      readonly value: string;
      readonly label?: string | undefined;
      readonly disabled?: boolean | undefined;
      readonly group?: string | undefined;
      readonly [key: string]: unknown;
    }
  | { readonly type: "separator" }
  | { readonly type: "group"; readonly label?: string | undefined; readonly items: readonly ComboboxListItem[] };

/** The data `items` and `emptyItems` carry. */
export type ComboboxListData = readonly ComboboxListItem[];

/** Shared empty list constants so omitted props keep referential identity. */
export const EMPTY_LISTBOX_OPTIONS: readonly ListboxOption[] = [];
export const EMPTY_LIST_ITEMS: ComboboxListData = [];

/** Where a portalled list panel sits before the positioner writes a transform. */
export const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;

const optionMapCache = new WeakMap<readonly ListboxOption[], Map<string, ListboxOption>>();

/** Returns a cached value -> option map for O(1) lookups on adapter hot paths. */
export function optionMapOf(options: readonly ListboxOption[]): Map<string, ListboxOption> {
  let map = optionMapCache.get(options);
  if (map === undefined) {
    map = new Map<string, ListboxOption>();
    for (const option of options) {
      map.set(option.value, option);
    }
    optionMapCache.set(options, map);
  }
  return map;
}

/** Default option row rendering icon, label and check indicator parts. */
export function DefaultOptionRow(props: {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly entry: IndexedOption;
}): JSX.Element {
  const option = (): ListboxOption => props.entry.option;
  const address = { index: props.entry.index, scope: "item" } as const;
  const icon = usePart(
    props.handle,
    "icon",
    () => (option().icon === undefined ? {} : { children: descriptionNodes([option().icon]) }),
    undefined,
    address,
  );
  const label = usePart(
    props.handle,
    "label",
    () => ({ children: option().label }),
    undefined,
    address,
  );
  const indicator = usePart(
    props.handle,
    "indicator",
    () => ({ children: "\u2713" }),
    undefined,
    address,
  );
  return usePart(
    props.handle,
    "option",
    () => ({ children: <>{icon}{label}{indicator}</> }),
    undefined,
    { index: props.entry.index },
  );
}
