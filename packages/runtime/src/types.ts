// The runtime's contract: one frame, one measurement cache, one environment, one
// pointer pipeline. Globals are inputs (no function reads document, window or a clock
// on its own), and time is a value the loop hands to its jobs — which is what lets a
// jsdom test, a server render and a real browser run the same code.
//
// @stable — follows semver.

/** A point in viewport coordinates. */
export interface Point { readonly x: number; readonly y: number }

/** A width and a height. */
export interface Size { readonly width: number; readonly height: number }

/** A rectangle in viewport coordinates. */
export interface Rect extends Point, Size {}

/** One element's layout change, for FLIP. `from` is the painted rect before, `to` the layout rect after. */
export interface LayoutMove { readonly el: Element; readonly from: Rect; readonly to: Rect }

/**
 * What a job does to the DOM, which decides the ordering guarantee it gets:
 * `read` may measure, `compute` sees no DOM, `write` may style, mutate or scroll.
 */
export type JobKind = "read" | "compute" | "write";

/** Ordering slot inside a kind, so a module can say what it depends on. */
export type Beat = "measure" | "input" | "intent" | "curve" | "sample" | "write" | "commit";

/** One unit of frame work. */
export interface FrameJob {
  readonly kind: JobKind;
  readonly beat?: Beat;
  readonly run: (now: number) => void;
  readonly name?: string;
}

/** The clock seam the pure packages already speak. */
export interface Scheduler {
  now(): number;
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
}

/** What a frame did, for tests and for the dev overlay. */
export interface FrameStats { readonly frames: number; readonly lastDurationMs: number }

/**
 * The frame. A frame runs every read job, then every compute job, then every write
 * job — a guarantee, asserted in development, not a convention: a rect read after a
 * style write is the bug this makes impossible. Demand driven: it schedules a frame
 * only while something asks (a track animating, a host whose state changed, a
 * keepAlive), and sleeps when nothing does.
 */
export interface FrameLoop {
  readonly scheduler: Scheduler;
  /** Register a persistent job. Returns the unsubscribe. Registering is not standing demand. */
  job(job: FrameJob): () => void;
  /** Ask for (at least) one more frame. Idempotent within a frame. */
  request(): void;
  /** Hold the loop awake until the returned release runs. Release is idempotent. */
  keepAlive(): () => void;
  readonly running: boolean;
  dispose(): void;
}

/** A loop a test drives by hand: `advance` is the only source of time. */
export interface ManualFrameLoop extends FrameLoop {
  /** Deliver frames until `ms` elapsed, in 16 ms steps, the last landing exactly. */
  advance(ms: number): void;
  readonly stats: FrameStats;
}

/** What a measurement may ask for. */
export interface MeasureOptions {
  /**
   * Measure the layout box instead of the painted box: undo the element's own
   * transform. Defaults to true. A rotation or skew cannot be inverted into a box, so
   * such an element measures as its painted box and its layout animation is
   * approximate — a documented limit, not a thrown error.
   */
  readonly ignoreTransform?: boolean;
}

/**
 * One measurement cache per document: measured once and reused until scroll, resize
 * or an explicit invalidation. One invalidation policy instead of a per-module one;
 * the failure mode it prevents is a stale rect that lands a drop on the item the
 * pointer left.
 */
export interface RectCache {
  read(element: Element, options?: MeasureOptions): Rect;
  invalidate(element?: Element): void;
  onChange(listener: () => void): () => void;
  readonly version: number;
  dispose(): void;
}

/** The environment a container decides: motion preference, viewport, pixel ratio. */
export interface Environment {
  reducedMotion(): boolean;
  onReducedMotionChange(listener: (reduced: boolean) => void): () => void;
  viewport(): Size;
  dpr(): number;
  dispose(): void;
}

/** Why a pointer sequence ended without a release. */
export type CancelReason = "escape" | "native" | "resize" | "hidden" | "contextmenu" | "tolerance";

/** A pointer signal's shared fields: which pointer, where and when. */
export interface SignalBase {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** Frame timestamp of the sample, in milliseconds. */
  readonly t: number;
}

/** The signal a tracker emits, in order. */
export type PointerSignal =
  | ({ readonly phase: "press" } & SignalBase)
  | ({ readonly phase: "activate" } & SignalBase)
  | ({ readonly phase: "move"; readonly dx: number; readonly dy: number } & SignalBase)
  | ({ readonly phase: "release" } & SignalBase)
  | ({ readonly phase: "cancel"; readonly reason: CancelReason } & SignalBase);

/**
 * When a press becomes a drag. `distance` defaults to 2px when no delay is given and
 * to "not by distance" when one is; `tolerance` cancels a held press that drifts.
 */
export interface ActivationOptions {
  readonly distance?: number;
  readonly delayMs?: number;
  readonly tolerance?: number;
}

/** One press's activation as it runs: `move` hears the travel so far, `stop` clears its timers. */
export interface ActivationRun {
  move(travelled: number): void;
  stop(): void;
}

/**
 * An activation rule the tracker runs per press, for rules beyond one constraint:
 * `raceActivation` races several. `start` gets the press's activate and cancel and the
 * window its timers belong to.
 */
export interface ActivationGate {
  start(activate: () => void, cancel: () => void, timers: Pick<Window, "setTimeout" | "clearTimeout">): ActivationRun;
}

/**
 * A function resolves the activation per pointerdown instead: the event carries
 * `pointerType` and `target`, which is how a touch long-press and a mouse drag
 * threshold coexist on one tracker (the dnd-kit PointerSensor split), and how a
 * press on a nested control is refused outright. Returning `undefined` falls back
 * to the same defaults as passing no activation at all; `null` refuses the press.
 */
export type ActivationResolver = (event: PointerEvent) => ActivationOptions | ActivationGate | null | undefined;

/** What a tracker needs to run. */
export interface PointerTrackerOptions {
  readonly onSignal: (signal: PointerSignal) => void;
  readonly activation?: ActivationOptions | ActivationGate | ActivationResolver;
  readonly document?: Document;
}

/**
 * The DOM half of a sensor: one press, moved, released — with capture, coalesced
 * samples and the primary-button guard applied once instead of once per
 * component. A keyboard "drag" is not a pointer; it is another input emitting the
 * same `{ dx, dy }` shape.
 */
export interface PointerTracker {
  attach(node: Element, activator?: Element): () => void;
  readonly active: boolean;
  dispose(): void;
}
