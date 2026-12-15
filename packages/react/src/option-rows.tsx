// Shared option and section row components for Select and Combobox.
//
// Internal: not exported from any public subpath.

import { createElement, Fragment } from "react";
import type { ReactNode } from "react";
import { createDetails } from "@bevelo/core";
import type { ChangeDetails, IndexedOption, ListboxOption, OptionSection } from "@bevelo/core";
import { descriptionNodes } from "./describe";
import { usePart } from "./headless";
import type { PartHandle } from "./headless";
import type { ListDataItem } from "./compound-helpers";

// Compatibility helpers for hosts that pass non-string option values. The
// sibling kit identifies an item through `itemToValue`, falling back to the
// item's own `id`/`value`; the primitives here speak strings. These helpers are
// the adapter-side conversion: data is normalized on the way in and reported
// changes are mapped back to the host's original values.

/** An option value's string key: `itemToValue`, a string, or an object's `id`/`value`. */
export function optionKey(
  value: unknown,
  itemToValue?: ((value: unknown) => string) | undefined,
): string {
  if (itemToValue !== undefined) return itemToValue(value);
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (value !== null && typeof value === "object") {
    const own =
      (value as { value?: unknown }).value ?? (value as { id?: unknown }).id;
    if (own !== undefined && own !== null && typeof own !== "object") {
      return String(own);
    }
  }
  return String(value);
}

/** An option's visible label: `itemToLabel`, the declared label, or the key. */
export function optionLabel(
  value: unknown,
  label: unknown,
  fallback: string,
  itemToLabel?: ((value: unknown) => string) | undefined,
): string {
  if (itemToLabel !== undefined) return itemToLabel(value);
  if (typeof label === "string") return label;
  return fallback;
}

/** Maps a primitive's reported key back to the host's original value. */
export function originalValue(
  value: string,
  originals: ReadonlyMap<string, unknown>,
): unknown {
  return originals.has(value) ? originals.get(value) : value;
}

/** Maps every reported key back to the host's original value. */
export function originalValues(
  values: readonly string[],
  originals: ReadonlyMap<string, unknown>,
): unknown[] {
  return values.map((value) => originalValue(value, originals));
}

/** A normalized list and the map from its keys back to the host's values. */
export interface NormalizedListData {
  readonly items: readonly ListDataItem[];
  readonly originals: ReadonlyMap<string, unknown>;
}

function normalizeEntries(
  entries: readonly unknown[],
  itemToValue: ((value: unknown) => string) | undefined,
  itemToLabel: ((value: unknown) => string) | undefined,
  originals: Map<string, unknown>,
): ListDataItem[] {
  const normalized: ListDataItem[] = [];
  for (const entry of entries) {
    if (typeof entry === "string") {
      if (!originals.has(entry)) originals.set(entry, entry);
      normalized.push(entry);
      continue;
    }
    if (entry === null || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (record["type"] === "separator") {
      normalized.push({ type: "separator" });
      continue;
    }
    if (record["type"] === "group" && Array.isArray(record["items"])) {
      normalized.push({
        ...(record as unknown as { readonly type: "group"; readonly label?: string }),
        items: normalizeEntries(
          record["items"] as readonly unknown[],
          itemToValue,
          itemToLabel,
          originals,
        ),
      } as ListDataItem);
      continue;
    }
    if ("value" in record) {
      const raw = record["value"];
      const key = optionKey(raw, itemToValue);
      const label = optionLabel(raw, record["label"], key, itemToLabel);
      if (!originals.has(key)) originals.set(key, raw);
      normalized.push({
        ...record,
        value: key,
        label,
      } as ListDataItem);
    }
  }
  return normalized;
}

/**
 * Reads list data with values named by `itemToValue` and labels by
 * `itemToLabel`, keeping the host's original values for the change report.
 */
export function normalizeListData(
  items: readonly unknown[] | undefined,
  itemToValue?: ((value: unknown) => string) | undefined,
  itemToLabel?: ((value: unknown) => string) | undefined,
): NormalizedListData {
  const originals = new Map<string, unknown>();
  return {
    items: normalizeEntries(items ?? [], itemToValue, itemToLabel, originals),
    originals,
  };
}

/** The string shape a primitive's `value`/`defaultValue` takes. */
export function normalizeValueProp(
  value: unknown,
  itemToValue?: ((value: unknown) => string) | undefined,
): string | string[] | null | undefined {
  if (value === null || value === undefined) return value as null | undefined;
  if (Array.isArray(value)) return value.map((item) => optionKey(item, itemToValue));
  return optionKey(value, itemToValue);
}

/** Normalized list data as the primitives' flat option model, grouped by run. */
export function listOptionsOf(items: readonly ListDataItem[]): ListboxOption[] {
  const options: ListboxOption[] = [];
  const add = (entry: ListDataItem, group: string | undefined): void => {
    if (typeof entry === "string") {
      options.push({ value: entry, label: entry, ...(group ? { group } : {}) });
      return;
    }
    const record = entry as Record<string, unknown>;
    if ("value" in record) {
      const { type: _type, ...option } = record;
      const inGroup = group ?? record["group"];
      options.push({
        ...(option as unknown as ListboxOption),
        value: record["value"] as string,
        label: (record["label"] as string | undefined) ?? (record["value"] as string),
        ...(typeof inGroup === "string" ? { group: inGroup } : {}),
      });
      return;
    }
    if (record["type"] === "group" && Array.isArray(record["items"])) {
      const label = typeof record["label"] === "string" ? record["label"] : undefined;
      for (const child of record["items"] as readonly ListDataItem[]) add(child, label);
    }
  };
  for (const entry of items) add(entry, undefined);
  return options;
}

/** Normalizes list data to flat `ListboxOption[]` and keeps a map from keys back to host values. */
export function listDataOptions(
  items: readonly unknown[] | undefined,
  itemToValue?: ((value: unknown) => string) | undefined,
  itemToLabel?: ((value: unknown) => string) | undefined,
): { readonly options: ListboxOption[]; readonly originals: Map<string, unknown> } {
  const originals = new Map<string, unknown>();
  return {
    options: listOptionsOf(normalizeEntries(items ?? [], itemToValue, itemToLabel, originals)),
    originals,
  };
}

/** Maps a primitive's normalized key(s) back to the host's original value(s), preserving null/undefined. */
export function mapChangeValue(
  next: string | readonly string[] | null | undefined,
  originals: ReadonlyMap<string, unknown>,
): unknown {
  if (next === null || next === undefined) return next;
  return Array.isArray(next) ? originalValues(next, originals) : originalValue(next as string, originals);
}

/** Indexes each option value's flat position in `sections`. */
export function buildIndexByValue(sections: readonly OptionSection[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const section of sections) {
    for (const entry of section.options) map.set(entry.option.value, entry.index);
  }
  return map;
}

/** Adapts an `onOpenChange` callback so two-parameter hosts receive imperative `ChangeDetails`. */
export function wrapOpenChange<Reason extends string = "imperative">(
  onOpenChange: ((open: boolean, details?: ChangeDetails<Reason>) => void) | undefined,
): ((open: boolean) => void) | undefined {
  if (onOpenChange === undefined) return undefined;
  return (next) => {
    if (onOpenChange.length >= 2) {
      onOpenChange(next, createDetails({ reason: "imperative" as Reason }));
    } else {
      onOpenChange(next);
    }
  };
}

export function OptionRow(props: {
  readonly handle: PartHandle;
  readonly entry: IndexedOption;
}): ReactNode {
  const { handle, entry } = props;
  const option = entry.option;
  const icon = usePart(
    handle,
    "icon",
    option.icon === undefined ? {} : { children: descriptionNodes([option.icon]) },
    undefined,
    { index: entry.index, scope: "item" },
  );
  const label = usePart(
    handle,
    "label",
    { children: option.label },
    undefined,
    { index: entry.index, scope: "item" },
  );
  const indicator = usePart(
    handle,
    "indicator",
    { children: "\u2713" },
    undefined,
    { index: entry.index, scope: "item" },
  );
  return usePart(
    handle,
    "option",
    { children: createElement(Fragment, null, icon, label, indicator) },
    undefined,
    { index: entry.index },
  );
}

export function OptionSectionRow(props: {
  readonly handle: PartHandle;
  readonly section: OptionSection;
  readonly index: number;
}): ReactNode {
  const { handle, section, index } = props;
  const label = usePart(
    handle,
    "label",
    { children: section.group },
    undefined,
    { index, scope: "group" },
  );
  return usePart(
    handle,
    "group",
    {
      children: createElement(
        Fragment,
        null,
        label,
        section.options.map((entry) =>
          createElement(OptionRow, { key: entry.option.value, handle, entry }),
        ),
      ),
    },
    undefined,
    { index },
  );
}

export function renderOptionSections(
  handle: PartHandle,
  sections: readonly OptionSection[],
): ReactNode {
  return sections.map((section, index) =>
    section.group === undefined
      ? section.options.map((entry) =>
          createElement(OptionRow, { key: entry.option.value, handle, entry }),
        )
      : createElement(OptionSectionRow, { key: `section:${index}`, handle, section, index }),
  );
}
