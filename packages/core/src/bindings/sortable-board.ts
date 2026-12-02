// The DOM half of the strict multi-container sortable, written once for every
// adapter. The primitive decides; this binding measures the rendered board,
// turns platform input into the primitive's plain facts and performs the
// effects it asks for. An adapter renders the parts and calls `bindSortableBoard`
// on the root element; it owns nothing else.
//
// Three timing rules shape it:
//
// 1. Reactions that need only the current DOM (the drag copy, autoscroll,
//    keyboard reveal, the live region) run when the primitive notifies, before a
//    framework has re-rendered, because the rows they read already exist.
// 2. Reactions that need the committed DOM (focus after a drop re-parents a row,
//    re-measuring rows a virtual list mounts) wait for a DOM mutation.
// 3. Measuring happens at press and lift, and while a drag is live. An idle board
//    costs no observers at all.
//
// Input is read on the document in the bubbling phase, so a host handler on a
// row runs first and can veto a press with `preventDefault()`.
//
// @experimental — the shape may change in any minor release.

import { announceDrag, measureLayoutRects, startAutoscroll } from "@bevelo/dnd";
import { createDragGroupOverlay, createDragOverlay } from "@bevelo/dom";
import type { DragOverlay, DragOverlayAnimator, DragOverlayMotion } from "@bevelo/dom";
import type { PrimitiveInstance } from "../primitive";
import {
  beginPointerGesture,
  createSettleTimers,
  focusWhenRendered,
  followReducedMotion,
  isDropKey,
  observeLiveDrag,
  ownedBy,
  pointerFacts,
} from "./drag-shared";
import type {
  PrimitiveSortableBoardApi,
  PrimitiveSortableBoardEffects,
  PrimitiveSortableBoardMeasurement,
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardPointerInput,
  PrimitiveSortableBoardState,
} from "../primitives/sortable-board-strict";

export type SortableBoardInstance = PrimitiveInstance<
  PrimitiveSortableBoardOptions,
  PrimitiveSortableBoardState,
  PrimitiveSortableBoardApi
>;

/** What the binding reads from the host on every use, so a changed prop needs no rebind. */
export interface SortableBoardBindingProps {
  /** Edge scrolling while a pointer drag is active. */
  readonly autoScroll?: boolean | { readonly threshold?: number; readonly maxSpeed?: number };
  /** Motion for the drag copy, such as `createDragMotion()` from `@bevelo/motion`. */
  readonly motion?: DragOverlayMotion;
  /** Scrolls a keyboard-moved row's slot into view when the rows around it are not rendered. */
  readonly onRevealItem?: (target: { readonly containerId: string; readonly index: number; readonly id: string }) => void;
  /** The host's own reduced-motion answer; omitted, the binding follows the platform. */
  readonly reducedMotion?: boolean;
}

const BOARD = "[data-sortable-board]";
const GAP_EASING = "--sortable-gap-easing";

/** The timing a motion brings, unless the host set its own. Adapters fold this into the options. */
export function sortableBoardMotionOptions(
  options: PrimitiveSortableBoardOptions,
  motion: DragOverlayMotion | undefined,
): Partial<PrimitiveSortableBoardOptions> {
  if (motion === undefined) return {};
  const gapDurationMs = options.gapDurationMs ?? motion.gapDurationMs;
  const settleDurationMs = options.settleDurationMs ?? motion.settleDurationMs;
  const gapEasing = options.gapEasing ?? (motion.gapEasing === undefined ? undefined : "var(" + GAP_EASING + ")");
  return {
    ...(gapDurationMs === undefined ? {} : { gapDurationMs }),
    ...(settleDurationMs === undefined ? {} : { settleDurationMs }),
    ...(gapEasing === undefined ? {} : { gapEasing }),
  };
}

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

function rowFor(root: HTMLElement, id: string): HTMLElement | undefined {
  return [...root.querySelectorAll<HTMLElement>("[data-id]")].find(
    (row) => row.getAttribute("data-id") === id && owned(root, row),
  );
}

function containerFor(root: HTMLElement, id: string): HTMLElement | undefined {
  return containersIn(root).find((element) => element.getAttribute("data-container-id") === id);
}

/** The row a platform event belongs to, if it is one of this board's rows. */
function rowOf(root: HTMLElement, target: EventTarget | null): HTMLElement | undefined {
  if (!(target instanceof Element)) return undefined;
  const row = target.closest<HTMLElement>("[data-id]");
  return row !== null && owned(root, row) && row.closest("[data-container-id]") !== null ? row : undefined;
}

function contentBox(element: HTMLElement, rect: PrimitiveSortableBoardMeasurement["rect"]): PrimitiveSortableBoardMeasurement["rect"] {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (style === undefined) return rect;
  const left = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.borderLeftWidth) || 0);
  const top = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0);
  const right = (parseFloat(style.paddingRight) || 0) + (parseFloat(style.borderRightWidth) || 0);
  const bottom = (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0);
  return {
    x: rect.x + left,
    y: rect.y + top,
    width: Math.max(0, rect.width - left - right),
    height: Math.max(0, rect.height - top - bottom),
  };
}


// Host-composed adapters (Vue, Svelte and custom elements) do not render part
// descriptions through a framework component for every row. They already have
// the host markup, so this projection writes the primitive's current part
// attributes onto that markup. Attributes this projection wrote are tracked
// per element; host-owned attributes are never removed.
export function syncSortableBoardParts(
  root: HTMLElement,
  instance: SortableBoardInstance,
): { readonly sync: () => void; readonly dispose: () => void } {
  const written = new WeakMap<Element, Set<string>>();

  const write = (element: Element, attrs: Record<string, unknown> | undefined): void => {
    const next = attrs ?? {};
    const previous = written.get(element) ?? new Set<string>();
    const names = new Set<string>();
    for (const [name, value] of Object.entries(next)) {
      if (value === undefined || value === null || value === false) continue;
      names.add(name);
      const text = value === true ? "" : String(value);
      if (element.getAttribute(name) !== text) element.setAttribute(name, text);
    }
    for (const name of previous) {
      if (!names.has(name)) element.removeAttribute(name);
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
      const containerElement = containerFor(root, container.id);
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
 * Binds a rendered strict board to its primitive instance. Returns the cleanup;
 * a cleanup during a drag cancels it, and binding again afterwards is safe.
 */
/** Exactly what the binding reads: a kernel bound context and a bare instance both satisfy it. */
export interface SortableBoardBindingContext {
  readonly api: PrimitiveSortableBoardApi;
  readonly get: () => PrimitiveSortableBoardState;
  readonly options: () => PrimitiveSortableBoardOptions;
  readonly update: (next: Partial<PrimitiveSortableBoardOptions>) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function bindSortableBoard(
  root: HTMLElement,
  ctx: SortableBoardBindingContext,
): () => void {
  const document = root.ownerDocument;
  const view = document.defaultView;
  const api = ctx.api;
  let disposed = false;

  let pointer = { x: 0, y: 0 };
  let press = { x: 0, y: 0 };
  let gesture: (() => void) | undefined;
  let pendingFocus: string | undefined;
  let revealed: string | undefined;
  let lastToken = ctx.get().announcementToken;
  let overlay: { readonly id: string; readonly layer: DragOverlay; readonly animator: DragOverlayAnimator | undefined } | undefined;
  let stopAutoscroll: (() => void) | undefined;
  let stopLiveObservers: (() => void) | undefined;
  let stopFocusWatch: (() => void) | undefined;
  let easingWritten = false;
  const settleTimers = createSettleTimers(() => api.settle());
  const clearSettle = settleTimers.clear;
  const scheduleSettle = settleTimers.schedule;

  const measure = (): void => {
    if (disposed) return;
    const containers = containersIn(root);
    const rects = new Map(
      measureLayoutRects(containers.map((element) => ({ id: element.getAttribute("data-container-id") ?? "", element })))
        .map((measured) => [measured.id, measured.rect]),
    );
    api.setLayout(containers.map((element) => {
      const id = element.getAttribute("data-container-id") ?? "";
      const rect = rects.get(id) ?? { x: 0, y: 0, width: 0, height: 0 };
      return {
        id,
        rect,
        content: contentBox(element, rect),
        items: measureLayoutRects(rowsIn(element).map((row) => ({ id: row.getAttribute("data-id") ?? "", element: row })))
          .map((measured) => ({ id: measured.id, rect: measured.rect })),
      };
    }).filter((container) => container.id !== ""));
    if (view !== null) api.setViewport({ width: view.innerWidth, height: view.innerHeight });
  };

  let followerOwned = false;
  const stopReducedMotion = followReducedMotion(
    view,
    () => ctx.options().reducedMotion,
    () => {
      if (followerOwned) return undefined;
      return ctx.options().reducedMotion;
    },
    (reduced) => {
      followerOwned = true;
      ctx.update({ reducedMotion: reduced });
    },
  );

  // The primitive carries motion opaquely to stay strict-dom-free; the binding
  // is the DOM layer, so the narrowing is its job.
  const motionOption = (): DragOverlayMotion | undefined =>
    ctx.options().motion as DragOverlayMotion | undefined;

  const syncEasing = (): void => {
    const easing = motionOption()?.gapEasing;
    if (easing !== undefined) {
      root.style.setProperty(GAP_EASING, easing);
      easingWritten = true;
    } else if (easingWritten) {
      root.style.removeProperty(GAP_EASING);
      easingWritten = false;
    }
  };

  const focusRow = (id: string | undefined): void => {
    if (id === undefined) return;
    const row = rowFor(root, id);
    if (row !== undefined && document.activeElement !== row) row.focus();
  };

  /** Waits for the host to render the committed board, then gives focus back to the dropped row. */
  const watchFocus = (): void => {
    const target = pendingFocus;
    stopFocusWatch?.();
    pendingFocus = target;
    stopFocusWatch = focusWhenRendered(
      root,
      () => (pendingFocus === undefined ? undefined : rowFor(root, pendingFocus)),
      () => pendingFocus !== undefined && ctx.get().phase === "idle",
      () => {
        pendingFocus = undefined;
        stopFocusWatch = undefined;
      },
    );
  };

  /** Observers that only a live drag needs: rows mounted mid-drag, and scrolls under the pointer. */
  const startLiveObservers = (): void => {
    if (stopLiveObservers !== undefined) return;
    const stop = observeLiveDrag(root, () => {
      measure();
      // A host that re-renders the held row mid-drag drops its focus on the
      // body, and every key after that would miss the board.
      const state = ctx.get();
      const focused = document.activeElement;
      if (state.input === "keyboard" && state.phase === "dragging" && (focused === null || focused === document.body)) {
        focusRow(state.activeId);
      }
    }, measure);
    stopLiveObservers = () => {
      stop();
      stopLiveObservers = undefined;
    };
  };

  const removeOverlay = (): void => {
    overlay?.animator?.dispose();
    overlay?.layer.remove();
    overlay = undefined;
  };

  const overlayTransition = (state: PrimitiveSortableBoardState): string | undefined => {
    const options = ctx.options();
    const duration = options.settleDurationMs ?? 0;
    if (options.reducedMotion === true || !(duration > 0)) return undefined;
    if (state.phase !== "settling" && state.input !== "keyboard") return undefined;
    return "transform " + String(duration) + "ms ease";
  };

  const syncOverlay = (state: PrimitiveSortableBoardState): void => {
    const live = ctx.options().dragOverlay !== false && state.activeId !== undefined &&
      (state.phase === "dragging" || state.phase === "settling");
    if (!live || state.activeId === undefined) {
      removeOverlay();
      return;
    }
    if (overlay?.id !== state.activeId) {
      removeOverlay();
      const travelling = state.draggingIds.length > 0 ? state.draggingIds : [state.activeId];
      const rectFor = (id: string) => {
        if (id === state.activeId && state.activeRect !== undefined) return state.activeRect;
        for (const container of state.layout) {
          const measured = container.items.find((item) => item.id === id);
          if (measured !== undefined) return measured.rect;
        }
        return undefined;
      };
      const sources = travelling.flatMap((id) => {
        const row = rowFor(root, id);
        const origin = rectFor(id);
        return row === undefined || origin === undefined ? [] : [{ element: row, origin }];
      });
      const activeSource = sources.find((source) => source.element.getAttribute("data-id") === state.activeId);
      if (activeSource === undefined) return;
      const layer = sources.length > 1
        ? createDragGroupOverlay(sources)
        : createDragOverlay(activeSource.element, activeSource.origin);
      // The copy is taken before the host renders the drag state onto the row.
      layer.element.setAttribute("data-dragging", "");
      const motion = motionOption();
      const origin = layer.origin;
      const grab = state.input === "pointer"
        ? { x: press.x - origin.x, y: press.y - origin.y }
        : { x: origin.width / 2, y: origin.height / 2 };
      const animator = motion?.attach(layer.element, {
        grab,
        reducedMotion: () => ctx.options().reducedMotion === true,
        onLanded: () => {
          clearSettle();
          api.settle();
        },
      });
      overlay = { id: state.activeId, layer, animator };
    }
    const phase = state.phase as "dragging" | "settling";
    if (overlay.animator !== undefined) overlay.animator.update({ offset: state.delta, phase, input: state.input });
    else overlay.layer.move(state.delta, overlayTransition(state));
  };

  const syncAutoscroll = (state: PrimitiveSortableBoardState): void => {
    const option = ctx.options().autoScroll;
    const settings = typeof option === "object" ? option : undefined;
    const wanted = (option === true || settings !== undefined) && state.phase === "dragging" &&
      state.input === "pointer" && state.activeId !== undefined;
    if (!wanted) {
      stopAutoscroll?.();
      stopAutoscroll = undefined;
      return;
    }
    if (stopAutoscroll !== undefined || state.activeId === undefined) return;
    const active = rowFor(root, state.activeId);
    if (active === undefined) return;
    stopAutoscroll = startAutoscroll({
      element: active,
      pointer: () => pointer,
      targets: () => {
        const over = ctx.get().overContainerId;
        const element = over === undefined ? undefined : containerFor(root, over);
        return element === undefined ? [] : [element];
      },
      ...(settings?.threshold === undefined ? {} : { threshold: settings.threshold }),
      ...(settings?.maxSpeed === undefined ? {} : { maxSpeed: settings.maxSpeed }),
      onScroll: measure,
    });
  };

  const syncReveal = (state: PrimitiveSortableBoardState): void => {
    if (state.input !== "keyboard" || state.phase !== "dragging") {
      revealed = undefined;
      return;
    }
    const activeId = state.activeId ?? "";
    const target = state.containers.find((container) => container.items.includes(activeId));
    if (target === undefined) return;
    const index = target.items.indexOf(activeId);
    const key = target.id + ":" + String(index);
    // The lift itself is not a move: the row is already where the user is looking.
    if (revealed === undefined || revealed === key) {
      revealed = key;
      return;
    }
    revealed = key;
    const neighbourId = target.items[index + 1] ?? target.items[index - 1];
    const neighbour = neighbourId === undefined ? undefined : rowFor(root, neighbourId);
    const reveal = ctx.options().onRevealItem;
    if (neighbour !== undefined) neighbour.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    else if (reveal !== undefined) reveal({ containerId: target.id, index, id: activeId });
    else containerFor(root, target.id)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };

  const syncAnnouncement = (state: PrimitiveSortableBoardState): void => {
    if (state.announcementToken === lastToken) return;
    lastToken = state.announcementToken;
    const live = [...root.querySelectorAll<HTMLElement>('[data-part="announcer"]')].find((element) => owned(root, element));
    if (live !== undefined && state.announcement !== undefined) announceDrag(live, state.announcement);
  };

  const react = (): void => {
    if (disposed) return;
    const state = ctx.get();
    syncEasing();
    syncOverlay(state);
    syncAutoscroll(state);
    syncReveal(state);
    syncAnnouncement(state);
    if (state.phase === "dragging" || state.phase === "settling") startLiveObservers();
    else stopLiveObservers?.();
    if (state.phase === "idle" && pendingFocus !== undefined && stopFocusWatch === undefined) watchFocus();
  };
  const unsubscribe = ctx.subscribe(react);

  const applyOutcome = (effects: PrimitiveSortableBoardEffects): void => {
    focusRow(effects.focusItem);
    if (effects.settleAfterMs !== undefined) scheduleSettle(effects.settleAfterMs);
  };

  const beginGesture = (row: HTMLElement, facts: PrimitiveSortableBoardPointerInput): void => {
    gesture?.();
    clearSettle();
    const stop = beginPointerGesture(row, facts as ReturnType<typeof pointerFacts>, ctx.options().activationDelayMs ?? 0, {
      move(next) {
        pointer = { x: next.clientX, y: next.clientY };
        overlay?.animator?.pointer(next.clientX, next.clientY, next.atTime);
        return api.pointerMove(next).preventDefault;
      },
      up(next) {
        gesture = undefined;
        const held = ctx.get().activeId;
        const focused = document.activeElement;
        if (held !== undefined && (focused === null || focused === document.body || focused.getAttribute("data-id") === held)) {
          pendingFocus = held;
        }
        applyOutcome(api.pointerUp(next));
      },
      cancel(next) {
        gesture = undefined;
        api.pointerCancel(next);
      },
    }, () => pointer);
    gesture = () => {
      stop();
      gesture = undefined;
    };
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.defaultPrevented) return;
    const row = rowOf(root, event.target);
    if (row === undefined) return;
    pointer = { x: event.clientX, y: event.clientY };
    press = pointer;
    pendingFocus = undefined;
    // Content around the board may have moved it since the last measure without
    // resizing anything an observer watches.
    if (ctx.get().phase === "idle") measure();
    const handle = event.target instanceof Element ? event.target.closest('[data-part="handle"]') : null;
    const id = row.getAttribute("data-id") ?? undefined;
    const input = { ...pointerFacts(event), ...(id === undefined ? {} : { id }), handle: handle !== null && row.contains(handle) };
    const outcome = api.pointerDown(input);
    if (outcome.preventDefault) event.preventDefault();
    if (outcome.capturePointer) beginGesture(row, pointerFacts(event));
    applyOutcome(outcome);
  };

  /** The held row while a keyboard drag runs and focus has fallen to the page, between a re-render and the refocus. */
  const heldRow = (target: EventTarget | null): HTMLElement | undefined => {
    const state = ctx.get();
    if (state.input !== "keyboard" || state.phase !== "dragging" || state.activeId === undefined) return undefined;
    return target === document.body || target === document.documentElement ? rowFor(root, state.activeId) : undefined;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    const row = rowOf(root, event.target) ?? heldRow(event.target);
    if (row === undefined) return;
    if (ctx.get().phase === "idle") measure();
    const id = row.getAttribute("data-id") ?? undefined;
    const heldBefore = ctx.get().activeId;
    const effects = api.keyDown({
      key: event.key,
      ...(id === undefined ? {} : { id }),
      shiftKey: event.shiftKey,
      atTime: event.timeStamp,
      rtl: view?.getComputedStyle(row).direction === "rtl",
    });
    if (effects.preventDefault) event.preventDefault();
    focusRow(effects.focusItem);
    // A drop may re-create the row, so the row that was held gets focus back after the commit.
    const dropped = isDropKey(event.key) ? effects.focusItem ?? heldBefore : undefined;
    pendingFocus = dropped;
    if (effects.settleAfterMs !== undefined) scheduleSettle(effects.settleAfterMs);
    if (pendingFocus !== undefined && ctx.get().phase === "idle") watchFocus();
  };

  const onFocusIn = (event: FocusEvent): void => {
    const row = rowOf(root, event.target);
    const id = row?.getAttribute("data-id");
    if (id !== null && id !== undefined) api.focusIn({ id });
  };

  document.addEventListener("pointerdown", onPointerDown);
  document.addEventListener("keydown", onKeyDown);
  root.addEventListener("focusin", onFocusIn);
  react();

  return () => {
    if (disposed) return;
    gesture?.();
    if (ctx.get().phase !== "idle") api.cancel();
    disposed = true;
    document.removeEventListener("pointerdown", onPointerDown);
    document.removeEventListener("keydown", onKeyDown);
    root.removeEventListener("focusin", onFocusIn);
    unsubscribe();
    clearSettle();
    removeOverlay();
    stopAutoscroll?.();
    stopAutoscroll = undefined;
    stopLiveObservers?.();
    stopFocusWatch?.();
    stopReducedMotion();
    if (easingWritten) root.style.removeProperty(GAP_EASING);
  };
}
