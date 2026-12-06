// The composed Combobox on Svelte: the shared object the root creates and the
// parts read through context. `createComboboxCompound` from core owns the
// selection, the query, the highlight and the registered rows; the part
// components render them and route their gestures into it.
//
// Every read goes through `track`, which touches one `$state` counter the
// shared object bumps on each change, so a part's `$derived` re-runs then.
//
// @stable — follows semver.

import type { ComboboxCompound } from "@bevelo/core";
import { chain, createContextScope, createTracker } from "./headless.svelte.js";

export { chain, createTracker };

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

/** What the composed root shares with its parts. */
export interface ComboboxScope {
  readonly compound: ComboboxCompound;
  /** Reads the change counter so the caller re-runs on every change. */
  track(): void;
  status(): string;
  items(): ComboboxListData;
}

/** What the status and empty parts' snippets receive. */
export interface ComboboxStatusState {
  readonly status: string;
  readonly loading: boolean;
  readonly count: number;
  readonly query: string;
  readonly empty: boolean;
}

/** What the value part's snippet receives. */
export interface ComboboxValueState {
  readonly value: string | readonly string[] | undefined;
  readonly values: readonly string[];
  readonly label: string;
  readonly labels: readonly string[];
  readonly placeholder: boolean;
}

/** What the create row's snippet receives. */
export interface ComboboxCreateState {
  readonly query: string;
  readonly pending: boolean;
  readonly error: unknown;
}

export const [setComboboxScope, getComboboxScope] =
  createContextScope<ComboboxScope>("bevelo.combobox");

export function statusState(scope: ComboboxScope | undefined): ComboboxStatusState {
  scope?.track();
  const count = scope?.compound.matchingCount() ?? 0;
  const status = scope?.status() ?? "idle";
  return { status, loading: status === "loading", count, query: scope?.compound.query() ?? "", empty: count === 0 };
}

/** The row a label, text or indicator part sits in. */
export interface ComboboxItemScope {
  label(): string;
  selected(): boolean;
}

export const [setItemScope, getItemScope] =
  createContextScope<ComboboxItemScope>("bevelo.combobox.item");

export const [setChipValue, getChipValue] =
  createContextScope<() => string | undefined>("bevelo.combobox.chip");

export const [setGroupLabelId, getGroupLabelId] =
  createContextScope<string>("bevelo.combobox.group");
