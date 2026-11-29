// The DOM half of the strict single-list sortable, written once for every
// adapter: measure the rendered rows, turn platform input into the primitive's
// plain facts and perform the effects it asks for. An adapter renders the parts
// and calls `bindSortableList` on the root element.
//
// Rows translate themselves through the transforms the parts describe; there is
// no drag copy here. Input is read on the document in the bubbling phase so a
// host handler on a row runs first and can veto a press, and the gesture is
// followed on the document so a re-rendered row does not strand it.
//
// @experimental — the shape may change in any minor release.

import { announceDrag, measureLayoutRects, startAutoscroll } from "@ui-kit/dnd";
import type { PrimitiveBoundContext } from "../primitive";
import type {
  PrimitiveSortableStrictApi,
  PrimitiveSortableStrictEffects,
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictPointerInput,
  PrimitiveSortableStrictState,
} from "../primitives/sortable-strict";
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

/** The bound context this binding reads every fact through. */
export type SortableListBindingContext = PrimitiveBoundContext<
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictState,
  PrimitiveSortableStrictApi
>;

const LIST = "[data-sortable-list]";

/**
 * Binds a rendered strict list to its primitive instance. Returns the cleanup;
 * a cleanup during a drag cancels it, and binding again afterwards is safe.
 * Wired as the root slot's `bind` in the primitive; adapters render and go.
 */
export function bindSortableList(
  root: HTMLElement,
  ctx: SortableListBindingContext,
): () => void {
  const document = root.ownerDocument;
  const view = document.defaultView;
  const api = ctx.api;
  let disposed = false;
  let pointer = { x: 0, y: 0 };
  let gesture: (() => void) | undefined;
  let pendingFocus: string | undefined;
  let lastToken = ctx.get().announcementToken;
  let stopAutoscroll: (() => void) | undefined;
  let stopLive: (() => void) | undefined;
  let stopFocusWatch: (() => void) | undefined;
  // A settle can chain: finishing a drop whose host still owes the order asks
  // for the patience wait, so the timer's answer is applied like any effect.
  const settle = createSettleTimers(() => {
    const outcome = api.settle();
    if (outcome !== undefined && typeof outcome === "object" && "settleAfterMs" in outcome) {
      const ms = (outcome as { settleAfterMs?: number }).settleAfterMs;
      if (typeof ms === "number" && ms > 0) settle.schedule(ms);
    }
  });

  const rows = (): HTMLElement[] =>
    [...root.querySelectorAll<HTMLElement>("[data-id]")].filter((row) => ownedBy(root, LIST, row));
  const rowFor = (id: string): HTMLElement | undefined => rows().find((row) => row.getAttribute("data-id") === id);
  const rowOf = (target: EventTarget | null): HTMLElement | undefined => {
    if (!(target instanceof Element)) return undefined;
    const row = target.closest<HTMLElement>("[data-id]");
    return row !== null && ownedBy(root, LIST, row) ? row : undefined;
  };

  const measure = (): void => {
    if (disposed) return;
    api.setLayout(measureLayoutRects(rows().map((element) => ({ id: element.getAttribute("data-id") ?? "", element }))));
    if (view !== null) api.setViewport({ width: view.innerWidth, height: view.innerHeight });
  };

  const focusRow = (id: string | undefined): void => {
    if (id === undefined) return;
    const row = rowFor(id);
    if (row !== undefined && document.activeElement !== row) row.focus();
  };

  // reducedMotion is the primitive's fact channel. A host pins it by passing
  // true itself; absent that, the platform answer is followed and written back.
  // The follower's own writes must not read as a pin, or following stops after
  // the first write.
  let followerOwned = false;
  const stopReducedMotion = followReducedMotion(
    view,
    () => ctx.options().reducedMotion,
    () => {
      if (followerOwned) return undefined;
      return ctx.options().reducedMotion === true ? true : undefined;
    },
    (reduced) => {
      followerOwned = true;
      ctx.update({ reducedMotion: reduced });
    },
  );

  const watchFocus = (): void => {
    const target = pendingFocus;
    stopFocusWatch?.();
    pendingFocus = target;
    stopFocusWatch = focusWhenRendered(
      root,
      () => (pendingFocus === undefined ? undefined : rowFor(pendingFocus)),
      () => pendingFocus !== undefined && ctx.get().phase === "idle",
      () => {
        pendingFocus = undefined;
        stopFocusWatch = undefined;
      },
    );
  };

  const syncAutoscroll = (state: PrimitiveSortableStrictState): void => {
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
    const active = rowFor(state.activeId);
    if (active === undefined) return;
    stopAutoscroll = startAutoscroll({
      element: active,
      pointer: () => pointer,
      ...(settings?.threshold === undefined ? {} : { threshold: settings.threshold }),
      ...(settings?.maxSpeed === undefined ? {} : { maxSpeed: settings.maxSpeed }),
      onScroll: measure,
    });
  };

  const react = (): void => {
    if (disposed) return;
    const state = ctx.get();
    syncAutoscroll(state);
    if (state.announcementToken !== lastToken) {
      lastToken = state.announcementToken;
      const live = [...root.querySelectorAll<HTMLElement>('[data-part="announcer"]')].find((element) => ownedBy(root, LIST, element));
      if (live !== undefined && state.announcement !== undefined) announceDrag(live, state.announcement);
    }
    if (state.phase === "dragging" || state.phase === "settling") {
      stopLive ??= observeLiveDrag(root, () => {
        measure();
        const current = ctx.get();
        const focused = document.activeElement;
        if (current.input === "keyboard" && current.phase === "dragging" && (focused === null || focused === document.body)) {
          focusRow(current.activeId);
        }
      }, measure);
    } else {
      stopLive?.();
      stopLive = undefined;
    }
    if (state.phase === "idle" && pendingFocus !== undefined && stopFocusWatch === undefined) watchFocus();
  };
  const unsubscribe = ctx.subscribe(react);

  const applyOutcome = (effects: PrimitiveSortableStrictEffects): void => {
    focusRow(effects.focusItem);
    if (effects.settleAfterMs !== undefined) settle.schedule(effects.settleAfterMs);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.defaultPrevented) return;
    const row = rowOf(event.target);
    if (row === undefined) return;
    pointer = { x: event.clientX, y: event.clientY };
    pendingFocus = undefined;
    if (ctx.get().phase === "idle") measure();
    const handle = event.target instanceof Element ? event.target.closest('[data-part="handle"]') : null;
    const id = row.getAttribute("data-id") ?? undefined;
    const input: PrimitiveSortableStrictPointerInput = {
      ...pointerFacts(event),
      ...(id === undefined ? {} : { id }),
      handle: handle !== null && row.contains(handle),
    };
    const outcome = api.pointerDown(input);
    if (outcome.preventDefault) event.preventDefault();
    if (outcome.capturePointer) {
      gesture?.();
      settle.clear();
      const stop = beginPointerGesture(row, pointerFacts(event), ctx.options().activationDelayMs ?? 0, {
        move(next) {
          pointer = { x: next.clientX, y: next.clientY };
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
    }
    applyOutcome(outcome);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    const state = ctx.get();
    const held = state.input === "keyboard" && state.phase === "dragging" && state.activeId !== undefined &&
      (event.target === document.body || event.target === document.documentElement)
      ? rowFor(state.activeId)
      : undefined;
    const row = rowOf(event.target) ?? held;
    if (row === undefined) return;
    if (state.phase === "idle") measure();
    const id = row.getAttribute("data-id") ?? undefined;
    const heldBefore = ctx.get().activeId;
    const effects = api.keyDown({ key: event.key, ...(id === undefined ? {} : { id }), shiftKey: event.shiftKey, atTime: event.timeStamp });
    if (effects.preventDefault) event.preventDefault();
    focusRow(effects.focusItem);
    // A drop may re-create the row, so the row that was held gets focus back after the commit.
    const dropped = isDropKey(event.key) ? effects.focusItem ?? heldBefore : undefined;
    pendingFocus = dropped;
    if (effects.settleAfterMs !== undefined) settle.schedule(effects.settleAfterMs);
    if (pendingFocus !== undefined && ctx.get().phase === "idle") watchFocus();
  };

  const onFocusIn = (event: FocusEvent): void => {
    const id = rowOf(event.target)?.getAttribute("data-id");
    if (id !== null && id !== undefined) api.focusIn({ id });
  };

  document.addEventListener("pointerdown", onPointerDown);
  document.addEventListener("keydown", onKeyDown);
  root.addEventListener("focusin", onFocusIn);
  measure();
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
    settle.clear();
    stopAutoscroll?.();
    stopLive?.();
    stopFocusWatch?.();
    stopReducedMotion();
  };
}
