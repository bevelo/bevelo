// A popover, on the headless kernel: the open value, the disabled veto and the
// panel's markup contract, with no element of its own.
//
// The split is the same one ./hover-card documents, and the popover is the batch
// member that needs the most from the adapter — deliberately, because none of it
// belongs in a DOM-free kernel:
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
//   is in the view-based component too (components/popover.ts), and it is the
//   reason this component has no trigger part at all.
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
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { Placement } from "../engines/positioning";
import { bindPopoverRoot } from "../bindings/popup-behavior";
import { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "@bevelo/runtime";
import type { LayerPhase } from "@bevelo/runtime";

export type PrimitivePopoverOptions = {
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** Refuses every open the primitive itself can perform. */
  disabled?: boolean;
  /** Whether the panel claims `aria-modal`; the page's inertness is the adapter's. */
  modal?: boolean;
  /** Preferred side; the adapter's engine flips it when there is no room. */
  placement?: Placement;
  /** Side shorthand accepted alongside `placement`. */
  side?: unknown;
  /** Alignment shorthand accepted alongside `placement`. */
  align?: unknown;
  /** Gap between the anchor and the panel, in pixels. */
  offset?: number;
  /** Alias of `offset`. */
  sideOffset?: number;
  /** Cross-axis offset between the anchor and the panel, in pixels. */
  alignOffset?: number;
  /** Viewport edge inset passed to the positioning engine. */
  collisionPadding?: unknown;
  /** Custom overflow boundary passed to the positioning engine. */
  collisionBoundary?: unknown;
  /** Alias of `collisionPadding`. */
  padding?: unknown;
  /** Alias of `collisionBoundary`. */
  boundary?: unknown;
  /** Accessible name for the panel. */
  label?: string;
  /** The anchor element; read again on every reposition. */
  anchor?: unknown;
  /** Probe returning the arrow element inside the panel. */
  arrow?: () => unknown;
  /** Edge padding around the arrow element, in pixels. */
  arrowPadding?: number;
  /**
   * Host content, reserved so a composition root does not write it onto the
   * element. The kernel renders no children; the adapter places the host's nodes
   * in the panel.
   */
  children?: unknown;
  /** Reported whenever the open value changes, whoever changed it. */
  onOpenChange?: (open: boolean) => void;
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
  close(): void;
  /** Flips the panel, unless disabled. */
  toggle(): void;
  /** What is on screen right now: the disabled veto included. */
  isOpen(): boolean;
  /** Records the entry/exit phase the adapter's presence observer reports. */
  setPhase(phase: LayerPhase): void;
  /**
   * Closes an open panel when the veto arrives, reporting it once. The adapter
   * calls it after every commit; a DOM-free kernel cannot run it itself (the
   * sync hook may write state but cannot report).
   */
  reconcile(): void;
};

export const popoverPrimitive = definePrimitive<
  PrimitivePopoverOptions,
  PrimitivePopoverState,
  PrimitivePopoverApi
>({
  name: "popover",
  defaults: {
    defaultOpen: false,
    disabled: false,
    modal: false,
    placement: "bottom",
    offset: 8,
    label: "",
    children: [],
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    disabled: "boolean",
    modal: "boolean",
    placement: "string",
    side: "value",
    align: "value",
    offset: "number",
    sideOffset: "number",
    alignOffset: "number",
    collisionPadding: "value",
    collisionBoundary: "value",
    padding: "value",
    boundary: "value",
    label: "string",
    anchor: "value",
    arrow: "callback",
    arrowPadding: "number",
    children: "value",
    onOpenChange: "callback",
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
    // The veto's report happens once per disabled period: a controlled host's
    // `open` stays true while the veto holds, and the fold refuses the write, so
    // without this latch every commit would report the same close again.
    let vetoReported = false;

    const open = (): void => {
      if (options().disabled === true) {
        return;
      }
      if (get().open) {
        return;
      }
      set({ open: true });
      emit("onOpenChange", true);
    };

    const close = (): void => {
      if (!get().open) {
        return;
      }
      set({ open: false });
      emit("onOpenChange", false);
    };

    return {
      open,
      close,
      toggle() {
        if (options().disabled === true) {
          return;
        }
        if (get().open) {
          close();
          return;
        }
        open();
      },
      isOpen,
      setPhase(phase) {
        set({ phase });
      },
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
    // Open or closing: the panel keeps its element while it fades, and its
    // content is the adapter's business. Everything that describes a dialog is
    // tied to `open`, so the accessible tree drops it the moment it is dismissed.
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
          o.sideOffset,
          o.alignOffset,
          o.collisionPadding,
          o.collisionBoundary,
          o.padding,
          o.boundary,
          o.anchor,
          o.arrow,
          o.arrowPadding,
        ],
        state: (): PrimitivePopoverPartState => ({
          open,
          disabled,
          modal: options.modal === true,
          phase,
          showing,
          state: open ? "open" : "closed",
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: open ? "dialog" : undefined,
          "aria-label": open && label !== "" ? label : undefined,
          "aria-modal": open && options.modal === true ? "true" : undefined,
          "data-slot": "popover-content",
          "data-state": open ? "open" : "closed",
          "data-open": open ? "" : undefined,
          "data-disabled": disabled ? "" : undefined,
          // The exit attributes the ported stylesheets select; `inert` keeps the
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
    actions: ["open", "close", "toggle"],
  },
});
