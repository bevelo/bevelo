/**
 * Shared DOM bindings for collection and grid primitives (`table`, `tree-grid`,
 * `tree`, and `calendar`).
 *
 * Keeps DOM focus queries, row-press ancestry checks, and focus-follow
 * subscriptions out of the headless primitives, so the React, Solid, Vue,
 * Svelte and Web adapters share one copy and server rendering stays DOM-free.
 *
 * Internal module: not a public subpath.
 */

import { formatISODate } from "@bevelo/date";
import type { CivilDate } from "@bevelo/date";
import { tablePressBelongsToRow, treeGridPressBelongsToRow } from "@bevelo/dom";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";

const roots = /* @__PURE__ */ new WeakMap<object, HTMLElement>();

function bindRootNode<Options extends PrimitiveOptions, State extends Record<string, unknown>, Api extends object>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  if (typeof HTMLElement === "function" && el instanceof HTMLElement) {
    roots.set(ctx.api, el);
  }
  return () => {
    if (roots.get(ctx.api) === el) {
      roots.delete(ctx.api);
    }
  };
}

function focusMatching(api: object, selector: string, attribute: string, value: string): void {
  const root = roots.get(api);
  if (root === undefined) return;
  for (const candidate of root.querySelectorAll<HTMLElement>(selector)) {
    if (candidate.getAttribute(attribute) === value) {
      candidate.focus();
      return;
    }
  }
}

/** Evaluates whether a press input belongs to the table row itself rather than an embedded control. */
export function tablePressProbe(
  options: { readonly pressBelongsToRow?: ((input: unknown) => boolean) | undefined },
  input: unknown,
): boolean {
  return (options.pressBelongsToRow ?? tablePressBelongsToRow)(input);
}

/** Evaluates whether a press input belongs to the tree-grid row itself rather than an embedded control. */
export function treeGridPressProbe(
  options: { readonly pressBelongsToRow?: ((input: unknown) => boolean) | undefined },
  input: unknown,
): boolean {
  return (options.pressBelongsToRow ?? treeGridPressBelongsToRow)(input);
}

/** Registers the mounted `<table>` root so cursor moves can focus `[data-row]` rows synchronously. */
export function bindTableRoot<Options extends PrimitiveOptions, State extends Record<string, unknown>, Api extends object>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  return bindRootNode(el, ctx);
}

/** Moves DOM focus to the table row matching `id`, if a DOM root is mounted. */
export function focusTableRow(api: object, id: string): void {
  focusMatching(api, "[data-row]", "data-row", id);
}

/** Registers the mounted tree-grid root so cursor moves can focus `[data-id]` rows synchronously. */
export function bindTreeGridRoot<Options extends PrimitiveOptions, State extends Record<string, unknown>, Api extends object>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  return bindRootNode(el, ctx);
}

/** Moves DOM focus to the tree-grid row matching `id`, if a DOM root is mounted. */
export function focusTreeGridRow(api: object, id: string): void {
  focusMatching(api, "[data-id]", "data-id", id);
}

/** Registers the mounted tree root so cursor moves can focus `[data-id]` items synchronously. */
export function bindTreeRoot<Options extends PrimitiveOptions, State extends Record<string, unknown>, Api extends object>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  return bindRootNode(el, ctx);
}

/** Moves DOM focus to the tree row matching `id`, if a DOM root is mounted. */
export function focusTreeRow(api: object, id: string): void {
  focusMatching(api, "[data-id]", "data-id", id);
}

/**
 * Registers the mounted calendar grid root and moves DOM focus to `[data-date]`
 * whenever a gesture updates `state.focusDay`.
 */
export function bindCalendarRoot<
  Options extends PrimitiveOptions,
  State extends { focusDay?: CivilDate | undefined },
  Api extends object,
>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const unbindRoot = bindRootNode(el, ctx);
  let lastFocusDay = ctx.get().focusDay;
  let disposed = false;

  const focusDate = (date: CivilDate): boolean => {
    const iso = formatISODate(date);
    const grid = roots.get(ctx.api);
    if (grid === undefined) return false;
    // Months shown side by side are separate grids in one calendar.
    const root = grid.closest<HTMLElement>('[data-slot="calendar"]') ?? grid;
    for (const candidate of root.querySelectorAll<HTMLElement>("[data-date]:not([data-outside])")) {
      if (candidate.getAttribute("data-date") === iso) {
        candidate.focus();
        return true;
      }
    }
    return false;
  };

  const unsubscribe = ctx.subscribe(() => {
    if (disposed) return;
    const next = ctx.get().focusDay;
    if (next === undefined || next === lastFocusDay) return;
    lastFocusDay = next;
    if (!focusDate(next)) {
      // A key that flips the displayed month updates state before framework DOM reconciliation.
      queueMicrotask(() => {
        if (!disposed && ctx.get().focusDay === next) {
          focusDate(next);
        }
      });
    }
  });

  return () => {
    disposed = true;
    unsubscribe();
    unbindRoot();
  };
}

interface DatePickerNodes {
  field?: HTMLElement;
  trigger?: HTMLElement;
}

const datePickerRegistry = /* @__PURE__ */ new WeakMap<object, DatePickerNodes>();

function datePickerNodesFor(api: object): DatePickerNodes {
  let entry = datePickerRegistry.get(api);
  if (entry === undefined) {
    entry = {};
    datePickerRegistry.set(api, entry);
  }
  return entry;
}

/** Registers the mounted date-picker text input so primitive gestures can restore focus to it. */
export function bindDatePickerInput<
  Options extends PrimitiveOptions,
  State,
  Api extends object,
>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const entry = datePickerNodesFor(ctx.api);
  if (typeof HTMLElement === "function" && el instanceof HTMLElement) {
    entry.field = el;
  }
  return () => {
    if (entry.field === el) {
      delete entry.field;
    }
  };
}

/** Registers the mounted date-picker disclosure trigger so Escape/toggle close restores focus to it. */
export function bindDatePickerTrigger<
  Options extends PrimitiveOptions,
  State,
  Api extends object,
>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const entry = datePickerNodesFor(ctx.api);
  if (typeof HTMLElement === "function" && el instanceof HTMLElement) {
    entry.trigger = el;
  }
  return () => {
    if (entry.trigger === el) {
      delete entry.trigger;
    }
  };
}

/** Focuses the date-picker's text field if mounted. */
export function focusDatePickerField(api: object): void {
  datePickerRegistry.get(api)?.field?.focus();
}

/** Focuses whichever date-picker control opened the panel. */
export function focusDatePickerOpener(api: object, openedFrom: "field" | "button"): void {
  const entry = datePickerRegistry.get(api);
  if (entry === undefined) return;
  if (openedFrom === "button") {
    entry.trigger?.focus();
  } else {
    entry.field?.focus();
  }
}
