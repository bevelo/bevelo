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
//   foundation's input profile.
// - **The panel's attributes.** role=tooltip, the description id, data-state,
//   the entry/exit hooks and `hidden`. A tooltip is a description: it is never a
//   tab stop, it takes no focus and it makes nothing inert. The text stays
//   rendered while closed, under `hidden`, so aria-describedby pointing at the
//   id keeps describing the anchor.
//
// What it does not own, because the kernel has no element: the
// portal, the position binding, the presence observer and the Escape listener.
// The adapters do those on the element they render and report the phase back
// through api.setPhase(). That split is why `phase` is state here rather than a
// DOM attribute read from a node: one source of truth for the markup, whoever
// owns the node.
//
// ## The frozen schedule export
//
// `Schedule`, `ScheduleHandle`, `scheduleWithTimeout` and `resolveSchedule` are
// this module's public half for the other primitives that run on a delay: they
// consume one clock contract rather than each declaring their own. They are frozen in shape — adding a member is fine,
// changing one is not.
//
// @stable

import { definePrimitive } from "../primitive";
import { generateId } from "../id";
import type { AttrValue } from "../description";
import type { PopupPlacement, PositionOffset } from "../engines/positioning";
import { bindTooltipRoot } from "../bindings/popup-behavior";
import { trackInputModality } from "../foundation/focus/focus-visible";
import type { InputModalityTracker } from "../foundation/focus/focus-visible";
import { scheduleWithTimeout } from "./tooltip-logic";
import type { Schedule, ScheduleHandle } from "./tooltip-logic";

// ---------------------------------------------------------------------------
// The schedule contract (frozen for the other delayed primitives)
// ---------------------------------------------------------------------------

export { scheduleWithTimeout };
export type { Schedule, ScheduleHandle };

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

/** Why a hover overlay opened or closed. */
export type HoverPopupChangeReason =
  | "trigger-hover"
  | "trigger-focus"
  | "trigger-press"
  | "focus-out"
  | "escape-key"
  | "imperative";

/** What a hover overlay's onOpenChange reports next to the open value. */
export interface HoverPopupChangeDetails {
  readonly reason: HoverPopupChangeReason;
  /** The event that caused the change, when one did. */
  readonly event?: Event | undefined;
}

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
  /** Refuses every open, and closes an open tooltip. */
  disabled?: boolean;
  /**
   * A press toggles the tooltip, and a hover or focus leaving it does not close it.
   * Outside presses close it, like a popover's.
   */
  toggleable?: boolean;
  /** The bubble's id, for aria-describedby. Generated when empty. */
  id?: string;
  /**
   * A stable seed for the generated id, supplied by an adapter that can make one
   * that agrees across a server render and hydration (React's useId, Solid's
   * createUniqueId). Never written to the DOM by itself.
   */
  idSeed?: string;
  /** Reported whenever the open value changes, whoever changed it, with why. */
  onOpenChange?: (open: boolean, details: HoverPopupChangeDetails) => void;
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Platform fact supplied by the adapter: whether this device can hover. */
  canHover?: () => boolean;
  /** Preferred side; the adapter's engine flips it when there is no room. */
  placement?: PopupPlacement;
  /** Side shorthand accepted alongside `placement`. */
  side?: unknown;
  /** Alignment shorthand accepted alongside `placement`. */
  align?: unknown;
  /** Gap between the anchor and the bubble, in pixels. */
  offset?: PositionOffset;
  /** Cross-axis offset, in pixels. */
  alignOffset?: PositionOffset;
  /** Viewport edge inset passed to the positioning engine. */
  padding?: unknown;
  /** Custom overflow boundary passed to the positioning engine. */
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
  /** Whether the last open skipped its delay because another tooltip was open a moment ago. */
  instant: boolean;
  /** The id generated for this instance, used when the host supplies none. */
  autoId: string;
};

export type PrimitiveTooltipApi = {
  /**
   * Opens after delayDuration; a pending close is cancelled. Keyboard focus
   * (reason "trigger-focus") opens at once, and so does any show while another
   * tooltip is open or closed less than a moment ago.
   */
  show(details?: HoverPopupChangeDetails): void;
  /** Closes after closeDelay; a pending open is cancelled. */
  hide(details?: HoverPopupChangeDetails): void;
  /**
   * Opens or closes now, without a delay or the hover gate: the press of a
   * toggleable tooltip, which is a deliberate gesture rather than a hover.
   */
  toggle(details?: HoverPopupChangeDetails): void;
  /**
   * Closes now, without a delay. This is the dismissal the adapter binds to the
   * document (Escape), and a press on the trigger: the gesture is the user's,
   * not a hover leaving, so it is not subject to closeDelay. The reason
   * defaults to "escape-key".
   */
  close(details?: HoverPopupChangeDetails): void;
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

/** The default delays. */
export const TOOLTIP_DELAY_DURATION = 400;
export const TOOLTIP_CLOSE_DELAY = 100;

const IMPERATIVE: HoverPopupChangeDetails = { reason: "imperative" };
const ESCAPE: HoverPopupChangeDetails = { reason: "escape-key" };

// ---------------------------------------------------------------------------
// The warm window: one tooltip open at a time, and the next opens at once
// ---------------------------------------------------------------------------

interface WarmOwner {
  isOpen(): boolean;
  close(details: HoverPopupChangeDetails): void;
}

/** How long after a tooltip closes the next one still opens without its delay. */
const WARM_WINDOW = 400;

// Module state rather than a provider: moving along a toolbar shows each
// tooltip at once, whichever root rendered it, and nothing re-renders for it.
const warm: { owner: WarmOwner | undefined; closedAt: number } = {
  owner: undefined,
  closedAt: Number.NEGATIVE_INFINITY,
};

const now = (): number =>
  typeof performance === "undefined" ? Date.now() : performance.now();

function isWarm(): boolean {
  return warm.owner?.isOpen() === true || now() - warm.closedAt < WARM_WINDOW;
}

function takeWarm(owner: WarmOwner, details: HoverPopupChangeDetails): void {
  const previous = warm.owner;
  warm.owner = owner;
  if (previous !== undefined && previous !== owner) {
    previous.close(takeoverDetails(details));
  }
}

function releaseWarm(owner: WarmOwner): void {
  if (warm.owner !== owner) {
    return;
  }
  warm.owner = undefined;
  warm.closedAt = now();
}

// Going away without closing (an unmount) leaves no warm window behind.
function dropWarm(owner: WarmOwner): void {
  if (warm.owner === owner) {
    warm.owner = undefined;
  }
}

// The open tooltip closes the way the pointer or focus left it for the next one.
function takeoverDetails(details: HoverPopupChangeDetails): HoverPopupChangeDetails {
  if (details.reason === "trigger-focus") {
    return { reason: "focus-out", event: details.event };
  }
  return details;
}

// ---------------------------------------------------------------------------
// Keyboard focus, as opposed to focus a click, a popup or the window moved
// ---------------------------------------------------------------------------

interface FocusSource {
  readonly modality: InputModalityTracker;
  lastKey: string;
  windowLeft: boolean;
}

const focusSources = new WeakMap<Document, FocusSource>();

// Keys that press or dismiss something: focus that follows them is a popup
// moving focus in or handing it back, not the user travelling with the keyboard.
const ACTIVATING_KEYS = new Set(["Enter", " ", "Escape"]);

/**
 * Starts telling keyboard focus apart in `doc`. Call it when a trigger mounts,
 * before the focus it has to judge can arrive. Safe to call often.
 */
export function trackKeyboardFocus(doc: Document): void {
  if (focusSources.has(doc)) {
    return;
  }
  const source: FocusSource = {
    modality: trackInputModality(doc),
    lastKey: "",
    windowLeft: false,
  };
  focusSources.set(doc, source);
  doc.addEventListener(
    "keydown",
    (event) => {
      if (!event.isTrusted) {
        return;
      }
      source.lastKey = event.key;
      source.windowLeft = false;
    },
    true,
  );
  doc.addEventListener("pointerdown", () => (source.windowLeft = false), true);
  doc.defaultView?.addEventListener("blur", (event) => {
    if (event.target === doc.defaultView) {
      source.windowLeft = true;
    }
  });
}

/**
 * Whether focus that just landed in `doc` came from the keyboard: the last
 * input was a key, it did not press or dismiss anything, and the window has
 * not been left since. A tooltip opens on that focus only.
 */
export function isKeyboardFocus(doc: Document): boolean {
  const source = focusSources.get(doc);
  return (
    source !== undefined &&
    source.modality.current === "keyboard" &&
    !source.windowLeft &&
    !ACTIVATING_KEYS.has(source.lastKey)
  );
}

// ---------------------------------------------------------------------------
// The pointer's way from a trigger to its overlay
// ---------------------------------------------------------------------------

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

const cross = (a: Point, b: Point, c: Point): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: readonly Point[]): Point[] => {
    const chain: Point[] = [];
    for (const point of list) {
      while (chain.length >= 2 && cross(chain[chain.length - 2]!, chain[chain.length - 1]!, point) <= 0) {
        chain.pop();
      }
      chain.push(point);
    }
    chain.pop();
    return chain;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/**
 * The area a pointer may cross between a trigger and its overlay: either box,
 * or anywhere between them, as the convex hull of both grown by `padding`. The
 * pointer can then leave the trigger by any edge, even sideways, on its way to
 * the overlay. Returns a point test, built once.
 */
export function pointerBridge(trigger: Box, panel: Box, padding = 4): (x: number, y: number) => boolean {
  const corners = [trigger, panel].flatMap((box) => [
    { x: box.left - padding, y: box.top - padding },
    { x: box.right + padding, y: box.top - padding },
    { x: box.right + padding, y: box.bottom + padding },
    { x: box.left - padding, y: box.bottom + padding },
  ]);
  const hull = convexHull(corners);
  return (x, y) => {
    for (let index = 0; index < hull.length; index++) {
      const from = hull[index]!;
      const to = hull[(index + 1) % hull.length]!;
      if ((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x) < 0) {
        return false;
      }
    }
    return true;
  };
}

// ---------------------------------------------------------------------------
// Closed panels stay out of the layout whatever the author's CSS says
// ---------------------------------------------------------------------------

const HIDDEN_STYLE_ID = "bevelo-hidden-panels";
const HIDDEN_RULE =
  '@layer bevelo-hidden { :where([data-slot="tooltip-content"], [data-slot="hover-card-content"])[hidden] { display: none !important; } }';

/**
 * Writes, once per document or shadow root, the rule that keeps a closed
 * tooltip or hover card out of the layout. The element is kept while closed
 * (a closed tooltip still names or describes its anchor), and `hidden` alone
 * loses to any author rule that sets `display`. An important declaration in a
 * layer wins over every normal author declaration.
 */
export function keepHiddenPanelsHidden(el: Element): void {
  const doc = el.ownerDocument;
  const root = el.getRootNode();
  const shadow = typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot ? root : undefined;
  const scope: Document | ShadowRoot = shadow ?? doc;
  if (scope.getElementById(HIDDEN_STYLE_ID) !== null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = HIDDEN_STYLE_ID;
  style.textContent = HIDDEN_RULE;
  if (shadow !== undefined) {
    shadow.prepend(style);
  } else {
    (doc.head ?? doc.documentElement).prepend(style);
  }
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
    disabled: "boolean",
    toggleable: "boolean",
    id: "string",
    idSeed: "value",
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
    instant: false,
    autoId: generateId("tooltip", options.idSeed),
  }),
  api: ({ get, set, options, emit, onDestroy }) => {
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
    const isOpen = (): boolean => options().disabled !== true && (options().open ?? get().open);

    const owner: WarmOwner = {
      isOpen,
      close: (details) => shut(details),
    };
    onDestroy(() => dropWarm(owner));

    const open = (details: HoverPopupChangeDetails): void => {
      if (options().disabled === true || isOpen()) {
        return;
      }
      const instant = isWarm();
      takeWarm(owner, details);
      set({ open: true, instant });
      emit("onOpenChange", true, details);
    };

    const shut = (details: HoverPopupChangeDetails): void => {
      releaseWarm(owner);
      if (!isOpen()) {
        return;
      }
      set({ open: false });
      emit("onOpenChange", false, details);
    };

    return {
      show(details = IMPERATIVE) {
        // The hover entry point, and the only place the device can be consulted
        // without overruling a host that controls `open`.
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
        if (details.reason === "trigger-focus" || isWarm()) {
          open(details);
          return;
        }
        timer = later(() => {
          timer = undefined;
          open(details);
        }, options().delayDuration);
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
      toggle(details = IMPERATIVE) {
        if (options().disabled === true) {
          return;
        }
        cancel();
        if (isOpen()) {
          shut(details);
          return;
        }
        open(details);
      },
      close(details = ESCAPE) {
        // The dismissal ignores both delays: Escape or a press is the gesture itself.
        cancel();
        shut(details);
      },
      isOpen,
      setPhase(phase) {
        set({ phase });
      },
      cancel() {
        cancel();
        dropWarm(owner);
      },
    };
  },
  slots: (state, options) => {
    // A disabled tooltip is closed on screen whatever its state says.
    const open = options.disabled === true ? false : state.open;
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
          o.alignOffset,
          o.padding,
          o.boundary,
          o.anchor,
          o.arrow,
          o.arrowPadding,
          s.instant,
          o.disabled,
          o.toggleable,
        ],
        state: () => ({ open, phase, state: open ? "open" : "closed" }),
        attrs: (): Record<string, AttrValue> => ({
          role: "tooltip",
          "data-slot": "tooltip-content",
          id,
          "data-state": open ? "open" : "closed",
          "data-open": open ? "" : undefined,
          "data-instant": open && state.instant ? "" : undefined,
          // The entry/exit hooks a stylesheet animates with. The adapter's
          // presence observer decides when they are written; this is the only
          // place that turns a phase into an attribute.
          "data-starting-style": phase === "entering" ? "" : undefined,
          "data-ending-style": exiting ? "" : undefined,
          // A closing bubble is out of the accessibility tree even while it
          // fades; the id stays, so aria-describedby keeps resolving.
          inert: exiting ? "" : undefined,
          "aria-hidden": exiting ? "true" : undefined,
          // Referenced by aria-describedby or aria-labelledby: hidden while
          // closed, still part of the name or description the anchor computes.
          // The exit keeps it visible to CSS for the length of its animation.
          hidden: open || exiting ? undefined : true,
        }),
        bind: (el, ctx) => {
          keepHiddenPanelsHidden(el);
          return bindTooltipRoot(el, ctx);
        },
      },
      /** Where an adapter puts the host's content, before the text. */
      content: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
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
