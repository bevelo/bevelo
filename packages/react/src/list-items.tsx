/**
 * Renders list data with a component's own parts.
 *
 * The data select, combobox, autocomplete, command, listbox, menu and trigger
 * menu pass here are the same shape: a plain option, a `{ type: "separator" }`,
 * or a `{ type: "group", label, items }`. The parts come from each component,
 * so the rows it draws carry that component's roles, ids and listeners.
 */
import { createElement, Fragment, type ElementType, type ReactNode } from "react";
import type { ListDataItem } from "./compound-helpers";

type ListPart = ElementType;

/** The parts a collection renders its data with. */
export interface ListParts {
  readonly Item: ListPart;
  readonly Group?: ListPart | undefined;
  readonly GroupLabel?: ListPart | undefined;
  readonly Separator?: ListPart | undefined;
}

interface ListItemsProps {
  readonly items: readonly ListDataItem[];
  readonly parts: ListParts;
  /** The key of an option's value, for a collection whose values aren't strings. */
  readonly keyOf?: ((value: unknown) => string) | undefined;
}

type ListOptionEntry = Extract<ListDataItem, { value: string }>;
type ListGroupEntry = Extract<ListDataItem, { type: "group" }>;
type ListSeparatorEntry = Extract<ListDataItem, { type: "separator" }>;

function isOptionEntry(entry: ListDataItem): entry is ListOptionEntry {
  return typeof entry === "object" && "value" in entry;
}

function isGroupEntry(entry: ListDataItem): entry is ListGroupEntry {
  return typeof entry === "object" && "type" in entry && entry.type === "group" &&
    "items" in entry;
}

function isSeparatorEntry(entry: ListDataItem): entry is ListSeparatorEntry {
  return typeof entry === "object" && "type" in entry && entry.type === "separator";
}

export function ListItems({ items, parts, keyOf }: ListItemsProps): ReactNode {
  const keyFor = keyOf ?? ((value: unknown): string => String(value));
  const nodes = items.map((entry, index) => {
    if (typeof entry === "string") {
      return createElement(parts.Item, { key: entry, value: entry, children: entry });
    }
    if (isSeparatorEntry(entry)) {
      return parts.Separator === undefined
        ? null
        : createElement(parts.Separator, { key: "separator-" + index });
    }
    if (isGroupEntry(entry)) {
      const children = [
        entry.label === undefined || parts.GroupLabel === undefined
          ? null
          : createElement(parts.GroupLabel, { key: "label" }, entry.label),
        createElement(
          Fragment,
          { key: "items" },
          ListItems({ items: entry.items, parts, keyOf }),
        ),
      ];
      return parts.Group === undefined
        ? children
        : createElement(parts.Group, {
            key: "group-" + (entry.label ?? index),
            label: entry.label,
            children,
          });
    }
    if (isOptionEntry(entry)) {
      return createElement(parts.Item, {
        key: keyFor(entry.value),
        value: entry.value,
        ...(entry.label === undefined ? {} : { label: entry.label }),
        ...(entry.disabled === true ? { disabled: true } : {}),
        children: entry.label ?? entry.value,
      });
    }
    return null;
  });
  return createElement(Fragment, null, nodes);
}
