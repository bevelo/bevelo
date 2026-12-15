// A popover, on the headless kernel: the open value, the disabled veto and the
// panel's markup contract, with no element of its own.
//
// The split is the same one ./hover-card documents, and the popover needs more
// from the adapter than any other overlay, because none of it belongs in a
// DOM-free kernel:
//
// - The portal, the position binding and the presence observer are the adapter's.
//   The popover positions against an anchor the *host* owns and flips while it is
//   open; the kernel only says whether it should be showing and what phase the
//   adapter reported (`api.setPhase`), so `data-starting-style`,
//   `data-ending-style`, `inert` and the deferred `hidden` are still written from
//   one place.
// - Escape and outside presses are the adapter's too (platform's `bindDismissals`
//   needs the element), and so are the modal focus trap, the inert page, the
//   scroll lock and the focus hand-back. The adapter reports `close()` and the
//   primitive is the only writer of `open`.
// - The host keeps the trigger. A press on the anchor is not a dismissal: the
//   adapter asks `api.isOpen()` and leaves the press to the host's own handler,
//   because closing there would make the same click reopen the panel. That rule
//   is the reason this component has no trigger part at all.
//
// `disabled` is a veto, not a second trigger. It closes an open uncontrolled
// panel and refuses `open()`/`toggle()`, while `close()` always works so a panel
// can never get stuck. A controlled host still re-opens by value: the prop is the
// source of truth, and lifting the veto restores what the host asked for.
//
// A disabled panel created with `defaultOpen` starts closed and does not reopen
// by itself when the veto lifts: `defaultOpen` is an initial state, not an
// intention the primitive keeps retrying. A controlled `open` is different — it
// is the host's value, so it wins the moment the veto is gone.
//
// @stable

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { Alignment, LogicalSide, PopupPlacement, PositionAnchor, PositionOffset, Rect, Side } from "../engines/positioning";
import { bindPopoverRoot } from "../bindings/popup-behavior";
import type { PopupFinalFocus, PopupInitialFocus } from "../bindings/anchored-panel";
import { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "@bevelo/runtime";
import type { LayerPhase } from "@bevelo/runtime";
import { HOVER_CARD_CLOSE_DELAY, HOVER_CARD_OPEN_DELAY } from "./hover-card";
import { delayOf, hoverAvailable, resolveSchedule } from "./tooltip-logic";
import type { HoverPopupChangeDetails } from "./tooltip";
import type { Schedule, ScheduleHandle } from "./tooltip-logic";
import type { DismissAttemptDetails } from "../kernel/details";

/** Where the panel receives focus when it opens. */
export type PrimitivePopoverInitialFocus = PopupInitialFocus;

/** Where focus goes when the panel closes while focus is inside it. */
export type PrimitivePopoverFinalFocus = PopupFinalFocus;

export type PrimitivePopoverOutsidePressConsumption = "none" | "pointerdown" | "all";

export type PrimitivePopoverDismissible =
  | boolean
  | {
      /** Whether Escape may close the panel. Defaults to true. */
      readonly escape?: boolean;
      /** Whether an outside press may close the panel. Defaults to true. */
      readonly outsidePress?: boolean;
    };

export type PrimitivePopoverOptions = {
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** Refuses every open the primitive itself can perform. */
  disabled?: boolean;
  /** How long show() waits before opening, in milliseconds. */
  openDelay?: number;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number;
  /** The clock the hover delays run on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Platform fact supplied by the adapter: whether this device can hover. */
  canHover?: () => boolean;
  /**
   * When false, Escape and an outside press are refused and reported through
   * `onDismissAttempt`, and the panel stays open. The object form refuses one
   * dismissal path while leaving the other available.
   */
  dismissible?: PrimitivePopoverDismissible;
  /** How much of an outside press the panel keeps from the page. `true` modal implies `"all"`; other modes default to `"none"`. */
  consumeOutsidePress?: PrimitivePopoverOutsidePressConsumption;
  /** Reported when `dismissible` refused a dismissal. */
  onDismissAttempt?: (details: DismissAttemptDetails<string>) => void;
  /** What receives focus when the panel opens. */
  initialFocus?: PrimitivePopoverInitialFocus;
  /** Where focus goes when the panel closes while focus is inside it. */
  finalFocus?: PrimitivePopoverFinalFocus;
  /** Renders the panel where it is written: no portal and no positioning. */
  inline?: boolean;
  /** Claims `aria-modal`; `"trap-focus"` traps focus alone, and `true` also isolates the page in adapters. */
  modal?: boolean | "trap-focus";
  /** Preferred side; the adapter's engine flips it when there is no room. */
  placement?: PopupPlacement;
  /** Side shorthand accepted alongside `placement`. */
  side?: Side | LogicalSide;
  /** Alignment shorthand accepted alongside `placement`. */
  align?: Alignment;
  /** Gap between the anchor and the panel, in pixels. */
  offset?: PositionOffset;
  /** Cross-axis offset between the anchor and the panel, in pixels. */
  alignOffset?: PositionOffset;
  /** Viewport edge inset passed to the positioning engine. */
  padding?: number;
  /** Custom overflow boundary passed to the positioning engine. */
  boundary?: () => Rect | undefined;
  /** Accessible name for the panel. */
  label?: string;
  /** The anchor element or rectangle object; read again on every reposition. */
  anchor?: PositionAnchor;
  /** Probe returning the arrow element inside the panel. */
  arrow?: () => HTMLElement | undefined;
  /** Edge padding around the arrow element, in pixels. */
  arrowPadding?: number;
  /**
   * Host content, reserved so a composition root does not write it onto the
   * element. The kernel renders no children; the adapter places the host's nodes
   * in the panel.
   */
  children?: unknown;
  /** Reported whenever the open value changes, whoever changed it, with why when known. */
  onOpenChange?: (open: boolean, details?: HoverPopupChangeDetails) => void;
  /** Reports that the panel finished opening or closing, after any animation. */
  onOpenChangeComplete?: (open: boolean) => void;
};

export type PrimitivePopoverState = {
  open: boolean;
  /** The entry/exit phase the adapter's presence observer reports. */
  phase: LayerPhase;
};

/** The panel's part state: `showing` is open-or-closing. */
export type PrimitivePopoverPartState = {
  open: boolean;
  disabled: boolean;
  modal: boolean;
  phase: LayerPhase;
  /** Open, or closing: the panel keeps its element (and its exit) while it fades. */
  showing: boolean;
  state: "open" | "closed";
};

export type PrimitivePopoverApi = {
  /** Opens the panel, unless disabled. */
  open(): void;
  /** Closes the panel; always allowed, because a stuck panel is worse. */
  close(details?: HoverPopupChangeDetails): void;
  /** Flips the panel, unless disabled. */
  toggle(): void;
  /** Opens after openDelay; a pending close is cancelled. The hover entry point. */
  show(details?: HoverPopupChangeDetails): void;
  /** Closes after closeDelay; a pending open is cancelled. */
  hide(details?: HoverPopupChangeDetails): void;
  /** Calls off a pending delay. The adapter calls this when it unmounts. */
  cancel(): void;
  /** What is on screen right now: the disabled veto included. */
  isOpen(): boolean;
  /** Records the entry/exit phase the adapter's presence observer reports. */
  setPhase(phase: LayerPhase): void;
  /** Reports that the panel's entry or exit settled. */
  panelSettled(open: boolean): void;
  /** Whether the panel was open when it was created, rather than opened later. */
  startedOpen(): boolean;
  /**
   * Closes an open panel when the veto arrives, reporting it once. The adapter
   * calls it after every commit; a DOM-free kernel cannot run it itself (the
   * sync hook may write state but cannot report).
   */
  reconcile(): void;
};

const IMPERATIVE: HoverPopupChangeDetails = { reason: "imperative" };

export const popoverPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitivePopoverOptions,
  PrimitivePopoverState,
  PrimitivePopoverApi
>({
  name: "popover",
  defaults: {
    defaultOpen: false,
    disabled: false,
    modal: false,
    offset: 8,
    openDelay: HOVER_CARD_OPEN_DELAY,
    closeDelay: HOVER_CARD_CLOSE_DELAY,
    initialFocus: "first",
    label: "",
    children: [],
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    disabled: "boolean",
    modal: "value",
    openDelay: "number",
    closeDelay: "number",
    schedule: "value",
    canHover: "callback",
    dismissible: "value",
    consumeOutsidePress: "value",
    onDismissAttempt: "callback",
    initialFocus: "value",
    finalFocus: "value",
    inline: "boolean",
    placement: "string",
    side: "value",
    align: "value",
    offset: "value",
    alignOffset: "value",
    padding: "value",
    boundary: "value",
    label: "string",
    anchor: "value",
    arrow: "callback",
    arrowPadding: "number",
    children: "value",
    onOpenChange: "callback",
    onOpenChangeComplete: "callback",
  },
  controlled: ["open"],
  state: (options) => ({
    // `open` is the controlled value when given, so the kernel's controlled
    // fold keeps it in step. An uncontrolled disabled panel starts closed: the
    // veto is an initial state, not something the primitive retries later.
    open: options.open ?? (options.disabled === true ? false : options.defaultOpen === true),
    phase: "idle",
  }),
  // A veto closes an open panel, but the *report* has to be an api method: the
  // sync hook may fold state and cannot emit. `api.reconcile` is what the
  // adapter calls after every commit; a headless host calls it too.
  api: ({ get, set, options, emit }) => {
    const isOpen = (): boolean => options().disabled !== true && get().open;
    const startedOpen = isOpen();
    // The veto's report happens once per disabled period: a controlled host's
    // `open` stays true while the veto holds, and the fold refuses the write, so
    // without this latch every commit would report the same close again.
    let vetoReported = false;
    // One pending hover delay at a time: show() replaces a pending close and
    // hide() replaces a pending open, the rule the tooltip and hover card follow.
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

    const openNow = (details?: HoverPopupChangeDetails): void => {
      if (options().disabled === true || get().open) {
        return;
      }
      set({ open: true });
      if (details === undefined) {
        emit("onOpenChange", true);
      } else {
        emit("onOpenChange", true, details);
      }
    };

    const closeNow = (details?: HoverPopupChangeDetails): void => {
      if (!get().open) {
        return;
      }
      set({ open: false });
      if (details === undefined) {
        emit("onOpenChange", false);
      } else {
        emit("onOpenChange", false, details);
      }
    };

    return {
      open() {
        cancel();
        openNow();
      },
      close(details) {
        cancel();
        closeNow(details);
      },
      toggle() {
        if (options().disabled === true) {
          return;
        }
        cancel();
        if (get().open) {
          closeNow();
          return;
        }
        openNow();
      },
      show(details = IMPERATIVE) {
        // A hover opens a panel only where a device can be hovered. Keyboard
        // focus is not a hover, so it never goes through this entry point.
        if (options().disabled === true) {
          return;
        }
        if (details.reason !== "trigger-focus" && !hoverAvailable(options().canHover)) {
          return;
        }
        cancel();
        if (isOpen()) {
          return;
        }
        timer = later(() => {
          timer = undefined;
          openNow(details);
        }, options().openDelay);
      },
      hide(details = IMPERATIVE) {
        cancel();
        if (!isOpen()) {
          return;
        }
        timer = later(() => {
          timer = undefined;
          closeNow(details);
        }, options().closeDelay);
      },
      cancel,
      isOpen,
      setPhase(phase) {
        set({ phase });
      },
      panelSettled(open) {
        emit("onOpenChangeComplete", open);
      },
      startedOpen: () => startedOpen,
      reconcile() {
        if (options().disabled !== true) {
          vetoReported = false;
          return;
        }
        if (!get().open) {
          return;
        }
        set({ open: false });
        if (!vetoReported) {
          vetoReported = true;
          emit("onOpenChange", false);
        }
      },
    };
  },
  slots: (state, options) => {
    // The disabled veto decides what is on screen, so the attributes follow it
    // rather than the raw state: a controlled `open` with `disabled` is closed.
    const open = options.disabled === true ? false : state.open;
    const phase = state.phase;
    const exiting = phase === "exiting";
    // Open or closing: the panel keeps its element and its role while it fades,
    // and its content is the adapter's business. The fading panel is `inert`,
    // so the accessible tree drops it the moment it is dismissed.
    const showing = open || exiting;
    const label = options.label ?? "";
    const disabled = options.disabled === true;
    return {
      // The panel is the root: the element the host already holds. No
      // `data-part` marker — "panel" is base.css's name for the command
      // palette's own dialog root, and marking every popover with it would
      // restyle all of them.
      root: {
        tag: "div",
        portal: true,
        selects: (s, o) => [
          s.open,
          s.phase,
          o.disabled,
          o.modal,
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
        state: (): PrimitivePopoverPartState => ({
          open,
          disabled,
          modal: options.modal === true || options.modal === "trap-focus",
          phase,
          showing,
          state: open ? "open" : "closed",
        }),
        attrs: (): Record<string, AttrValue> => ({
          // The role stays while the panel fades out, so its exit still matches
          // a dialog's selectors; `inert` already takes it out of the tree.
          role: showing ? "dialog" : undefined,
          "aria-label": showing && label !== "" ? label : undefined,
          "aria-modal": open && (options.modal === true || options.modal === "trap-focus") ? "true" : undefined,
          "data-slot": "popover-content",
          "data-state": open ? "open" : "closed",
          "data-open": open ? "" : undefined,
          "data-disabled": disabled ? "" : undefined,
          // The exit attributes the stylesheets select; `inert` keeps the
          // fading panel out of the keyboard order and the a11y tree.
          [STARTING_STYLE_ATTRIBUTE]: phase === "entering" ? "" : undefined,
          [ENDING_STYLE_ATTRIBUTE]: exiting ? "" : undefined,
          // A boolean, not "": Solid writes `inert` as the live property,
          // and `element.inert = ""` is false.
          inert: exiting ? true : undefined,
          // Focus may enter the panel when it holds nothing tabbable: the dialog
          // itself is then the only thing that can receive focus.
          tabindex: -1,
          hidden: showing ? undefined : true,
        }),
        bind: bindPopoverRoot,
      },
    };
  },
  agent: {
    slot: ["root", "trigger"],
    actions: {
      open: {},
      close: {},
      toggle: {},
    },
  },
});
