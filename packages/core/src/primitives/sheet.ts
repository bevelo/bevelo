// A sheet, on the headless kernel: the dialog family's panel plus detents, a
// finger that moves it, a rubber band and a scroll hand-off.
//
// The family's half — the open value, the reasons, the panel/title/description
// attributes — is ./dialog-family. The geometry is the popups foundation's:
// `resolveDetents`, `sheetDraggable`, `sheetExtent`,
// `decideSheetRelease`, `handoffScroll` and `largestDetent`. This file is the
// wiring between the two, and it owns exactly the sheet's own policy:
//
//   data-side       which edge it is attached to; the extent is a height for
//                   top/bottom and a width for left/right.
//   data-detent     the resting place's id ("0.5", "1", "content") at rest.
//   data-dragging   the gesture is live; the stylesheet turns the size
//                   transition off so the sheet follows the finger.
//   data-part=body  the body scroll region, the element a pull reads and the
//                   host's content lives in.
//
// What the kernel cannot do without an element, and therefore what
// the adapter supplies:
//
// - the measurements. `api.measure({ container, content })` is called by the
//   adapter once per open, with the viewport's extent along the sheet's axis and
//   the panel's own `scrollHeight` before any inline size exists. Resolving the
//   places is this module's job; reading the DOM is not.
// - the scroll body. `scrollBody(target)` is an adapter accessor that answers
//   "which element is the scroll region under this pointer, if any" — the same
//   shape `popoverPrimitive.anchor` uses. A pull over it scrolls the body before
//   the sheet moves.
// - the pointer capture, the layer, the focus trap and hand-back, the
//   dismissals, the presence observer and the portal. The adapter binds them and
//   calls `dismiss(reason)` when one fires.
//
// States and events. The state is the family's — "open" and "closed", exposed as
// data-state — plus the resting place and the live gesture.
// `onOpenChange(open, reason)` reports every request, `onDismiss(reason)` narrows
// that to the closes, and `onDetentChange(index, detent)` reports a settle on a
// different place than the gesture started from. "drag" is the reason a gesture
// adds to the family's vocabulary.
//
// @stable

import {
  DISMISS_DISTANCE,
  FLICK_VELOCITY,
  decideSheetRelease,
  dragTravel,
  handoffScroll,
  largestDetent,
  resolveDetents,
  sheetDraggable,
  sheetExtent,
} from "../foundation/popups";
import type { ResolvedDetent, SheetDetent, SheetDirection } from "../foundation/popups";
import { inputPointer, inputTarget } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { PrimitiveApiContext } from "../primitive";
import type { DialogFamilyApi } from "./dialog-family";
import {
  bindPanelCapture,
  bindSheetRoot,
  findSheetScrollBody,
  readSheetScroll,
  writeSheetScrollTop,
} from "../bindings/dialog-behavior";
import {
  createDialogFamilyApi,
  dialogFamilySlots,
  dialogPanelAttrs,
} from "./dialog-family";
import type { DialogFamilyOptions, DialogFamilyReason, DialogFamilyState } from "./dialog-family";
import type { AttrValue } from "../description";

/** Why a sheet closed: the dialog family's reasons, plus the one a drag adds. */
export type PrimitiveSheetDismissReason = DialogFamilyReason | "drag";
type PrimitiveSheetExtraDismissReason = "drag";

export type PrimitiveSheetOptions = DialogFamilyOptions<PrimitiveSheetExtraDismissReason> & {
  /** The edge the sheet comes from. Physical, like the foundation's. */
  side?: SheetDirection;
  /**
   * Where it can rest, as the foundation writes them: up to 1 is a fraction of
   * the axis, above it is px, and "content" is the sheet's own size.
   */
  detents?: readonly SheetDetent[];
  /** The index in `detents` the sheet opens on. */
  defaultDetent?: number;
  /** Reports the place it settled on, with the value the host wrote. */
  onDetentChange?: (index: number, detent: SheetDetent) => void;
  /** Travel, px past the lowest place, that a release has to cover. */
  dismissDistance?: number;
  /** Speed, px/ms, that turns a release into a flick. */
  flickVelocity?: number;
  /** Whether a pull away from closing grows the sheet before its body scrolls. */
  expandOnScroll?: boolean;
  /** The grabber's accessible name. */
  handleLabel?: string;
  /** The close button's accessible name. */
  closeLabel?: string;
  /** The reduced-motion answer; omitted, the adapter supplies the platform's. */
  reducedMotion?: boolean;
  /** Every close, with its reason, and nothing else: the narrowed report. */
  onDismiss?: (reason: PrimitiveSheetDismissReason) => void;
  /**
   * The adapter's scroll-body accessor: which element under this target is the
   * body region, if any. The kernel has no element, so the adapter answers.
   */
  scrollBody?: (target: unknown) => unknown;
  /** Adapter-owned reader for the scroll body's current overflow facts. */
  readScroll?: (body: unknown) => {
    readonly scrollTop: number;
    readonly scrollHeight: number;
    readonly clientHeight: number;
  } | undefined;
  /** Adapter-owned writer for the scroll body's vertical position. */
  writeScrollTop?: (body: unknown, value: number) => void;
};

export type PrimitiveSheetState = DialogFamilyState & {
  /** The places the last measure resolved, ascending. Empty before measuring. */
  detents: readonly ResolvedDetent[];
  /** The index of the resting place, or -1 when the list resolved to nothing. */
  resting: number;
  /** How much of the sheet shows, px along its axis. */
  extent: number;
  /** Whether a finger currently owns the extent. */
  dragging: boolean;
  /** Whether the places were measured for this open. */
  measured: boolean;
  /** The sheet's own measured size, kept for the length of one open. */
  content: number;
};

export type PrimitiveSheetApi = DialogFamilyApi<PrimitiveSheetExtraDismissReason> & {
  /**
   * Resolves the places against the adapter's measurements and puts the sheet
   * on the one it opens at. Called once per open, before any inline size.
   */
  measure(input: { container: number; content: number }): void;
  /** Root listeners, as the primitive feeds them. */
  pointerDown(event: unknown): void;
  pointerMove(event: unknown): void;
  pointerUp(event: unknown): void;
  pointerCancel(event: unknown): void;
  /** A press on the grabber: the same dismissal a drag makes. */
  handleClick(): void;
};

/** One gesture in flight. Only the pointer that started it owns it. */
interface DragState {
  readonly pointerId: number;
  /** The side at pointerdown: a prop change mid-gesture must not move the goal. */
  readonly side: SheetDirection;
  readonly startX: number;
  readonly startY: number;
  /** The extent when the finger landed: a drag can catch a settling sheet. */
  readonly from: number;
  /** The detent the gesture started on, or -1 when it was between places. */
  readonly origin: number;
  /** The scroll body the gesture began in, when it has room to scroll first. */
  readonly scroll: unknown;
  /** Travel, px toward the closing edge, at the latest sample. */
  travel: number;
  /** The latest sample's timestamp, for the release's velocity. */
  time: number;
  /** The last movement's speed, px/ms toward closing. */
  velocity: number;
}

const vertical = (side: SheetDirection): boolean => side === "bottom" || side === "top";

/** The inline extent: a height for a vertical sheet, a width for a side one. */
function extentStyle(side: SheetDirection, extent: number): string | undefined {
  return extent > 0 ? `${vertical(side) ? "height" : "width"}: ${extent}px` : undefined;
}

export const sheetPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveSheetOptions,
  PrimitiveSheetState,
  PrimitiveSheetApi
>({
  name: "sheet",
  defaults: {
    defaultOpen: false,
    modal: true,
    dismissible: true,
    initialFocus: "first",
    label: "Sheet",
    id: "",
    idSeed: "",
    description: "",
    children: [],
    side: "bottom",
    detents: ["content"],
    defaultDetent: 0,
    dismissDistance: DISMISS_DISTANCE,
    flickVelocity: FLICK_VELOCITY,
    expandOnScroll: true,
    handleLabel: "Drag to close",
    closeLabel: "Close",
    scrollBody: findSheetScrollBody,
    readScroll: readSheetScroll,
    writeScrollTop: writeSheetScrollTop,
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
    detents: "value",
    defaultDetent: "number",
    onDetentChange: "callback",
    dismissDistance: "number",
    flickVelocity: "number",
    expandOnScroll: "boolean",
    handleLabel: "string",
    closeLabel: "string",
    reducedMotion: "boolean",
    onDismiss: "callback",
    scrollBody: "callback",
    readScroll: "callback",
    writeScrollTop: "callback",
  },
  controlled: ["open"],
  state: (options) => ({
    open: options.open ?? options.defaultOpen === true,
    phase: "idle",
    backdropPhase: "idle",
    detents: [],
    resting: -1,
    extent: 0,
    dragging: false,
    measured: false,
    content: 0,
  }),
  sync: (_options, state) =>
    // A controlled close during a gesture must not leave the sheet looking
    // dragged forever; the extent is dropped when the exit settles.
    !state.open && state.dragging ? { dragging: false } : undefined,
  api: (context) => createSheetApi(context),
  slots: (state, options) => {
    const side = options.side ?? "bottom";
    // The count comes from the host's list until the places have been measured,
    // because the first render happens before the panel exists and the affordance
    // must not appear one patch late.
    const places = state.detents.length > 0 ? state.detents.length : (options.detents ?? []).length;
    const movable = places > 0 && (places > 1 || options.dismissible !== false);
    return {
      ...dialogFamilySlots<
        PrimitiveSheetOptions,
        PrimitiveSheetState,
        PrimitiveSheetApi,
        PrimitiveSheetDismissReason
      >("sheet", options, state),
      root: {
        tag: "div",
        role: "dialog",
        portal: true,
        selects: (current, opts) => [
          current.open,
          current.phase,
          current.dragging,
          current.extent,
          current.resting,
          current.measured,
          opts.side,
          opts.modal,
          opts.dismissible,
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
          side,
          detent: current.detents[current.resting]?.id,
          dragging: current.dragging,
          extent: current.extent,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          ...dialogPanelAttrs("sheet", options, current),
          "data-side": side,
          "data-detent": current.detents[current.resting]?.id,
          "data-dragging": current.dragging ? "" : undefined,
          style: extentStyle(side, current.extent),
        }),
        on: (_current, _options, ctx) => ({
          pointerdown: (event) => ctx.api.pointerDown(event),
          pointermove: (event) => ctx.api.pointerMove(event),
          pointerup: (event) => ctx.api.pointerUp(event),
          pointercancel: (event) => ctx.api.pointerCancel(event),
        }),
        bind: bindSheetRoot,
      },
      // The scroll region: the content slot and the host's children both live
      // inside it, so the element the hand-off reads is the element a pull
      // scrolls, whichever way the host's content arrived.
      body: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({ "data-part": "body" }),
      },
      // The grabber: the visible affordance of the drag. It exists while a drag
      // can do something — more than one place, or a way to close.
      handle: {
        tag: "button",
        when: () => movable,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          tabindex: -1,
          "data-part": "handle",
          "data-slot": "sheet-grabber",
          "aria-label": options.handleLabel ?? "Drag to close",
        }),
        on: (_current, _options, ctx) => ({
          click: () => ctx.api.handleClick(),
        }),
        bind: bindPanelCapture,
      },
      close: {
        tag: "button",
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "data-part": "close",
          "data-slot": "sheet-close",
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

/** The gesture and measurement half of the api. */
function createSheetApi(
  context: PrimitiveApiContext<PrimitiveSheetOptions, PrimitiveSheetState>,
): PrimitiveSheetApi {
  const family = createDialogFamilyApi<
    PrimitiveSheetOptions,
    PrimitiveSheetState,
    PrimitiveSheetExtraDismissReason
  >(context, (open, reason) => {
    context.emit("onOpenChange", open, reason);
    // Every close path reports once here: a dismissal, the component's own
    // button and an api call all arrive as one closed state with a reason.
    if (!open) {
      context.emit("onDismiss", reason);
    }
  });

  let drag: DragState | undefined;

  /** Whether a finger may move this sheet at all. */
  const draggable = (): boolean =>
    sheetDraggable(context.get().detents, context.options().dismissible !== false) &&
    family.isOpen();

  /**
   * Resolves the places and puts the sheet on the one it opens at.
   *
   * The content measurement happens before any inline size exists, because the
   * panel's scrollHeight while a height is set is the height, not the content's.
   * An unmeasurable panel (a server render, jsdom) is treated as the container,
   * which is the honest reading of "as big as the space" and keeps a fraction a
   * fraction.
   */
  const measure = (input: { container: number; content: number }): void => {
    const current = context.options();
    const state = context.get();
    const natural = input.content > 0 ? input.content : state.content;
    const content = natural > 0 ? natural : input.container;
    const detents = resolveDetents(current.detents ?? ["content"], {
      container: input.container,
      content,
    });
    const wanted = Math.max(0, Math.floor(current.defaultDetent ?? 0));
    const resting = detents.length === 0 ? -1 : Math.min(wanted, detents.length - 1);
    const extent = detents[resting]?.extent ?? 0;
    context.set({ detents, resting, extent, content, measured: true });
  };

  /** The scroll body's own overflow, which the hand-off reasons about. */
  const scrollInput = (body: unknown, delta: number, room: number) => {
    const facts = context.options().readScroll?.(body);
    if (facts === undefined) return undefined;
    return {
      scrollTop: facts.scrollTop,
      scrollHeight: facts.scrollHeight,
      clientHeight: facts.clientHeight,
      delta,
      room,
      expandOnScroll: context.options().expandOnScroll !== false,
    };
  };

  const pointerDown = (input: unknown): void => {
    const event = inputPointer(input);
    if (event === undefined || drag !== undefined) {
      return;
    }
    // One gesture at a time, and never a right-click or a secondary pointer.
    if (event.isPrimary === false) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    if (!draggable()) {
      return;
    }
    const state = context.get();
    const scroll = context.options().scrollBody?.(inputTarget(input));
    // The gesture starts from whatever the sheet is showing now, so a drag that
    // catches a settling sheet picks it up where the spring left it.
    drag = {
      pointerId: event.pointerId,
      side: context.options().side ?? "bottom",
      startX: event.clientX,
      startY: event.clientY,
      from: state.extent,
      origin: state.resting,
      scroll,
      travel: 0,
      time: event.timeStamp,
      velocity: 0,
    };
  };

  const pointerMove = (input: unknown): void => {
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    const total = dragTravel(drag.side, {
      x: event.clientX - drag.startX,
      y: event.clientY - drag.startY,
    });
    const delta = total - drag.travel;
    const elapsed = event.timeStamp - drag.time;
    const velocity = elapsed > 0 ? delta / elapsed : drag.velocity;
    drag = { ...drag, travel: total, time: event.timeStamp, velocity };
    if (delta === 0) {
      return;
    }
    const state = context.get();
    if (drag.scroll !== undefined) {
      // The body scrolls back to its top first; only the pull past that moves the
      // sheet. One event can be both, which is why the answer is a pair and not
      // one owner: scrollDelta goes to the body, extentDelta to the sheet.
      const largest = largestDetent(state.detents);
      const input = scrollInput(drag.scroll, delta, Math.max(0, largest - state.extent));
      if (input !== undefined) {
        const handoff = handoffScroll(input);
        if (handoff.scrollDelta !== 0) {
          const current = context.options().readScroll?.(drag.scroll);
          if (current !== undefined) {
            context.options().writeScrollTop?.(drag.scroll, current.scrollTop + handoff.scrollDelta);
          }
        }
        if (handoff.extentDelta !== 0) {
          context.set({ extent: Math.max(0, state.extent + handoff.extentDelta), dragging: true });
        }
      }
      return;
    }
    const extent = sheetExtent({
      detents: state.detents,
      from: drag.from,
      travel: total,
      dismissible: context.options().dismissible !== false,
    }).extent;
    context.set({ extent, dragging: true });
  };

  /** What letting go does: close, settle on a place, or return to the origin. */
  const finish = (velocity: number): void => {
    if (drag === undefined) {
      return;
    }
    const current = context.options();
    const state = context.get();
    const started = drag.origin;
    drag = undefined;
    const decision = decideSheetRelease({
      detents: state.detents,
      origin: started,
      extent: state.extent,
      velocity,
      dismissible: current.dismissible !== false,
      distance: current.dismissDistance ?? DISMISS_DISTANCE,
      flickVelocity: current.flickVelocity ?? FLICK_VELOCITY,
    });
    if (decision.action === "dismiss") {
      // The family's dismissal, not a second close path. The gesture is over, so
      // the follow marker goes even though the sheet is about to leave: an
      // exiting panel that still looks dragged never settles.
      context.set({ dragging: false });
      family.dismiss("drag");
      return;
    }
    context.set({ resting: decision.index, extent: decision.extent, dragging: false });
    const settled = state.detents[decision.index];
    if (decision.index !== started && settled !== undefined) {
      context.emit("onDetentChange", decision.index, settled.value);
    }
  };

  const pointerUp = (input: unknown): void => {
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    const total = dragTravel(drag.side, {
      x: event.clientX - drag.startX,
      y: event.clientY - drag.startY,
    });
    const elapsed = event.timeStamp - drag.time;
    const last = total - drag.travel;
    // Positive toward closing, like the travel it is measured from. A pointer
    // that lifted where it last moved has no movement of its own, so the release
    // keeps the speed of the sample before it.
    const velocity = elapsed > 0 && last !== 0 ? last / elapsed : drag.velocity;
    finish(velocity);
  };

  const pointerCancel = (input: unknown): void => {
    const event = inputPointer(input);
    if (event === undefined || drag === undefined) {
      return;
    }
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    // A cancelled gesture is not a release: the sheet returns to the place the
    // drag started from, and nothing is reported as a dismissal.
    const state = context.get();
    const started = drag.origin;
    drag = undefined;
    const resting = started >= 0 ? started : state.resting;
    const restingDetent = state.detents[resting] ?? state.detents[0];
    context.set({
      resting,
      extent: restingDetent?.extent ?? state.extent,
      dragging: false,
    });
  };

  const handleClick = (): void => {
    if (drag !== undefined) {
      return;
    }
    family.dismiss("drag");
  };

  return {
    ...family,
    measure,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
    handleClick,
    // The phase the adapter's presence observer reports decides when the inline
    // size can be dropped: once the exit has settled and the panel is hidden,
    // the next open has to measure the content it now has.
    setPhase(phase) {
      family.setPhase(phase);
      if (phase === "idle" && !family.isOpen()) {
        context.set({ measured: false, content: 0, extent: 0, dragging: false });
      }
    },
  };
}
