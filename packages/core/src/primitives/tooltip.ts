// A tooltip, on the headless kernel: the delay policy and the panel's markup
// contract, with no element of its own.
//
// The host drives it through api.show()/api.hide() from pointer and focus
// events, because those events belong to the anchor and the anchor belongs to
// the host. What this module owns is:
//
// - **The open state and its two delays.** `show()` waits `delayDuration`,
//   `hide()` waits `closeDelay`, one pending delay at a time — show() replaces a
//   pending close and hide() replaces a pending open, which is what makes a
//   quick pointer round-trip cancel cleanly instead of racing two timers. Both
//   run through the injected `schedule` function, so a host can share one clock
//   across overlays and a test can move time without waiting for it.
// - **The hover gate.** `show()` is the one entry point that means "the pointer
//   arrived", and a device that cannot hover gets no bubble: it could never be
//   closed by the pointer that opened it. The answer is the platform
//   foundation's input profile, the same question the view-based component asks.
// - **The panel's attributes.** role=tooltip, the description id, data-state,
//   the entry/exit hooks and `hidden`. A tooltip is a description: it is never a
//   tab stop, it takes no focus and it makes nothing inert. The text stays
//   rendered while closed, under `hidden`, so aria-describedby pointing at the
//   id keeps describing the anchor.
//
// What it does not own, because the kernel has no element (plan W1-11): the
// portal, the position binding, the presence observer and the Escape listener.
// The adapters do those on the element they render and report the phase back
// through api.setPhase(). That split is why `phase` is state here rather than a
// DOM attribute read from a node: one source of truth for the markup, whoever
// owns the node.
//
// ## The frozen schedule export
//
// `Schedule`, `ScheduleHandle`, `scheduleWithTimeout` and `resolveSchedule` are
// this module's public half for the other overlay batches (B13/B16/B26): they
// consume one clock contract rather than each declaring their own. They are
// frozen in shape — adding a member is fine, changing one is not.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { Placement } from "../engines/positioning";
import { bindTooltipRoot } from "../bindings/popup-behavior";

// ---------------------------------------------------------------------------
// The schedule contract (frozen for the other overlay batches)
// ---------------------------------------------------------------------------

/** A scheduled callback that can still be called off. */
export interface ScheduleHandle {
  cancel(): void;
}

/**
 * How a delay is run. The default is a setTimeout wrapper; a host with its own
 * clock (an animation scheduler, a test) passes one and every delay in every
 * overlay that consumes this contract follows it.
 */
export type Schedule = (run: () => void, delayMs: number) => ScheduleHandle;

/** The default scheduler: one setTimeout per delay. */
export const scheduleWithTimeout: Schedule = (run, delayMs) => {
  const timer = setTimeout(run, delayMs);
  return {
    cancel() {
      clearTimeout(timer);
    },
  };
};

/** The clock a caller asked for, or the default one. */
export function resolveSchedule(schedule: Schedule | undefined): Schedule {
  return schedule ?? scheduleWithTimeout;
}

/** A delay that is never negative and never NaN. */
export function delayOf(milliseconds: number | undefined): number {
  return typeof milliseconds === "number" && Number.isFinite(milliseconds)
    ? Math.max(0, milliseconds)
    : 0;
}

/**
 * Whether a hover gesture may open the overlay.
 *
 * The kernel cannot ask the device, so the adapter supplies `canHover` as a
 * platform fact. Without a probe the permissive answer is true: the primitive's
 * neutral default is a hover-capable environment, and a browser adapter is
 * responsible for narrowing it on coarse-pointer devices.
 */
export function hoverAvailable(canHover?: () => boolean): boolean {
  return canHover?.() ?? true;
}

// ---------------------------------------------------------------------------
// The primitive
// ---------------------------------------------------------------------------

/** Where the bubble is in its show/hide cycle. */
export type PrimitiveTooltipPhase = "idle" | "entering" | "exiting";

export type PrimitiveTooltipOptions = {
  /** The text the bubble shows and announces. */
  label?: string;
  /**
   * Host content, reserved so a composition root does not write it onto the
   * element. The kernel renders no children; the adapter places the host's
   * nodes inside the content part.
   */
  children?: unknown;
  /** The host's value. A present value makes the tooltip controlled. */
  open?: boolean;
  /** What is shown when the host does not control it. */
  defaultOpen?: boolean;
  /** How long show() waits before opening, in milliseconds. */
  delayDuration?: number;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number;
  /** The bubble's id, for aria-describedby. Generated when empty. */
  id?: string;
  /**
   * A stable seed for the generated id, supplied by an adapter that can make one
   * that agrees across a server render and hydration (React's useId, Solid's
   * createUniqueId). Never written to the DOM by itself.
   */
  idSeed?: string;
  /** Reported whenever the open value changes, whoever changed it. */
  onOpenChange?: (open: boolean) => void;
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Platform fact supplied by the adapter: whether this device can hover. */
  canHover?: () => boolean;
  /** Preferred side; the adapter's engine flips it when there is no room. */
  placement?: Placement;
  /** Side shorthand accepted alongside `placement`. */
  side?: unknown;
  /** Alignment shorthand accepted alongside `placement`. */
  align?: unknown;
  /** Gap between the anchor and the bubble, in pixels. */
  offset?: number;
  /** Alias of `offset`. */
  sideOffset?: number;
  /** Cross-axis offset, in pixels. */
  alignOffset?: number;
  /** Viewport edge inset passed to the positioning engine. */
  collisionPadding?: unknown;
  /** Custom overflow boundary passed to the positioning engine. */
  collisionBoundary?: unknown;
  /** Alias of `collisionPadding`. */
  padding?: unknown;
  /** Alias of `collisionBoundary`. */
  boundary?: unknown;
  /** The anchor element or probe. */
  anchor?: unknown;
  /** Probe returning the arrow element inside the bubble. */
  arrow?: () => unknown;
  /** Edge padding around the arrow element, in pixels. */
  arrowPadding?: number;
};

export type PrimitiveTooltipState = {
  open: boolean;
  phase: PrimitiveTooltipPhase;
  /** The id generated for this instance, used when the host supplies none. */
  autoId: string;
};

export type PrimitiveTooltipApi = {
  /** Opens after delayDuration; a pending close is cancelled. */
  show(): void;
  /** Closes after closeDelay; a pending open is cancelled. */
  hide(): void;
  /**
   * Closes now, without a delay. This is the dismissal the adapter binds to the
   * document (Escape): the gesture is the pane's, not a hover leaving, so it is
   * not subject to closeDelay.
   */
  close(): void;
  /** Whether the tooltip is showing now, host value first. */
  isOpen(): boolean;
  /**
   * Records the entry/exit phase the adapter's presence observer reports. The
   * primitive renders the hooks; the adapter owns the element they play on.
   */
  setPhase(phase: PrimitiveTooltipPhase): void;
  /** Calls off a pending delay. The adapter calls this when it unmounts. */
  cancel(): void;
};

/** The default delays, kept in step with ./components/tooltip. */
export const TOOLTIP_DELAY_DURATION = 400;
export const TOOLTIP_CLOSE_DELAY = 100;

let tooltipSequence = 0;

/** The id for one instance: the host's, or one that names the component. */
function generateId(seed: string | undefined): string {
  if (seed !== undefined && seed !== "") {
    return "ui-kit-tooltip-" + seed;
  }
  tooltipSequence += 1;
  return "ui-kit-tooltip-" + tooltipSequence;
}

export const tooltipPrimitive = definePrimitive<
  PrimitiveTooltipOptions,
  PrimitiveTooltipState,
  PrimitiveTooltipApi
>({
  name: "tooltip",
  defaults: {
    label: "",
    children: [],
    defaultOpen: false,
    delayDuration: TOOLTIP_DELAY_DURATION,
    closeDelay: TOOLTIP_CLOSE_DELAY,
    id: "",
  },
  options: {
    label: "string",
    children: "value",
    open: "boolean",
    defaultOpen: "boolean",
    delayDuration: "number",
    closeDelay: "number",
    id: "string",
    idSeed: "value",
    onOpenChange: "callback",
    schedule: "value",
    canHover: "callback",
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
    anchor: "value",
    arrow: "callback",
    arrowPadding: "number",
  },
  controlled: ["open"],
  state: (options) => ({
    open: options.open ?? options.defaultOpen === true,
    phase: "idle",
    autoId: generateId(options.idSeed),
  }),
  api: ({ get, set, options, emit }) => {
    // One pending delay at a time. show() replaces a pending close and hide()
    // replaces a pending open; two timers would race and whichever fired last
    // would win, which is not the same as whichever gesture was last.
    let timer: ScheduleHandle | undefined;
    // A cancelled delay must not act even if a host clock runs it anyway: the
    // scheduler's contract is to stop it, this is the belt to that braces.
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

    // The host's value is the truth: a controlled tooltip's local state follows
    // `open`, and the kernel refuses a local write to a controlled field. The
    // callback still fires, so the host learns what the gesture asked for.
    const isOpen = (): boolean => options().open ?? get().open;

    const open = (): void => {
      if (isOpen()) {
        return;
      }
      set({ open: true });
      emit("onOpenChange", true);
    };

    const shut = (): void => {
      if (!isOpen()) {
        return;
      }
      set({ open: false });
      emit("onOpenChange", false);
    };

    return {
      show() {
        // The hover entry point, and the only place the device can be consulted
        // without overruling a host that controls `open`.
        if (!hoverAvailable(options().canHover)) {
          return;
        }
        cancel();
        if (isOpen()) {
          return;
        }
        timer = later(() => {
          timer = undefined;
          open();
        }, options().delayDuration);
      },
      hide() {
        cancel();
        if (!isOpen()) {
          return;
        }
        timer = later(() => {
          timer = undefined;
          shut();
        }, options().closeDelay);
      },
      close() {
        // The dismissal ignores both delays: Escape is the gesture itself.
        cancel();
        shut();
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
    const id = (options.id ?? "") === "" ? state.autoId : (options.id as string);
    return {
      // The bubble is the panel and the panel is the root, so it keeps no
      // data-part marker. A tooltip has no close control and no title part: the
      // words are the whole surface.
      root: {
        tag: "div",
        role: "tooltip",
        selects: (s, o) => [
          s.open,
          s.phase,
          o.id,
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
        state: () => ({ open, phase, state: open ? "open" : "closed" }),
        attrs: (): Record<string, AttrValue> => ({
          role: "tooltip",
          "data-slot": "tooltip-content",
          id,
          "data-state": open ? "open" : "closed",
          "data-open": open ? "" : undefined,
          // The entry/exit hooks a stylesheet animates with. The adapter's
          // presence observer decides when they are written; this is the only
          // place that turns a phase into an attribute.
          "data-starting-style": phase === "entering" ? "" : undefined,
          "data-ending-style": exiting ? "" : undefined,
          // A closing bubble is out of the accessibility tree even while it
          // fades; the id stays, so aria-describedby keeps resolving.
          inert: exiting ? "" : undefined,
          // Referenced by aria-describedby: hidden while closed, still part of
          // the description the anchor computes. The exit keeps it visible to
          // CSS for the length of its animation.
          hidden: open || exiting ? undefined : true,
        }),
        bind: bindTooltipRoot,
      },
      /** Where an adapter puts the host's content, before the text. */
      content: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
      },
    };
  },
});
