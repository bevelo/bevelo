// Shared DOM behavior for `selectPrimitive`: anchored positioning, Escape and
// outside-press dismissal, focus restoration/search focus across `focusToken`
// updates, and single-shot disabled open dismissal.
//
// @experimental — internal DOM binding helpers for selectPrimitive.

import { resolvePlacement } from "../engines/placement-props";
import type { Placement } from "../engines/positioning";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import { createAnchoredPanel } from "./anchored-panel";
import type { AnchoredPanel } from "./anchored-panel";

interface SelectBindApi {
  close(): void;
  dismiss(): void;
}

interface SelectBindOptions extends PrimitiveOptions {
  open?: boolean;
  disabled?: boolean;
  searchable?: boolean;
  placement?: Placement;
  offset?: number;
  alignOffset?: number;
  padding?: unknown;
  boundary?: unknown;
  arrow?: () => unknown;
  arrowPadding?: number;
}

interface SelectBindState {
  readonly open: boolean;
  readonly focusToken: number;
}

interface SelectBindController {
  triggerEl: HTMLElement | null;
  panelEl: HTMLElement | null;
  searchEl: HTMLInputElement | null;
  lastFocus: number;
  dismissedFor: boolean;
  readonly panelBinding: AnchoredPanel;
  syncPosition(ctx: PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>): void;
  syncFocus(ctx: PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>): void;
  syncDisabledDismiss(ctx: PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>): void;
}

const controllers = new WeakMap<object, SelectBindController>();

function controllerFor(
  ctx: PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>,
): SelectBindController {
  const existing = controllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    return existing;
  }

  let controller!: SelectBindController;

  const panelBinding = createAnchoredPanel({
    isOpen: () => true,
    dismiss: (reason, event) => {
      const trigger = controller.triggerEl;
      const target = event.target;
      if (
        reason === "outside-press" &&
        trigger !== null &&
        target instanceof Node &&
        trigger.contains(target)
      ) {
        return false;
      }
      if (reason === "escape-key") {
        ctx.api.close();
      } else {
        ctx.api.dismiss();
      }
      return true;
    },
  });

  controller = {
    triggerEl: null,
    panelEl: null,
    searchEl: null,
    lastFocus: ctx.get().focusToken,
    dismissedFor: false,
    panelBinding,
    syncPosition(currentCtx) {
      const node = controller.panelEl;
      if (node === null) {
        panelBinding.dispose();
        return;
      }
      if (!node.isConnected) {
        return;
      }
      const opts = currentCtx.options();
      const resolved = resolvePlacement({
        placement: opts.placement,
        defaultPlacement: "bottom",
        defaultOffset: 8,
      });
      panelBinding.sync(node, {
        anchor: controller.triggerEl ?? undefined,
        placement: resolved.placement,
        offset: opts.offset ?? resolved.offset ?? 8,
        alignOffset: opts.alignOffset,
        padding: (opts.padding as never) ?? resolved.padding,
        boundary: (opts.boundary as never) ?? resolved.boundary,
        arrow: opts.arrow as (() => HTMLElement | undefined) | undefined,
        arrowPadding: opts.arrowPadding,
      });
    },
    syncFocus(currentCtx) {
      const opts = currentCtx.options();
      const state = currentCtx.get();
      const isOpen = opts.disabled !== true && (opts.open ?? state.open);
      const token = state.focusToken;
      if (token !== controller.lastFocus) {
        const target =
          isOpen && opts.searchable === true ? controller.searchEl : controller.triggerEl;
        if (target !== null && target.isConnected) {
          controller.lastFocus = token;
          target.focus();
        }
        return;
      }
      if (
        isOpen &&
        opts.searchable === true &&
        controller.searchEl !== null &&
        controller.searchEl.isConnected &&
        controller.searchEl.ownerDocument.activeElement !== controller.searchEl
      ) {
        controller.searchEl.focus();
      }
    },
    syncDisabledDismiss(currentCtx) {
      const opts = currentCtx.options();
      if (opts.disabled !== true) {
        controller.dismissedFor = false;
        return;
      }
      const state = currentCtx.get();
      const requestedOpen = opts.open ?? state.open;
      if (requestedOpen === true && !controller.dismissedFor) {
        controller.dismissedFor = true;
        currentCtx.api.dismiss();
      }
    },
  };

  controllers.set(ctx.api as unknown as object, controller);
  return controller;
}

/** Binds single-shot disabled open dismissal onto the `root` slot. */
export function bindSelectRoot<
  Options extends SelectBindOptions,
  State extends SelectBindState,
  Api extends SelectBindApi,
>(
  _el: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const ctrl = controllerFor(ctx as unknown as PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>);
  const typedCtx = ctx as unknown as PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>;
  ctrl.syncDisabledDismiss(typedCtx);
  const offSub = ctx.subscribe(() => ctrl.syncDisabledDismiss(typedCtx));
  const offCommit = ctx.onCommit?.(() => ctrl.syncDisabledDismiss(typedCtx));
  return () => {
    offSub();
    offCommit?.();
  };
}

/** Binds the trigger element (`button` slot) for anchor tracking and focus return. */
export function bindSelectButton<
  Options extends SelectBindOptions,
  State extends SelectBindState,
  Api extends SelectBindApi,
>(
  buttonEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>;
  const ctrl = controllerFor(typedCtx);
  ctrl.triggerEl = buttonEl;
  ctrl.syncFocus(typedCtx);
  if (!buttonEl.isConnected) {
    queueMicrotask(() => ctrl.syncFocus(typedCtx));
  }
  const offSub = ctx.subscribe(() => ctrl.syncFocus(typedCtx));
  const offCommit = ctx.onCommit?.(() => ctrl.syncFocus(typedCtx));
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.triggerEl === buttonEl) {
      ctrl.triggerEl = null;
    }
  };
}

/** Binds the floating panel (`content` slot) for positioning and dismissal. */
export function bindSelectContent<
  Options extends SelectBindOptions,
  State extends SelectBindState,
  Api extends SelectBindApi,
>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>;
  const ctrl = controllerFor(typedCtx);
  ctrl.panelEl = panelEl;
  ctrl.syncPosition(typedCtx);
  if (!panelEl.isConnected) {
    queueMicrotask(() => ctrl.syncPosition(typedCtx));
  }
  const offSub = ctx.subscribe(() => ctrl.syncPosition(typedCtx));
  const offCommit = ctx.onCommit?.(() => ctrl.syncPosition(typedCtx));
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.panelEl === panelEl) {
      ctrl.panelEl = null;
      ctrl.panelBinding.dispose();
    }
  };
}

/** Binds the optional search field (`input` slot) so it receives focus when opened. */
export function bindSelectInput<
  Options extends SelectBindOptions,
  State extends SelectBindState,
  Api extends SelectBindApi,
>(
  inputEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<SelectBindOptions, SelectBindState, SelectBindApi>;
  const ctrl = controllerFor(typedCtx);
  ctrl.searchEl = inputEl as HTMLInputElement;
  ctrl.syncFocus(typedCtx);
  if (!inputEl.isConnected) {
    queueMicrotask(() => ctrl.syncFocus(typedCtx));
  }
  const offSub = ctx.subscribe(() => ctrl.syncFocus(typedCtx));
  const offCommit = ctx.onCommit?.(() => ctrl.syncFocus(typedCtx));
  return () => {
    offSub();
    offCommit?.();
    if (ctrl.searchEl === inputEl) {
      ctrl.searchEl = null;
    }
  };
}
