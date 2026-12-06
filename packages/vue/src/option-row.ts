// Shared list-data types, option lookup cache, and section/row rendering helpers
// shared across `Combobox`, `Select`, `Autocomplete`, `Listbox`, and `combobox-compound`.
//
// Internal: not exported from any public subpath.

import { Fragment, h } from "vue";
import type { VNodeChild } from "vue";
import type { IndexedOption, ListboxOption, OptionSection, PrimitiveOptions } from "@bevelo/core";
import { descriptionNodes } from "./describe";
import { renderPart } from "./headless";
import type { HeadlessHandle } from "./headless";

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

export const EMPTY_LISTBOX_OPTIONS: readonly ListboxOption[] = [];
export const EMPTY_LIST_ITEMS: ComboboxListData = [];
export const PANEL_STYLE = { position: "fixed", left: "0", top: "0" } as const;
export const noop = (): void => {};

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

/** The `option` slot's props. */
export interface OptionSlotProps {
  readonly option: ListboxOption;
  /** Position among the rendered rows. */
  readonly index: number;
  readonly selected: boolean;
  /** The keyboard's current row. */
  readonly active: boolean;
  readonly disabled: boolean;
}

interface OptionPartState {
  readonly selected?: boolean;
  readonly active?: boolean;
}

/** Slot props for one row, from its option part's state. */
export function optionSlotProps(
  option: ListboxOption,
  index: number,
  state: OptionPartState | undefined,
): OptionSlotProps {
  return {
    option,
    index,
    selected: state?.selected === true,
    active: state?.active === true,
    disabled: option.disabled === true,
  };
}

/** Renders grouped and ungrouped option rows for list-backed overlay primitives (`Select`, `Combobox`). */
export function renderOptionSections<Options extends PrimitiveOptions, State, Api>(
  handle: HeadlessHandle<Options, State, Api>,
  sections: readonly OptionSection[],
  slots: {
    readonly option?: ((props: OptionSlotProps) => VNodeChild) | undefined;
    readonly checkIcon?: ((props: OptionSlotProps) => VNodeChild) | undefined;
  },
): VNodeChild[] {
  const optionRow = (entry: IndexedOption): VNodeChild => {
    const option = entry.option;
    const address = { index: entry.index, scope: "item" };
    const scope = optionSlotProps(
      option,
      entry.index,
      handle.part("option", { index: entry.index })?.state as OptionPartState | undefined,
    );
    const content =
      slots.option !== undefined
        ? [slots.option(scope)]
        : [
            renderPart(
              handle,
              "icon",
              { key: `${option.value}-icon` },
              option.icon === undefined ? undefined : descriptionNodes([option.icon]),
              address,
            ),
            renderPart(handle, "label", { key: `${option.value}-label` }, option.label, address),
            renderPart(
              handle,
              "indicator",
              { key: `${option.value}-ind` },
              slots.checkIcon?.(scope) ?? "✓",
              address,
            ),
          ];
    return renderPart(handle, "option", { key: option.value }, [h(Fragment, null, content)], {
      index: entry.index,
    });
  };

  const rows: VNodeChild[] = [];
  sections.forEach((section, index) => {
    if (section.group === undefined) {
      for (const entry of section.options) {
        rows.push(optionRow(entry));
      }
      return;
    }
    const groupLabel = renderPart(handle, "label", { key: `gl${index}` }, section.group, {
      index,
      scope: "group",
    });
    rows.push(
      renderPart(
        handle,
        "group",
        { key: `section:${index}` },
        [h(Fragment, null, [groupLabel, ...section.options.map(optionRow)])],
        { index },
      ),
    );
  });
  return rows;
}
