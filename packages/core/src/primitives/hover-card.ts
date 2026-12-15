// A hover card, on the headless kernel: the delay policy and the panel's markup
// contract, with no element of its own.
//
// It sits between the tooltip and the popover, and the differences are the
// whole design:
//
// - Versus the tooltip: it holds content (a description tree, or host nodes),
//   not a sentence, and it has no role of its own: it is a preview of what the
//   link leads to, read in place when keyboard focus moves into it, not a dialog
//   that interrupts. A `label` makes it a named group. The delays are longer for
//   the same reason the content is richer: a card that appeared in 400ms would
//   cover the page while the pointer was only passing.
// - Versus the popover: it never manages focus. A hover card is opened by a
//   pointer that cannot press anything and closed by that pointer leaving, so
//   moving focus into it would steal the user's place in the page; nothing is
//   inert for the same reason. Its only dismissal that is not the host's is
//   Escape, which returns the page to a known state without a gesture.
//
// The clock is ./tooltip's frozen schedule export, imported rather than copied,
// so a host implements one clock for both overlays.
//
// What it does not own, for the same reason the tooltip does not: the portal,
// the position binding, the presence observer and the Escape listener. The
// adapter does those on the element it renders and reports the phase back
// through api.setPhase().
//
// The card keeps its content while it fades: an exiting layer that emptied
// itself would animate an empty box. `state.showing` is that answer (open or
// exiting) for the adapter's children, and it is also what `hidden` reads.
//
// @stable

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { Alignment, LogicalSide, PopupPlacement, PositionAnchor, PositionOffset, Rect, Side } from "../engines/positioning";
import { bindHoverCardRoot } from "../bindings/popup-behavior";
import { delayOf, hoverAvailable, resolveSchedule } from "./tooltip-logic";
import { keepHiddenPanelsHidden } from "./tooltip";
import type {
  HoverPopupChangeDetails,
  PrimitiveTooltipPhase,
  Schedule,
  ScheduleHandle,
} from "./tooltip";

export type PrimitiveHoverCardOptions = {
  /** The host's value. A present value makes the card controlled. */
  open?: boolean;
  /** What is shown when the host does not control it. */
  defaultOpen?: boolean;
  /** How long show() waits before opening, in milliseconds. */
  openDelay?: number;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number;
  /** Accessible name for the card. */
  label?: string;
  /**
   * Host content, reserved so a composition root does not write it onto the
   * element. The kernel renders no children; the adapter places the host's nodes
   * inside the card while `showing` is true.
   */
  children?: unknown;
  /** Reported whenever the open value changes, whoever changed it, with why. */
  onOpenChange?: (open: boolean, details: HoverPopupChangeDetails) => void;
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Platform fact supplied by the adapter: whether this device can hover. */
  canHover?: () => boolean;
  /** Preferred side; the adapter's engine flips it when there is no room. */
  placement?: PopupPlacement;
  /** Side shorthand accepted alongside `placement`. */
  side?: Side | LogicalSide;
  /** Alignment shorthand accepted alongside `placement`. */
  align?: Alignment;
  /** Gap between the anchor and the card, in pixels. */
  offset?: PositionOffset;
  /** Cross-axis offset, in pixels. */
  alignOffset?: PositionOffset;
  /** Viewport edge inset passed to the positioning engine. */
  padding?: number;
  /** Custom overflow boundary passed to the positioning engine. */
  boundary?: () => Rect | undefined;
  /** The anchor element or probe. */
  anchor?: PositionAnchor;
  /** Probe returning the arrow element inside the card. */
  arrow?: () => HTMLElement | undefined;
  /** Edge padding around the arrow element, in pixels. */
  arrowPadding?: number;
};

export type PrimitiveHoverCardState = {
  open: boolean;
  phase: PrimitiveTooltipPhase;
};

/** The card's part state: `showing` is open-or-closing, derived on read. */
export type PrimitiveHoverCardPartState = {
  open: boolean;
  phase: PrimitiveTooltipPhase;
  /** Open, or closing: the card keeps its content while it fades. */
  showing: boolean;
  state: "open" | "closed";
};

export type PrimitiveHoverCardApi = {
  /** Opens after openDelay; a pending close is cancelled. */
  show(details?: HoverPopupChangeDetails): void;
  /** Closes after closeDelay; a pending open is cancelled. */
  hide(details?: HoverPopupChangeDetails): void;
  /**
   * Closes now, without a delay: the Escape dismissal the adapter binds, or
   * focus leaving. The reason defaults to "escape-key".
   */
  close(details?: HoverPopupChangeDetails): void;
  /** Whether the card is showing now, host value first. */
  isOpen(): boolean;
  /** Records the entry/exit phase the adapter's presence observer reports. */
  setPhase(phase: PrimitiveTooltipPhase): void;
  /** Calls off a pending delay. The adapter calls this when it unmounts. */
  cancel(): void;
};

/** The default delays, in milliseconds. */
export const HOVER_CARD_OPEN_DELAY = 300;
export const HOVER_CARD_CLOSE_DELAY = 150;

const IMPERATIVE: HoverPopupChangeDetails = { reason: "imperative" };
const ESCAPE: HoverPopupChangeDetails = { reason: "escape-key" };

export const hoverCardPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveHoverCardOptions,
  PrimitiveHoverCardState,
  PrimitiveHoverCardApi
>({
  name: "hover-card",
  defaults: {
    defaultOpen: false,
    openDelay: HOVER_CARD_OPEN_DELAY,
    closeDelay: HOVER_CARD_CLOSE_DELAY,
    label: "",
    children: [],
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    openDelay: "number",
    closeDelay: "number",
    label: "string",
    children: "value",
    onOpenChange: "callback",
    schedule: "value",
    canHover: "callback",
    placement: "string",
    side: "value",
    align: "value",
    offset: "value",
    alignOffset: "value",
    padding: "value",
    boundary: "value",
    anchor: "value",
    arrow: "callback",
    arrowPadding: "number",
  },
  controlled: ["open"],
  state: (options) => ({
    open: options.open ?? options.defaultOpen === true,
    phase: "idle",
  }),
  api: ({ get, set, options, emit }) => {
    // One pending delay at a time, exactly like the tooltip: show() replaces a
    // pending close and hide() replaces a pending open.
    let timer: ScheduleHandle | undefined;
    // A cancelled delay must not act even if a host clock runs it anyway.
    let generation = 0;

    const cancel = (): void => {
      generation += 1;
      timer?.cancel();
      timer = undefined;
    };

    const later = (run: () => void, delayMs: number | undefined): ScheduleHandle => {
      const mine = ++generation;
      return resolveSchedule(options().schedule)(() => {
        if (mine !== generation) {
          return;
        }
        run();
      }, delayOf(delayMs));
    };

    const isOpen = (): boolean => options().open ?? get().open;

    const open = (details: HoverPopupChangeDetails): void => {
      if (isOpen()) {
        return;
      }
      set({ open: true });
      emit("onOpenChange", true, details);
    };

    const shut = (details: HoverPopupChangeDetails): void => {
      if (!isOpen()) {
        return;
      }
      set({ open: false });
      emit("onOpenChange", false, details);
    };

    return {
      show(details = IMPERATIVE) {
        // A card opened by a hover needs a hover to leave by; on a coarse
        // pointer with no trackpad there is none, so a hover schedules nothing.
        // Keyboard focus is not a hover and opens on any device.
        if (details.reason !== "trigger-focus" && !hoverAvailable(options().canHover)) {
          return;
        }
        cancel();
        if (isOpen()) {
          return;
        }
        timer = later(() => {
          timer = undefined;
          open(details);
        }, options().openDelay);
      },
      hide(details = IMPERATIVE) {
        cancel();
        if (!isOpen()) {
          return;
        }
        timer = later(() => {
          timer = undefined;
          shut(details);
        }, options().closeDelay);
      },
      close(details = ESCAPE) {
        cancel();
        shut(details);
      },
      isOpen,
      setPhase(phase) {
        set({ phase });
      },
      cancel,
    };
  },
  slots: (state, options) => {
    const open = state.open;
    const phase = state.phase;
    const exiting = phase === "exiting";
    // Open or closing: the card keeps its content while it fades, because an
    // exiting layer that emptied itself would animate an empty box.
    const showing = open || exiting;
    const label = options.label ?? "";
    return {
      // The card is the panel and the panel is the root, so it keeps no
      // data-part marker: "panel" would also hand it the command palette's
      // [role=dialog][data-part=panel] layout rules. Its content is the host's
      // own nodes rather than a part the component names.
      root: {
        tag: "div",
        selects: (s, o) => [
          s.open,
          s.phase,
          o.label,
          o.placement,
          o.side,
          o.align,
          o.offset,
          o.alignOffset,
          o.padding,
          o.boundary,
          o.anchor,
          o.arrow,
          o.arrowPadding,
        ],
        state: (): PrimitiveHoverCardPartState => ({
          open,
          phase,
          showing,
          state: open ? "open" : "closed",
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: label === "" ? undefined : "group",
          "data-slot": "hover-card-content",
          "aria-label": label === "" ? undefined : label,
          "data-state": open ? "open" : "closed",
          "data-starting-style": phase === "entering" ? "" : undefined,
          "data-ending-style": exiting ? "" : undefined,
          inert: exiting ? "" : undefined,
          hidden: showing ? undefined : true,
        }),
        bind: (el, ctx) => {
          keepHiddenPanelsHidden(el);
          return bindHoverCardRoot(el, ctx);
        },
      },
    };
  },
  agent: {
    actions: {
      show: {},
      close: {},
    },
  },
});
