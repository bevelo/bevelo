// Shared DOM behavior for anchored overlay primitives (`popover`, `tooltip`,
// and `hover-card`): anchored positioning (`resolvePlacement` + `createAnchoredPanel`),
// Escape/outside-press dismissal, presence phases, focus-on-open for interactive
// popovers, disabled veto reconciliation, and unmount cancellation.
//
// Internal module: not a public subpath.

import { resolvePlacement } from "../engines/placement-props";
import { resolveSource } from "../kernel/details";
import type { DismissAttemptDetails } from "../kernel/details";
import type { Alignment, LogicalSide, Placement, PopupPlacement, PositionAnchor, PositionOffset, PositionAnchorBox, PositionAnchorPoint, PositionAnchorReference, Rect, Side } from "../engines/positioning";
import type { LayerPhase } from "../layer";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import { createAnchoredPanel } from "./anchored-panel";
import type { AnchoredPanel, PopupFinalFocus, PopupInitialFocus } from "./anchored-panel";

interface PopupBindApi {
  isOpen(): boolean;
  setPhase(phase: LayerPhase): void;
  panelSettled?(open: boolean): void;
  close(details?: { readonly reason: "focus-out"; readonly event: Event }): void;
  reconcile?(): void;
  cancel?(): void;
  startedOpen?(): boolean;
}

interface PopupBindOptions extends PrimitiveOptions {
  modal?: boolean | "trap-focus" | undefined;
  /** When false, or false for the dismissal path, it is refused and reported through `onDismissAttempt`. Popover only. */
  dismissible?: boolean | { readonly escape?: boolean; readonly outsidePress?: boolean } | undefined;
  consumeOutsidePress?: "none" | "pointerdown" | "all" | undefined;
  onDismissAttempt?: ((details: DismissAttemptDetails<string>) => void) | undefined;
  /** What receives focus when the panel opens. Popover only; tooltips never take focus. */
  initialFocus?: PopupInitialFocus | undefined;
  /** Where focus goes when the panel closes while focus is inside it. */
  finalFocus?: PopupFinalFocus | undefined;
  /** Renders the panel where it is written, so it has no anchor to position against. Popover only. */
  inline?: boolean | undefined;
  /** A press toggles the panel, so an outside press closes it and the anchor's press is the host's. Tooltip only. */
  toggleable?: boolean | undefined;
  placement?: PopupPlacement | undefined;
  side?: Side | LogicalSide | undefined;
  align?: Alignment | undefined;
  offset?: PositionOffset | undefined;
  alignOffset?: PositionOffset | undefined;
  padding?: number | undefined;
  boundary?: (() => Rect | undefined) | undefined;
  anchor?: PositionAnchor | undefined;
  arrow?: (() => HTMLElement | undefined) | undefined;
  arrowPadding?: number | undefined;
}

interface PopupBehaviorConfig {
  readonly defaultPlacement: Placement;
  readonly defaultOffset: number;
  readonly focusOnOpen: boolean;
  readonly modalFromOptions: boolean;
  readonly dismissOnEscapeOnly: boolean;
  readonly ignoreAnchorOutsidePress: boolean;
  readonly reconcileOnCommit: boolean;
  readonly cancelOnDispose: boolean;
  /** Closes the panel when its anchor stops rendering. */
  readonly closeOnAnchorHidden: boolean;
  /** Closes a non-modal panel when focus leaves it. */
  readonly closeOnFocusOut: boolean;
}

interface PopupController {
  panelEl: HTMLElement | null;
  lastCtx: PrimitiveBoundContext<PopupBindOptions, unknown, PopupBindApi>;
  readonly binding: AnchoredPanel;
  sync(ctx: PrimitiveBoundContext<PopupBindOptions, unknown, PopupBindApi>): void;
  dispose(ctx: PrimitiveBoundContext<PopupBindOptions, unknown, PopupBindApi>): void;
}

const controllers = /* @__PURE__ */ new WeakMap<object, PopupController>();

function isAnchorBox(value: unknown): value is PositionAnchorBox {
  return typeof value === "object"
    && value !== null
    && typeof (value as { getBoundingClientRect?: unknown }).getBoundingClientRect === "function";
}

function isAnchorReference(value: unknown): value is PositionAnchorReference {
  return typeof value === "object"
    && value !== null
    && "current" in value
    && typeof (value as { getBoundingClientRect?: unknown }).getBoundingClientRect !== "function";
}

function isPointAnchor(value: unknown): value is PositionAnchorPoint {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as PositionAnchorPoint & Partial<PositionAnchorBox> & { readonly nodeType?: unknown };
  return candidate.nodeType !== 1
    && typeof candidate.getBoundingClientRect !== "function"
    && typeof candidate.x === "number"
    && typeof candidate.y === "number";
}

function anchorValue(anchor: unknown): unknown {
  return typeof anchor === "function" ? (anchor as () => unknown)() : anchor;
}

function resolveAnchorElement(anchor: unknown, doc: Document | undefined): Element | undefined {
  const value = anchorValue(anchor);
  if (typeof value === "string") {
    return doc?.querySelector(value) ?? undefined;
  }
  const target = isAnchorReference(value) ? value.current : value;
  return target instanceof Element ? target : undefined;
}

function resolvePositioningAnchor(anchor: PositionAnchor | undefined): PositionAnchor | undefined {
  return typeof anchor === "string"
    || typeof anchor === "function"
    || anchor instanceof Element
    || isAnchorBox(anchor)
    || isAnchorReference(anchor)
    || isPointAnchor(anchor)
    ? anchor as PositionAnchor
    : undefined;
}

function dismissalAllowed(
  dismissible: boolean | { readonly escape?: boolean; readonly outsidePress?: boolean } | undefined,
  reason: string,
): boolean {
  if (dismissible === false) return false;
  if (typeof dismissible !== "object") return true;
  if (reason === "escape-key") return dismissible.escape !== false;
  if (reason === "outside-press") return dismissible.outsidePress !== false;
  return true;
}

function controllerFor(
  ctx: PrimitiveBoundContext<PopupBindOptions, unknown, PopupBindApi>,
  config: PopupBehaviorConfig,
): PopupController {
  const existing = controllers.get(ctx.api as unknown as object);
  if (existing !== undefined) {
    existing.lastCtx = ctx;
    return existing;
  }

  let controller!: PopupController;

  const binding = createAnchoredPanel({
    isOpen: () => controller.lastCtx.api.isOpen(),
    setPhase: (next) => controller.lastCtx.api.setPhase(next),
    panelSettled: (open) => controller.lastCtx.api.panelSettled?.(open),
    startedOpen: () => controller.lastCtx.api.startedOpen?.() ?? true,
    dismiss: (reason, event) => {
      const opts = controller.lastCtx.options();
      const toggleable = opts.toggleable === true;
      if (config.dismissOnEscapeOnly && reason !== "escape-key" && !toggleable) {
        return false;
      }
      if ((config.ignoreAnchorOutsidePress || toggleable) && reason === "outside-press") {
        const anchorEl = resolveAnchorElement(opts.anchor, controller.panelEl?.ownerDocument);
        if (anchorEl !== undefined && event.target instanceof Node && anchorEl.contains(event.target)) {
          return false;
        }
      }
      if (!dismissalAllowed(opts.dismissible, reason)) {
        // A refused Escape is still the popover's key: marking it handled stops
        // the document-level listener from delivering the same press again.
        if (reason === "escape-key" && event.cancelable) {
          event.preventDefault();
        }
        opts.onDismissAttempt?.({ reason, event, source: resolveSource(event) });
        return false;
      }
      controller.lastCtx.api.close();
      return true;
    },
    ...(config.closeOnAnchorHidden
      ? { anchorHidden: () => controller.lastCtx.api.close() }
      : {}),
    ...(config.closeOnFocusOut ? { focusOut: (event: Event) => controller.lastCtx.api.close({ reason: "focus-out", event }) } : {}),
  });

  controller = {
    panelEl: null,
    lastCtx: ctx,
    binding,
    sync(currentCtx) {
      controller.lastCtx = currentCtx;
      if (config.reconcileOnCommit) {
        currentCtx.api.reconcile?.();
      }
      const node = controller.panelEl;
      if (node === null || !node.isConnected) {
        return;
      }
      const opts = currentCtx.options();
      // An inline panel stays where it is written, so there is nothing to position against.
      const anchor = opts.inline === true ? undefined : resolvePositioningAnchor(opts.anchor);
      const resolved = resolvePlacement({
        placement: opts.placement,
        side: opts.side,
        align: opts.align,
        offset: opts.offset,
        alignOffset: opts.alignOffset,
        padding: opts.padding,
        boundary: opts.boundary,
        defaultPlacement: config.defaultPlacement,
        defaultOffset: config.defaultOffset,
      });
      binding.sync(node, {
        anchor,
        ...(config.modalFromOptions ? { modal: opts.modal } : {}),
        press: {
          consume: opts.modal === true ? "all" as const : opts.consumeOutsidePress ?? "none",
          shield: opts.modal === true,
        },
        ...(config.focusOnOpen ? { focusOnOpen: true, initialFocus: opts.initialFocus ?? "first", finalFocus: opts.finalFocus } : {}),
        ...(opts.inline === true ? { topLayer: false } : {}),
        placement: resolved.placement,
        offset: resolved.offset ?? config.defaultOffset,
        alignOffset: opts.alignOffset,
        padding: resolved.padding,
        boundary: resolved.boundary,
        arrow: opts.arrow,
        arrowPadding: opts.arrowPadding,
      });
    },
    dispose(currentCtx) {
      binding.dispose();
      if (config.cancelOnDispose) {
        currentCtx.api.cancel?.();
      }
    },
  };

  controllers.set(ctx.api as unknown as object, controller);
  return controller;
}

function bindPopupRoot<Options extends PopupBindOptions, State, Api extends PopupBindApi>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
  config: PopupBehaviorConfig,
): () => void {
  const typedCtx = ctx as unknown as PrimitiveBoundContext<PopupBindOptions, unknown, PopupBindApi>;
  const ctrl = controllerFor(typedCtx, config);
  ctrl.panelEl = panelEl;

  if (panelEl.isConnected) {
    ctrl.sync(typedCtx);
  }
  const stopCommit = ctx.onCommit?.(() => {
    ctrl.sync(typedCtx);
  });
  const stopState = ctx.subscribeFirst?.(() => {
    if (ctrl.panelEl === panelEl && panelEl.isConnected) ctrl.binding.advance();
  });

  return () => {
    stopCommit?.();
    stopState?.();
    if (ctrl.panelEl === panelEl) {
      ctrl.panelEl = null;
      ctrl.dispose(typedCtx);
    }
  };
}

const POPOVER_CONFIG: PopupBehaviorConfig = {
  defaultPlacement: "bottom",
  defaultOffset: 8,
  focusOnOpen: true,
  modalFromOptions: true,
  dismissOnEscapeOnly: false,
  ignoreAnchorOutsidePress: true,
  reconcileOnCommit: true,
  cancelOnDispose: true,
  closeOnAnchorHidden: true,
  closeOnFocusOut: true,
};

const TOOLTIP_CONFIG: PopupBehaviorConfig = {
  defaultPlacement: "top",
  defaultOffset: 4,
  focusOnOpen: false,
  modalFromOptions: false,
  dismissOnEscapeOnly: true,
  ignoreAnchorOutsidePress: false,
  reconcileOnCommit: false,
  cancelOnDispose: true,
  closeOnAnchorHidden: false,
  closeOnFocusOut: false,
};

const HOVER_CARD_CONFIG: PopupBehaviorConfig = {
  defaultPlacement: "bottom",
  defaultOffset: 8,
  focusOnOpen: false,
  modalFromOptions: false,
  dismissOnEscapeOnly: true,
  ignoreAnchorOutsidePress: false,
  reconcileOnCommit: false,
  cancelOnDispose: true,
  closeOnAnchorHidden: false,
  closeOnFocusOut: false,
};

/** Binds the `popover` root panel to Core's anchored-panel controller. */
export function bindPopoverRoot<Options extends PopupBindOptions, State, Api extends PopupBindApi>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  return bindPopupRoot(panelEl, ctx, POPOVER_CONFIG);
}

/** Binds the `tooltip` root panel to Core's anchored-panel controller. */
export function bindTooltipRoot<Options extends PopupBindOptions, State, Api extends PopupBindApi>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  return bindPopupRoot(panelEl, ctx, TOOLTIP_CONFIG);
}

/** Binds the `hover-card` root panel to Core's anchored-panel controller. */
export function bindHoverCardRoot<Options extends PopupBindOptions, State, Api extends PopupBindApi>(
  panelEl: HTMLElement,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  return bindPopupRoot(panelEl, ctx, HOVER_CARD_CONFIG);
}
