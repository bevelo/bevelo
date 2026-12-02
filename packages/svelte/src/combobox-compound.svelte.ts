// The composed Combobox on Svelte: the shared object the root creates and the
// parts read through context. `createComboboxCompound` from core owns the
// selection, the query, the highlight and the registered rows; the part
// components render them and route their gestures into it.
//
// Every read goes through `track`, which touches one `$state` counter the
// shared object bumps on each change, so a part's `$derived` re-runs then.
//
// @stable — follows semver.

import { getContext, setContext, untrack } from "svelte";
import type { ComboboxCompound } from "@bevelo/core";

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

const SCOPE = Symbol("bevelo.combobox");
const ITEM = Symbol("bevelo.combobox.item");
const CHIP = Symbol("bevelo.combobox.chip");
const GROUP = Symbol("bevelo.combobox.group");

/** A counter the shared object bumps, read by `track`. */
export function createTracker(): { track(): void; bump(): void } {
  let version = $state(0);
  return {
    track: () => void version,
    bump: () => {
      version = untrack(() => version) + 1;
    },
  };
}

export function setComboboxScope(scope: ComboboxScope): void {
  setContext(SCOPE, scope);
}

export function getComboboxScope(): ComboboxScope | undefined {
  return getContext<ComboboxScope | undefined>(SCOPE);
}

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

export function setItemScope(scope: ComboboxItemScope): void {
  setContext(ITEM, scope);
}

export function getItemScope(): ComboboxItemScope | undefined {
  return getContext<ComboboxItemScope | undefined>(ITEM);
}

export function setChipValue(value: () => string | undefined): void {
  setContext(CHIP, value);
}

export function getChipValue(): (() => string | undefined) | undefined {
  return getContext<(() => string | undefined) | undefined>(CHIP);
}

export function setGroupLabelId(id: string): void {
  setContext(GROUP, id);
}

export function getGroupLabelId(): string | undefined {
  return getContext<string | undefined>(GROUP);
}

/** Calls a host handler a part chains after its own. */
export function chain(handler: unknown, event: Event): void {
  if (typeof handler === "function") (handler as (event: Event) => void)(event);
}
