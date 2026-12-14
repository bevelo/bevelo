// The DOM half of the strict single-list sortable, written once for every adapter: the
// root is the one drop zone of a `createDnd` coordinator, its `[data-id]` rows are the
// items, and the engine's state is mirrored into the primitive. An adapter renders the
// parts and the kernel calls `bindSortableList` on the root element.
//
// @stable

import { animateSettle } from "@bevelo/dnd/animate-settle";
import { applyListDrop } from "@bevelo/dnd/apply";
import { inPlacePreview } from "@bevelo/dnd/dom";
import type { PreviewStrategy } from "@bevelo/dnd/dom";
import type { PrimitiveBoundContext } from "../primitive";
import type {
  PrimitiveSortableStrictApi,
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
} from "../primitives/sortable-strict";
import { createSortableEngine, isNavigationKey, ownedBy } from "./sortable-dnd";
import type { SortableEngineSettings } from "./sortable-dnd";

/** The bound context this binding reads every fact through. */
export type SortableListBindingContext = Pick<
  PrimitiveBoundContext<PrimitiveSortableStrictOptions, PrimitiveSortableStrictState, PrimitiveSortableStrictApi>,
  "api" | "get" | "options" | "subscribe" | "emit"
>;

const LIST = "[data-sortable-list]";

/**
 * Binds a rendered strict list to its primitive instance. Returns the cleanup; a cleanup
 * during a drag cancels it, and binding again afterwards is safe.
 */
export function bindSortableList(root: HTMLElement, ctx: SortableListBindingContext): () => void {
  const api = ctx.api;
  const rowsOf = (): HTMLElement[] =>
    [...root.querySelectorAll<HTMLElement>("[data-id]")].filter((row) => ownedBy(root, LIST, row));
  const rowOf = (target: EventTarget | null): HTMLElement | undefined => {
    if (!(target instanceof Element)) return undefined;
    const row = target.closest<HTMLElement>("[data-id]");
    return row !== null && ownedBy(root, LIST, row) ? row : undefined;
  };

  let settingsFor: PrimitiveSortableStrictOptions | undefined;
  let settings: SortableEngineSettings | undefined;
  const settingsOf = (): SortableEngineSettings => {
    const options = ctx.options();
    if (settings !== undefined && settingsFor === options) return settings;
    settingsFor = options;
    const duration = options.settleDurationMs ?? 0;
    const multi = options.multiSelect === true;
    settings = {
      disabled: options.disabled === true,
      handleOnly: options.handleOnly === true,
      activationDistance: options.activationDistance,
      activationDelayMs: options.activationDelayMs,
      activationDelayTolerance: options.activationDelayTolerance,
      autoScroll: options.autoScroll,
      itemLabel: options.itemLabel,
      itemDisabled: options.disabledIds === undefined ? undefined : (id) => options.disabledIds?.includes(id) === true,
      hysteresis: options.hysteresis,
      selected: multi ? () => ctx.options().selectedIds ?? [] : undefined,
      preview: (options.preview as PreviewStrategy | undefined) ?? inPlacePreview,
      settle: duration > 0 && options.reducedMotion !== true ? animateSettle({ duration, easing: "ease" }) : undefined,
      commitTimeoutMs: options.patienceMs ?? 500,
      messages: options.announcements,
      board: false,
    };
    return settings;
  };

  const engine = createSortableEngine({
    root,
    zones: () => [{
      id: "list",
      el: root,
      items: ctx.options().items ?? [],
      axis: ctx.options().orientation === "horizontal" ? "x" : "y",
      ...(ctx.options().hitSlop === undefined ? {} : { hitSlop: ctx.options().hitSlop }),
      ...(ctx.options().hitPoint === undefined ? {} : { hitPoint: ctx.options().hitPoint }),
    }],
    rows: rowsOf,
    settings: settingsOf,
    announcer: () => [...root.querySelectorAll<HTMLElement>('[data-part="announcer"]')].find((el) => ownedBy(root, LIST, el)),
    change(state, message) {
      api.drag({ state, message });
    },
    drop(result) {
      const ids = applyListDrop(ctx.options().items ?? [], result, { key: String });
      ctx.emit("onSortChange", ids);
      ctx.emit("onSortCommit", { ids, activeIds: result.ids });
    },
  });
  const disconnect = api.connect(engine);

  const unsubscribe = ctx.subscribe(() => engine.sync());
  // Rows a framework mounts or replaces are registered as they appear.
  const observer = typeof MutationObserver === "undefined" ? undefined : new MutationObserver(() => engine.sync());
  observer?.observe(root, { childList: true, subtree: true });

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || !isNavigationKey(event.key)) return;
    const row = rowOf(event.target);
    if (row === undefined) return;
    const id = row.getAttribute("data-id") ?? undefined;
    const effects = api.keyDown({ key: event.key, ...(id === undefined ? {} : { id }) });
    if (effects.preventDefault) event.preventDefault();
    if (effects.focusItem !== undefined) rowsOf().find((el) => el.getAttribute("data-id") === effects.focusItem)?.focus();
  };
  const onFocusIn = (event: FocusEvent): void => {
    const id = rowOf(event.target)?.getAttribute("data-id");
    if (id != null) api.focusIn({ id });
  };
  root.addEventListener("keydown", onKeyDown);
  root.addEventListener("focusin", onFocusIn);

  return () => {
    root.removeEventListener("keydown", onKeyDown);
    root.removeEventListener("focusin", onFocusIn);
    observer?.disconnect();
    unsubscribe();
    disconnect();
    engine.dispose();
    if (ctx.get().phase !== "idle") api.drag({ state: { phase: "idle" } });
  };
}
