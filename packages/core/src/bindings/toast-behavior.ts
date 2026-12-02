// Shared DOM behavior for `toastPrimitive`: region pointer/focus containment,
// post-commit timer reconciliation, unmount cancellation, and per-toast enter /
// exit transition lifecycle (`beginEnter` / `whenSettled`).
//
// @experimental — internal DOM binding helpers for toastPrimitive.

import { beginEnter, inputMovementStaysWithin, whenSettled } from "@bevelo/dom";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";

type Cleanup = () => void;

interface ToastBindApi {
  reconcile(): void;
  cancel(): void;
  settle(id: string): void;
}

interface ToastBindOptions extends PrimitiveOptions {
  messages?: readonly { readonly id: string }[] | undefined;
}

interface ToastBindState {
  readonly dismissed?: ReadonlySet<string> | undefined;
  readonly exiting?: ReadonlyMap<string, unknown> | undefined;
}

interface ToastItemWatcher {
  key: string;
  cleanup: Cleanup;
}

interface ToastController {
  regionEl: HTMLElement | null;
  readonly entered: Set<string>;
  readonly watchers: Map<HTMLElement, ToastItemWatcher>;
  lastCtx: PrimitiveBoundContext<ToastBindOptions, ToastBindState, ToastBindApi>;
  syncRegion(ctx: PrimitiveBoundContext<ToastBindOptions, ToastBindState, ToastBindApi>): void;
  syncItem(el: HTMLElement, ctx: PrimitiveBoundContext<ToastBindOptions, ToastBindState, ToastBindApi>): void;
  unmountItem(el: HTMLElement): void;
  disposeRegion(): void;
}

const controllers = new WeakMap<object, ToastController>();

/** Default region containment probe for toast pointerout and focusout events. */
export function isMovementWithinToastRegion(input: unknown): boolean {
  return inputMovementStaysWithin(input, '[data-slot="toast-region"]');
}

function controllerFor(
  ctx: PrimitiveBoundContext<ToastBindOptions, ToastBindState, ToastBindApi>,
): ToastController {
  const existing = controllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    existing.lastCtx = ctx;
    return existing;
  }

  const ctrl: ToastController = {
    regionEl: null,
    entered: new Set<string>(),
    watchers: new Map<HTMLElement, ToastItemWatcher>(),
    lastCtx: ctx,
    syncRegion(currentCtx) {
      ctrl.lastCtx = currentCtx;
      currentCtx.api.reconcile();
      const opts = currentCtx.options();
      const state = currentCtx.get();
      const liveIds = new Set<string>();
      for (const message of opts.messages ?? []) {
        if (state.dismissed === undefined || !state.dismissed.has(message.id)) {
          liveIds.add(message.id);
        }
      }
      if (state.exiting !== undefined) {
        for (const id of state.exiting.keys()) {
          liveIds.add(id);
        }
      }
      for (const id of [...ctrl.entered]) {
        if (!liveIds.has(id)) {
          ctrl.entered.delete(id);
        }
      }
    },
    syncItem(el, currentCtx) {
      ctrl.lastCtx = currentCtx;
      if (!el.isConnected) {
        return;
      }
      const id = el.getAttribute("data-id") ?? "";
      if (id === "") {
        return;
      }
      const closing = el.getAttribute("data-state") === "closed";
      const nextKey = `${id}:${closing ? "closing" : "open"}`;
      const prev = ctrl.watchers.get(el);
      if (prev?.key === nextKey) {
        return;
      }
      prev?.cleanup();
      if (closing) {
        const cleanup = whenSettled(el, () => {
          ctrl.lastCtx.api.settle(id);
        }) as Cleanup;
        ctrl.watchers.set(el, { key: nextKey, cleanup });
      } else if (!ctrl.entered.has(id)) {
        ctrl.entered.add(id);
        const cleanup = beginEnter(el) as Cleanup;
        ctrl.watchers.set(el, { key: nextKey, cleanup });
      } else {
        ctrl.watchers.delete(el);
      }
    },
    unmountItem(el) {
      const prev = ctrl.watchers.get(el);
      if (prev !== undefined) {
        prev.cleanup();
        ctrl.watchers.delete(el);
      }
    },
    disposeRegion() {
      for (const watcher of ctrl.watchers.values()) {
        watcher.cleanup();
      }
      ctrl.watchers.clear();
      ctrl.lastCtx.api.cancel();
    },
  };

  controllers.set(ctx.api as unknown as object, ctrl);
  return ctrl;
}

/** Binds the toast region (`root` slot) to reconcile timers and clean up on unmount. */
export function bindToastRegion<
  Options extends ToastBindOptions,
  State extends ToastBindState,
  Api extends ToastBindApi,
>(
  regionEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    ToastBindOptions,
    ToastBindState,
    ToastBindApi
  >;
  const ctrl = controllerFor(typedCtx);
  ctrl.regionEl = regionEl;
  if (regionEl.isConnected) {
    ctrl.syncRegion(typedCtx);
  }
  const offCommit = ctx.onCommit?.(() => {
    ctrl.syncRegion(typedCtx);
  });
  return () => {
    offCommit?.();
    if (ctrl.regionEl === regionEl) {
      ctrl.regionEl = null;
      ctrl.disposeRegion();
    }
  };
}

/** Binds each rendered toast element (`toast` slot) to its enter/exit animation watcher. */
export function bindToastItem<
  Options extends ToastBindOptions,
  State extends ToastBindState,
  Api extends ToastBindApi,
>(
  itemEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<
    ToastBindOptions,
    ToastBindState,
    ToastBindApi
  >;
  const ctrl = controllerFor(typedCtx);
  ctrl.syncItem(itemEl, typedCtx);
  if (!itemEl.isConnected) {
    queueMicrotask(() => {
      ctrl.syncItem(itemEl, typedCtx);
    });
  }
  const offCommit = ctx.onCommit?.(() => {
    ctrl.syncItem(itemEl, typedCtx);
  });
  return () => {
    offCommit?.();
    ctrl.unmountItem(itemEl);
  };
}
