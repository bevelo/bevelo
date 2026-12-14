// A drawer, on the headless kernel: the dialog family's panel plus a side, an
// inline size and a drag toward the drawer's own edge.
//
// The family's half — the open value, the reasons, the panel/title/description
// attributes — is ./dialog-family.
// What this file adds is the drawer's own policy:
//
// - `data-side` and `data-size` on the panel, and the inline width/height the
//   size means. The size is a number from the host, not a design token, so it is
//   written inline; 0 leaves the dimension to the stylesheet.
// - the swipe. A pointer drag toward the drawer's own edge moves the panel with
//   the pointer and, on release, dismisses it. The gesture is recognised by
//   @bevelo/dnd's recogniser, which owns "how far is far enough" for a swipe and
//   how a release's velocity is measured; this file feeds it pointer samples
//   taken from `event.timeStamp`, so no clock is read here and a replay decides
//   the same way.
// - the follow transform. It is *rendered*, not written: `state.dragOffset` is
//   the pointer's travel toward the edge (clamped at 0), and the panel's `style`
//   attribute carries the translate. A DOM write would be the adapter's; a
//   rendered attribute is the kernel's, and it keeps the transform and the size
//   in one place.
//
// The dismissal itself is not a second close path: it goes through the family's
// `dismiss`, so `dismissible` is respected, the machine moves once and
// `onOpenChange(false, "swipe")` is reported once, like Escape and an outside
// press. "swipe" is the reason this component adds to the family's vocabulary;
// PrimitiveDrawerDismissReason is the widened type a host sees.
//
// Reduced motion removes only the following — the panel does not chase the
// pointer — and keeps the decision on release: the gesture is still recognised,
// so a swipe past the threshold still dismisses. A drawer with
// `swipeToDismiss: false`, or one that is not `dismissible`, ignores the drag
// entirely.
//
// What stays with the adapter, because the kernel has no element:
// the layer (inert page, scroll lock), the focus trap and hand-back, the
// dismissals, the presence observer, the portal, the pointer capture and the
// initial/restored focus. The drawer's `handle` part is a real button: a tab
// stop and a place to start the drag, whose press does not close the drawer.
//
// @stable

import { createGestureRecognizer } from "@bevelo/dnd/gestures";
import type { GestureRecognizer } from "@bevelo/dnd/gestures";
import { axisOf } from "../foundation/popups";
import type { ResolvedSnapPoint, SnapPoint } from "../foundation/popups/drawer-snap";
import { bindDialogBackdrop, bindDialogRoot } from "../bindings/dialog-behavior";
import type { DrawerSheet } from "../bindings/drawer-sheet";
import type { DrawerEngineContext } from "../bindings/drawer-engine";
import type { ChangeDetails } from "../kernel/details";
import { createDismissAttempt } from "../kernel/details";
import { inputPointer } from "../kernel/input";
import type { InputPointer } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { PrimitiveApiContext, PrimitiveBoundContext } from "../primitive";
import type { DialogFamilyApi } from "./dialog-family";
import { bindDrawerRoot, bindPanelCapture, readReducedMotion } from "../bindings/dialog-behavior";
import {
  createDialogFamilyApi,
  dialogFamilySlots,
  dialogPanelAttrs,
} from "./dialog-family";
import type { DialogFamilyOptions, DialogFamilyReason, DialogFamilyState } from "./dialog-family";
import type { AttrValue } from "../description";

/** The edges a drawer can be anchored to. */
export type PrimitiveDrawerSide = "top" | "right" | "bottom" | "left";

/** Why a drawer opened or closed: the dialog family's reasons, plus a swipe, a press on its trigger and the trigger's shortcut. */
export type PrimitiveDrawerDismissReason = DialogFamilyReason | "swipe" | "trigger-press" | "shortcut";
type PrimitiveDrawerExtraDismissReason = "swipe" | "trigger-press" | "shortcut";

/** An element a drawer drives, and the keyframes it follows from the first value to the last. */
export interface DrawerOutletEntry {
  readonly element: HTMLElement;
  readonly keyframes: Readonly<Record<string, readonly number[]>>;
}

/** Why a snap point was settled on: a swipe, the handle, its keys, a resize, or the host. */
export type PrimitiveDrawerSnapReason = "swipe" | "handle-press" | "handle-key" | "content-resize" | "imperative";

export type PrimitiveDrawerOptions = DialogFamilyOptions<PrimitiveDrawerExtraDismissReason> & {
  /** The element that opened the drawer: it takes focus back when nothing else had it. */
  trigger?: () => HTMLElement | null | undefined;
  /**
   * The engine of sheet mode, `drawerSheet` from `bindings/drawer-sheet`. Left
   * out, the drawer is the plain drawer: its own pointer, transform and size.
   */
  sheet?: DrawerSheet;
  /** Sheet mode: the places the panel rests on. Defaults to the panel's own size. */
  snapPoints?: readonly SnapPoint[];
  /** The place a drawer opens on. Defaults to the first of `snapPoints`. */
  defaultSnapPoint?: SnapPoint;
  /** The place a host controls. A change settles the panel on it. */
  snapPoint?: SnapPoint | null;
  /** The place at or below which the drawer is interactive: not modal, and the page takes presses. */
  modalAbove?: SnapPoint;
  /** Whether a pull away from closing grows the drawer before its content scrolls. */
  expandOnScroll?: boolean;
  /**
   * The drag driver. `"auto"` picks `"scroll-snap"` on a coarse touch screen, on
   * the bottom side, without `modalAbove` and with `expandOnScroll` left on.
   * `"scroll-snap"` on another side uses the pointer.
   */
  driver?: "auto" | "pointer" | "scroll-snap";
  /** Whether the document's theme color darkens while the drawer is open. */
  themeColor?: boolean;
  /** Reports every settle on a different place, with the reason. */
  onSnapPointChange?: (point: SnapPoint, details: ChangeDetails<PrimitiveDrawerSnapReason>) => void;
  /** Reports a dismissal the drawer refused, with its reason. */
  onDismissAttempt?: (details: { readonly reason: PrimitiveDrawerDismissReason; readonly source: unknown }) => void;
  /** The outlets the drawer drives, as the adapter currently holds them. */
  outlets?: () => readonly DrawerOutletEntry[];
  /** The viewport edge the drawer is anchored to. */
  side?: PrimitiveDrawerSide;
  /** Length in px; 0 leaves it to the stylesheet. */
  size?: number;
  /** Whether a drag toward the anchored edge may dismiss the drawer. */
  swipeToDismiss?: boolean;
  /** The grabber's accessible name; rendered only while swiping is allowed. */
  handleLabel?: string;
  /** The close button's accessible name. */
  closeLabel?: string;
  /** How far, in px, a release must have travelled toward the edge to dismiss. */
  dismissThreshold?: number;
  /** The reduced-motion answer; omitted, the adapter supplies the platform's. */
  reducedMotion?: boolean;
};

export type PrimitiveDrawerState = DialogFamilyState & {
  /** How far the panel is dragged toward its edge, px. 0 at rest. */
  dragOffset: number;
  /** Sheet mode: the resolved places, ascending. */
  points: readonly ResolvedSnapPoint[];
  /** Sheet mode: the index of the place the panel rests on, or -1 before it is measured. */
  resting: number;
  /** Sheet mode: that place's id, which is what `data-snap-point` shows. */
  restingId: string;
  /** Sheet mode: a finger owns the panel. */
  dragging: boolean;
  /** Sheet mode: the panel rests at or below `modalAbove`. */
  interactive: boolean;
  /** Sheet mode: this drawer is the one on top of another open drawer. */
  nested: boolean;
  /** Sheet mode: a drawer opened on top of this one is open. */
  nestedOpen: boolean;
  /** Sheet mode: how many open drawers sit above this one. */
  stack: number;
  /** Sheet mode: the place a controller chose while the drawer was closed, for its next open. */
  pendingSnap: SnapPoint | undefined;
  /** Sheet mode: the driver the panel is moved by. */
  driver: "pointer" | "scroll-snap";
};

export type PrimitiveDrawerApi = DialogFamilyApi<PrimitiveDrawerExtraDismissReason> & {
  /** Sheet mode: writes the state the engine reports. */
  setSheet(patch: Partial<PrimitiveDrawerState>): void;
  /** Sheet mode: the place a controller chose while closed, if any. */
  pendingSnap(): SnapPoint | undefined;
  clearPendingSnap(): void;
  /** Sheet mode: moves an open drawer to a place, or sets the place its next open starts on. */
  snapTo(point: SnapPoint): void;
  /** Sheet mode: the place the drawer is on, or the one it opens on. */
  snapPointNow(): SnapPoint | undefined;
  /** Sheet mode: whether the drawer is modal right now. */
  modalNow(): boolean;
  /** Sheet mode: the element the layer promotes to the top layer, the viewport. */
  layerHost(panel: HTMLElement): HTMLElement | null;
  /** Sheet mode: animates an element's exit; undefined leaves the exit to the stylesheet. */
  exitMotion(element: HTMLElement, done: () => void): (() => void) | undefined;
  /** Root listeners, as the primitive feeds them. */
  pointerDown(event: unknown): void;
  pointerMove(event: unknown): void;
  pointerUp(event: unknown): void;
  pointerCancel(event: unknown): void;
};

/**
 * Velocity, in px/ms, at which a release counts as a fling: fast enough to close
 * without having travelled the distance threshold. It is the recogniser's own
 * `swipeVelocity`, passed to it so the two decisions read the same number.
 */
const FLING_VELOCITY = 0.5;

/** Distance in px a release has to travel toward the edge before it dismisses. */
const DEFAULT_DISMISS_THRESHOLD = 96;

/** The one gesture in flight. Only the pointer that started it owns it. */
interface DragState {
  readonly pointerId: number;
  /** The side at pointerdown: a prop change mid-gesture must not move the goal. */
  readonly side: PrimitiveDrawerSide;
  readonly startX: number;
  readonly startY: number;
  x: number;
  y: number;
}

/** Which way along the axis points at the drawer's edge: right/down are positive. */
function edgeSign(side: PrimitiveDrawerSide): 1 | -1 {
  return side === "left" || side === "top" ? -1 : 1;
}

/** How far the pointer has travelled toward the edge. Negative means away. */
function travelOf(drag: DragState): number {
  const along = axisOf(drag.side) === "x" ? drag.x - drag.startX : drag.y - drag.startY;
  return edgeSign(drag.side) * along;
}

/** The inline transform the panel shows for an offset of `offset` px. */
function transformOf(side: PrimitiveDrawerSide, offset: number): string {
  const signed = edgeSign(side) * offset;
  return axisOf(side) === "x"
    ? `translate(${signed}px, 0px)`
    : `translate(0px, ${signed}px)`;
}

/**
 * The panel's inline style: the size's dimension, the follow transform and,
 * while a swipe may dismiss it, a touch-action that leaves the swipe's axis to
 * the drawer, so the browser does not take a touch drag as a pan and cancel it.
 */
function panelStyle(
  side: PrimitiveDrawerSide,
  size: number,
  offset: number,
  swipeable: boolean,
): string | undefined {
  const horizontal = side === "left" || side === "right";
  const declarations: string[] = [];
  if (swipeable) {
    declarations.push(`touch-action: ${horizontal ? "pan-y" : "pan-x"}`);
  }
  if (size > 0) {
    declarations.push(`${horizontal ? "width" : "height"}: ${size}px`);
  }
  if (offset > 0) {
    declarations.push(`transform: ${transformOf(side, offset)}`);
  }
  return declarations.length === 0 ? undefined : declarations.join("; ");
}

/**
 * The panel's inline style in sheet mode: the size only. The position, the
 * translate and the touch action are the engine's, written on the element.
 */
function sheetPanelStyle(side: PrimitiveDrawerSide, size: number): string | undefined {
  if (size <= 0) {
    return undefined;
  }
  const horizontal = side === "left" || side === "right";
  return `${horizontal ? "width" : "height"}: ${size}px`;
}

/** The engine's view of a bound drawer. The emit is typed by the option names, which the engine passes through. */
function engineContextOf(
  ctx: PrimitiveBoundContext<PrimitiveDrawerOptions, PrimitiveDrawerState, PrimitiveDrawerApi>,
): DrawerEngineContext {
  const emit = ctx.emit as unknown as (name: string, ...args: unknown[]) => void;
  return {
    key: ctx.api,
    api: {
      isOpen: () => ctx.api.isOpen(),
      dismiss: (reason) => ctx.api.dismiss(reason as PrimitiveDrawerDismissReason),
      setSheet: (patch) => ctx.api.setSheet(patch as Partial<PrimitiveDrawerState>),
      pendingSnap: () => ctx.api.pendingSnap(),
      clearPendingSnap: () => ctx.api.clearPendingSnap(),
    },
    options: () => ctx.options(),
    get: () => ctx.get(),
    emit: (name, ...args) => emit(name, ...args),
  };
}

/**
 * Binds the sheet's panel: the dialog's layer and focus, and the engine's drag,
 * handle and motion. The sync at bind runs the opening settle of a panel that
 * mounts open.
 */
function bindDrawerSheetRoot(
  sheet: DrawerSheet,
  element: HTMLElement,
  ctx: PrimitiveBoundContext<PrimitiveDrawerOptions, PrimitiveDrawerState, PrimitiveDrawerApi>,
): () => void {
  const engineCtx = engineContextOf(ctx);
  const offRoot = bindDialogRoot(element, ctx);
  const offPanel = sheet.bindPanel(element, engineCtx);
  const offCommit = ctx.onCommit?.(() => sheet.sync(engineCtx));
  sheet.sync(engineCtx);
  return () => {
    offCommit?.();
    offPanel();
    offRoot();
  };
}

export const drawerPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveDrawerOptions,
  PrimitiveDrawerState,
  PrimitiveDrawerApi
>({
  name: "drawer",
  defaults: {
    defaultOpen: false,
    modal: true,
    dismissible: true,
    initialFocus: "first",
    label: "Drawer",
    id: "",
    idSeed: "",
    description: "",
    children: [],
    side: "bottom",
    size: 0,
    swipeToDismiss: true,
    handleLabel: "Drag to close",
    closeLabel: "Close",
    expandOnScroll: true,
    driver: "auto",
    themeColor: false,
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    modal: "boolean",
    dismissible: "boolean",
    initialFocus: "string",
    label: "string",
    id: "string",
    idSeed: "value",
    description: "string",
    children: "value",
    onOpenChange: "callback",
    side: "string",
    size: "number",
    swipeToDismiss: "boolean",
    handleLabel: "string",
    closeLabel: "string",
    dismissThreshold: "number",
    reducedMotion: "boolean",
    trigger: "value",
    sheet: "value",
    snapPoints: "value",
    defaultSnapPoint: "value",
    snapPoint: "value",
    modalAbove: "value",
    expandOnScroll: "boolean",
    driver: "string",
    themeColor: "boolean",
    onSnapPointChange: "callback",
    onDismissAttempt: "callback",
    outlets: "value",
  },
  controlled: ["open"],
  state: (options) => ({
    open: options.open ?? options.defaultOpen === true,
    phase: "idle",
    backdropPhase: "idle",
    dragOffset: 0,
    points: [],
    resting: -1,
    restingId: "",
    dragging: false,
    interactive: false,
    nested: false,
    nestedOpen: false,
    stack: 0,
    pendingSnap: undefined,
    driver: "pointer",
  }),
  sync: (_options, state) => {
    // A close during a drag (Escape, the close button) leaves no follow behind:
    // the next open must not start translated.
    if (!state.open && state.dragOffset !== 0) {
      return { dragOffset: 0 };
    }
    if (!state.open && state.dragging) {
      return { dragging: false };
    }
    return undefined;
  },
  api: (context) => createDrawerApi(context),
  slots: (state, options) => {
    const size = Number.isFinite(options.size) ? Math.max(0, options.size ?? 0) : 0;
    const swipeable = options.swipeToDismiss !== false && options.dismissible !== false;
    const sheet = options.sheet;
    const style = sheet
      ? sheetPanelStyle(options.side ?? "bottom", size)
      : panelStyle(options.side ?? "bottom", size, state.dragOffset, swipeable);
    const family = dialogFamilySlots<
      PrimitiveDrawerOptions,
      PrimitiveDrawerState,
      PrimitiveDrawerApi,
      PrimitiveDrawerDismissReason
    >("drawer", options, state);
    return {
      ...family,
      // The sheet's backdrop follows the drawer's dim through the engine. It stays
      // rendered while the drawer is interactive, since it dims on the way up.
      ...(sheet
        ? {
            backdrop: {
              ...family["backdrop"]!,
              attrs: (): Record<string, AttrValue> => ({
                ...(family["backdrop"]!.attrs as () => Record<string, AttrValue>)(),
                ...(state.interactive ? { style: "pointer-events: none" } : {}),
              }),
              bind: (element: HTMLElement, ctx: PrimitiveBoundContext<PrimitiveDrawerOptions, PrimitiveDrawerState, PrimitiveDrawerApi>) => {
                const offDialog = bindDialogBackdrop(element, ctx);
                const offEngine = sheet.bindBackdrop(element, engineContextOf(ctx));
                return () => {
                  offEngine();
                  offDialog?.();
                };
              },
            },
          }
        : {}),
      ...(sheet
        ? {
            viewport: {
              tag: "div",
              portal: true,
              attrs: (): Record<string, AttrValue> => ({ "data-slot": "drawer-viewport" }),
              bind: (element: HTMLElement, ctx: PrimitiveBoundContext<PrimitiveDrawerOptions, PrimitiveDrawerState, PrimitiveDrawerApi>) =>
                sheet.bindViewport(element, engineContextOf(ctx)),
            },
          }
        : {}),
      // The panel is the root: the element the adapter already holds. No
      // `data-part` marker — "panel" is base.css's name for the command
      // palette's own dialog root, and marking every drawer with it would
      // restyle all of them.
      root: {
        tag: "div",
        role: "dialog",
        portal: true,
        selects: (current, opts) => [
          current.open,
          current.phase,
          current.dragOffset,
          current.points.length,
          current.resting,
          current.restingId,
          current.dragging,
          current.interactive,
          current.nested,
          current.nestedOpen,
          current.stack,
          current.driver,
          opts.side,
          opts.size,
          opts.modal,
          opts.dismissible,
          opts.swipeToDismiss,
          opts.initialFocus,
          opts.label,
          opts.description,
          opts.id,
          opts.reducedMotion,
        ],
        state: (current) => ({
          open: current.open,
          state: current.open ? "open" : "closed",
          phase: current.phase,
          side: options.side ?? "bottom",
          size,
          dragging: current.dragging || current.dragOffset > 0,
          interactive: current.interactive,
          dragOffset: current.dragOffset,
        }),
        attrs: (current): Record<string, AttrValue> => {
          const base = dialogPanelAttrs("drawer", options, current);
          if (!sheet) {
            return {
              ...base,
              "data-side": options.side ?? "bottom",
              "data-size": size,
              "data-dragging": current.dragOffset > 0 ? "" : undefined,
              style,
            };
          }
          const last = current.points.length - 1;
          const modal = options.modal === true && !current.interactive;
          return {
            ...base,
            "aria-modal": modal ? "true" : undefined,
            "data-side": options.side ?? "bottom",
            "data-size": size,
            "data-driver": current.driver,
            "data-snap-point": current.restingId === "" ? undefined : current.restingId,
            "data-expanded": current.resting >= 0 && current.resting === last ? "" : undefined,
            "data-interactive": current.interactive ? "" : undefined,
            "data-nested": current.nested ? "" : undefined,
            "data-nested-open": current.nestedOpen ? "" : undefined,
            "data-dragging": current.dragging ? "" : undefined,
            style,
          };
        },
        on: (_current, _options, ctx) => ({
          pointerdown: (event) => ctx.api.pointerDown(event),
          pointermove: (event) => ctx.api.pointerMove(event),
          pointerup: (event) => ctx.api.pointerUp(event),
          pointercancel: (event) => ctx.api.pointerCancel(event),
        }),
        bind: (element: HTMLElement, ctx: PrimitiveBoundContext<PrimitiveDrawerOptions, PrimitiveDrawerState, PrimitiveDrawerApi>) =>
          sheet ? bindDrawerSheetRoot(sheet, element, ctx) : bindDrawerRoot(element, ctx),
      },
      // The grabber: the pointer's affordance for the swipe, so it exists only
      // while swiping is allowed. A real button in the tab order; a press on it
      // is not a request to close, which stays with the close button, Escape
      // and the swipe itself.
      handle: {
        tag: "button",
        when: () => sheet !== undefined || options.swipeToDismiss !== false,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "data-part": "handle",
          "data-slot": "drawer-handle",
          "aria-label": options.handleLabel ?? "Drag to close",
        }),
        // In sheet mode the engine's panel listeners handle the handle's press and keys.
        ...(sheet ? {} : { bind: bindPanelCapture }),
      },
      // The visible way out, which works even when Escape and outside presses are
      // deferred: a close request, not a dismissal.
      close: {
        tag: "button",
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "data-part": "close",
          "data-slot": "drawer-close",
          "aria-label": options.closeLabel ?? "Close",
        }),
        on: (_current, _options, ctx) => ({
          click: () => ctx.api.closeWith("close-press"),
        }),
      },
    };
  },
  agent: {
    actions: {
      open: {},
      close: {},
      toggle: {},
    },
  },
});

/** The gesture half of the api: one recogniser, one gesture at a time. */
function createDrawerApi(
  context: PrimitiveApiContext<PrimitiveDrawerOptions, PrimitiveDrawerState>,
): PrimitiveDrawerApi {
  const family = createDialogFamilyApi<
    PrimitiveDrawerOptions,
    PrimitiveDrawerState,
    PrimitiveDrawerExtraDismissReason
  >(context, (open, reason) => context.emit("onOpenChange", open, reason));

  // The recogniser stores no clock and no timer: samples carry their own time,
  // so a test decides what "long" and "fast" mean by choosing timestamps.
  const recognizer: GestureRecognizer = createGestureRecognizer({
    swipeVelocity: FLING_VELOCITY,
  });
  let drag: DragState | undefined;

  const threshold = (): number => {
    const requested = context.options().dismissThreshold;
    return Number.isFinite(requested) ? Math.max(0, requested ?? DEFAULT_DISMISS_THRESHOLD) : DEFAULT_DISMISS_THRESHOLD;
  };

  /** Feeds one sample to the recogniser, with the host's timestamp. */
  const feed = (
    type: "down" | "move" | "up" | "cancel",
    event: InputPointer,
    pointers: number,
  ): void => {
    recognizer.handle({
      type,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      pointers,
    });
  };

  const pointerDown = (input: unknown): void => {
    // In sheet mode the engine's own listeners drive the gesture.
    if (isSheetMode(context)) {
      return;
    }
    const event = inputPointer(input);
    if (event === undefined) {
      return;
    }
    // One gesture at a time: a second finger is ignored rather than joined, and
    // a right-click or a non-primary pointer never drags a panel.
    if (drag !== undefined || event.isPrimary === false) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    const current = context.options();
    if (current.swipeToDismiss === false || current.dismissible === false || !family.isOpen()) {
      return;
    }
    drag = {
      pointerId: event.pointerId,
      side: current.side ?? "bottom",
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
    };
    // A recogniser that reported on the previous press has reset itself when the
    // last pointer lifted; this is belt and braces for an interrupted gesture.
    recognizer.reset();
    feed("down", event, 1);
  };

  const pointerMove = (input: unknown): void => {
    if (isSheetMode(context)) {
      return;
    }
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    feed("move", event, 1);
    const reduced = context.options().reducedMotion ?? readReducedMotion();
    const offset = Math.max(0, travelOf(drag));
    // Reduced motion leaves the panel where it is: the gesture is still
    // recognised, so the release can still dismiss.
    context.set({ dragOffset: reduced ? 0 : offset });
  };

  const pointerUp = (input: unknown): void => {
    if (isSheetMode(context)) {
      return;
    }
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    const finished = drag;
    drag = undefined;
    const settled = recognizer.handle({
      type: "up",
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      pointers: 0,
    });
    recognizer.reset();
    context.set({ dragOffset: 0 });

    const axis = axisOf(finished.side);
    const sign = edgeSign(finished.side);
    const start = axis === "x" ? finished.startX : finished.startY;
    const end = axis === "x" ? event.clientX : event.clientY;
    const travel = sign * (end - start);
    const speed =
      settled === undefined
        ? 0
        : sign * (axis === "x" ? settled.velocity.x : settled.velocity.y);
    // "Above" is strict, matching the recogniser's own velocity comparison: a
    // release exactly at the number is a drag, not a fling.
    const flung = settled?.kind === "swipe" && speed > FLING_VELOCITY;

    if (travel <= 0) {
      // The other way: the panel never left its edge, so there is nothing to
      // dismiss and the release is not a gesture this component acts on.
      return;
    }
    if (flung || travel >= threshold()) {
      // Same path as Escape: one report, `dismissible` respected.
      family.dismiss("swipe");
    }
  };

  const pointerCancel = (input: unknown): void => {
    if (isSheetMode(context)) {
      return;
    }
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    drag = undefined;
    feed("cancel", event, 0);
    recognizer.reset();
    context.set({ dragOffset: 0 });
  };

  // A refused dismissal is reported in sheet mode. The family's dismiss is the
  // same call the other modes make, so nothing else changes.
  const dismiss = (reason: PrimitiveDrawerDismissReason): boolean => {
    if (isSheetMode(context) && context.options().dismissible === false) {
      const emit = context.emit as unknown as (name: string, ...args: unknown[]) => void;
      emit("onDismissAttempt", createDismissAttempt({ reason }));
      return false;
    }
    return family.dismiss(reason) === true;
  };
  // A refused Escape or outside press pushes the drawer toward closing and back.
  const refuse = function (this: object, reason: PrimitiveDrawerDismissReason): boolean {
    if (isSheetMode(context) && context.options().dismissible === false && (reason === "escape-key" || reason === "outside-press")) {
      context.options().sheet?.nudge(this);
    }
    return dismiss(reason);
  };

  const setSheet = (patch: Partial<PrimitiveDrawerState>): void => {
    context.set(patch);
  };

  const api: PrimitiveDrawerApi = {
    ...family,
    dismiss: refuse,
    setSheet,
    // The dialog binding calls these on the bound api, which is the object the
    // engine is keyed by; `this` is that object, not this literal.
    layerHost(panel: HTMLElement) {
      return context.options().sheet?.layerHost(panel) ?? null;
    },
    exitMotion(this: object, element, done) {
      return context.options().sheet?.exitMotion(this, element, done);
    },
    pendingSnap: () => context.get().pendingSnap,
    clearPendingSnap: () => {
      if (context.get().pendingSnap !== undefined) {
        context.set({ pendingSnap: undefined });
      }
    },
    snapTo: (point) => {
      if (context.options().sheet?.snapTo(api, point) !== true) {
        context.set({ pendingSnap: point });
      }
    },
    snapPointNow: () => {
      const state = context.get();
      const current = state.open && state.resting >= 0 ? state.points[state.resting] : undefined;
      if (current !== undefined) {
        return current.value;
      }
      const options = context.options();
      return state.pendingSnap ?? options.snapPoint ?? options.defaultSnapPoint ?? options.snapPoints?.[0];
    },
    modalNow: () => !isSheetMode(context) || !context.get().interactive,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
  };
  return api;
}

/** Whether the drawer runs in sheet mode: it was given the engine. */
function isSheetMode(context: PrimitiveApiContext<PrimitiveDrawerOptions, PrimitiveDrawerState>): boolean {
  return context.options().sheet !== undefined;
}
