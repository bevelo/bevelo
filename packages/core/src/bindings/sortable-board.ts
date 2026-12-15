// The DOM half of the strict multi-container sortable, written once for every adapter:
// each rendered `[data-container-id]` is a zone of one `createDnd` coordinator with
// `boardZones()`, its `[data-id]` rows are the items, and the engine's state is mirrored
// into the primitive. The lifted card is the engine's clone preview, and a drop lands
// through the board's `motion` settle strategy. An adapter renders the parts and calls
// `bindSortableBoard` on the root element; it owns nothing else.
//
// @stable

import { animateSettle } from "@bevelo/dnd/animate-settle";
import { clonePreview, inPlacePreview } from "@bevelo/dnd/dom";
import type { PreviewStrategy, SettleStrategy } from "@bevelo/dnd/dom";
import type { PrimitiveInstance } from "../primitive";
import type {
  PrimitiveSortableBoardApi,
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
} from "../primitives/sortable-board-strict";
import { createSortableEngine, isNavigationKey, ownedBy } from "./sortable-dnd";
import type { SortableEngineSettings } from "./sortable-dnd";

export type SortableBoardInstance = PrimitiveInstance<
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
  PrimitiveSortableBoardApi
>;

/** Exactly what the binding reads: a kernel bound context and a bare instance both satisfy it. */
export interface SortableBoardBindingContext {
  readonly api: PrimitiveSortableBoardApi;
  readonly get: () => PrimitiveSortableBoardState;
  readonly options: () => PrimitiveSortableBoardOptions;
  readonly subscribe: (listener: () => void) => () => void;
}

const BOARD = "[data-sortable-board]";
const DRAG_VARS = ["--bevelo-drag-x", "--bevelo-drag-y"] as const;

function owned(root: HTMLElement, element: Element | null): boolean {
  return ownedBy(root, BOARD, element);
}

function containersIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-container-id]")].filter((element) => owned(root, element));
}

function rowsIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>("[data-id]")].filter(
    (row) => row.closest("[data-container-id]") === container,
  );
}

/** The row a platform event belongs to, if it is one of this board's rows. */
function rowOf(root: HTMLElement, target: EventTarget | null): HTMLElement | undefined {
  if (!(target instanceof Element)) return undefined;
  const row = target.closest<HTMLElement>("[data-id]");
  return row !== null && owned(root, row) && row.closest("[data-container-id]") !== null ? row : undefined;
}

// Host-composed adapters (Vue, Svelte and custom elements) do not render part
// descriptions through a framework component for every row. They already have
// the host markup, so this projection writes the primitive's current part
// attributes onto that markup. Attributes this projection wrote are tracked
// per element; host-owned attributes are never removed. A `style` it writes
// keeps the engine's drag properties, which live on the same declaration.
export function syncSortableBoardParts(
  root: HTMLElement,
  instance: SortableBoardInstance,
): { readonly sync: () => void; readonly dispose: () => void } {
  const written = new WeakMap<Element, Set<string>>();
  const styles = new WeakMap<Element, string>();

  const setStyle = (element: Element, text: string): void => {
    const style = (element as HTMLElement).style;
    const kept = DRAG_VARS.map((name) => [name, style.getPropertyValue(name)] as const);
    element.setAttribute("style", text);
    for (const [name, value] of kept) if (value !== "") style.setProperty(name, value);
  };

  const write = (element: Element, attrs: Record<string, unknown> | undefined): void => {
    const next = attrs ?? {};
    const previous = written.get(element) ?? new Set<string>();
    const names = new Set<string>();
    for (const [name, value] of Object.entries(next)) {
      if (value === undefined || value === null || value === false) continue;
      names.add(name);
      const text = value === true ? "" : String(value);
      if (name === "style") {
        if (styles.get(element) === text) continue;
        setStyle(element, text);
        styles.set(element, text);
      } else if (element.getAttribute(name) !== text) {
        element.setAttribute(name, text);
      }
    }
    for (const name of previous) {
      if (names.has(name)) continue;
      element.removeAttribute(name);
      if (name === "style") styles.delete(element);
    }
    written.set(element, names);
  };

  const sync = (): void => {
    if (!root.isConnected) return;
    write(root, instance.part("root")?.attrs);

    const instructions = [...root.querySelectorAll<HTMLElement>('[data-part="instructions"]')].find((element) => owned(root, element));
    if (instructions !== undefined) {
      const part = instance.part("instructions");
      write(instructions, part?.attrs);
      const text = part?.state.text;
      if (typeof text === "string" && instructions.textContent !== text) instructions.textContent = text;
    }
    const announcer = [...root.querySelectorAll<HTMLElement>('[data-part="announcer"]')].find((element) => owned(root, element));
    if (announcer !== undefined) write(announcer, instance.part("announcer")?.attrs);

    for (const container of instance.api.value()) {
      const containerElement = containersIn(root).find((element) => element.getAttribute("data-container-id") === container.id);
      if (containerElement === undefined) continue;
      write(containerElement, instance.part("container", { scope: container.id })?.attrs);

      container.items.forEach((id, index) => {
        const row = rowsIn(containerElement).find((element) => element.getAttribute("data-id") === id);
        if (row === undefined) return;
        write(row, instance.part("item", { scope: container.id, index })?.attrs);
        const handle = row.querySelector<HTMLElement>('[data-part="handle"]');
        if (handle !== null) write(handle, instance.part("handle", { scope: container.id, index })?.attrs);
      });

      const empty = [...containerElement.querySelectorAll<HTMLElement>("[data-empty-for]")]
        .find((element) => element.getAttribute("data-empty-for") === container.id);
      if (empty !== undefined) write(empty, instance.part("empty", { scope: container.id })?.attrs);
    }
  };

  const unsubscribe = instance.subscribe(sync);
  sync();
  return {
    sync,
    dispose() {
      unsubscribe();
    },
  };
}

/**
 * Binds a rendered strict board to its primitive instance. Returns the cleanup; a cleanup
 * during a drag cancels it, and binding again afterwards is safe.
 */
export function bindSortableBoard(root: HTMLElement, ctx: SortableBoardBindingContext): () => void {
  const api = ctx.api;
  const view = root.ownerDocument.defaultView;
  const rtl = (): boolean => view?.getComputedStyle(root).direction === "rtl";

  let settingsFor: PrimitiveSortableBoardOptions | undefined;
  let settings: SortableEngineSettings | undefined;
  const settingsOf = (): SortableEngineSettings => {
    const options = ctx.options();
    if (settings !== undefined && settingsFor === options) return settings;
    settingsFor = options;
    const duration = options.settleDurationMs ?? 0;
    const still = options.reducedMotion === true;
    // The primitive carries the strategy opaquely to stay DOM-free; the binding narrows it.
    const motion = options.motion as SettleStrategy | undefined;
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
      mainAxisSequence: options.containerFlow === "vertical",
      dropOutside: options.dropOutside,
      selected: options.multiSelect === true ? () => ctx.options().selectedIds ?? [] : undefined,
      preview: (options.preview as PreviewStrategy | undefined) ?? (options.dragOverlay === false ? inPlacePreview : clonePreview),
      settle: still ? undefined : motion ?? (duration > 0 ? animateSettle({ duration }) : undefined),
      commitTimeoutMs: options.patienceMs ?? 500,
      messages: options.announcements,
      board: true,
      rtl: rtl(),
    };
    return settings;
  };

  const engine = createSortableEngine({
    root,
    zones: () => {
      const sourceFor = ctx.options().sourceFor;
      const board = api.value();
      return containersIn(root).flatMap((el) => {
        const id = el.getAttribute("data-container-id") ?? "";
        const items = board.find((container) => container.id === id)?.items;
        if (items === undefined) return [];
        const source = sourceFor?.(id);
        const hitPoint = ctx.options().hitPoint;
        return [{ id, el, items, axis: "y" as const, ...(source === undefined ? {} : { source }), ...(hitPoint === undefined ? {} : { hitPoint }) }];
      });
    },
    rows: rowsIn,
    settings: settingsOf,
    announcer: () => [...root.querySelectorAll<HTMLElement>('[data-part="announcer"]')].find((el) => owned(root, el)),
    change(state, message) {
      api.drag({ state, message });
    },
    drop(result) {
      api.drop(result);
    },
  });
  const disconnect = api.connect(engine);

  const unsubscribe = ctx.subscribe(() => engine.sync());
  // Containers and rows a framework mounts or replaces are registered as they appear.
  const observer = typeof MutationObserver === "undefined" ? undefined : new MutationObserver(() => engine.sync());
  observer?.observe(root, { childList: true, subtree: true });

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || !isNavigationKey(event.key)) return;
    const row = rowOf(root, event.target);
    if (row === undefined) return;
    const id = row.getAttribute("data-id") ?? undefined;
    const effects = api.keyDown({ key: event.key, ...(id === undefined ? {} : { id }), rtl: rtl() });
    if (effects.preventDefault) event.preventDefault();
    const focus = effects.focusItem;
    if (focus !== undefined) {
      [...root.querySelectorAll<HTMLElement>("[data-id]")].find((el) => el.getAttribute("data-id") === focus && owned(root, el))?.focus();
    }
  };
  const onFocusIn = (event: FocusEvent): void => {
    const id = rowOf(root, event.target)?.getAttribute("data-id");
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
