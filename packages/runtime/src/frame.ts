// The frame: one requestAnimationFrame loop with an asserted ordering guarantee
// (every read job before every compute job before every write job) and an
// injectable clock, so a test drives the same code the browser runs.
//
// Three decisions shape this file.
//
// Ordering is structural. The passes are three loops over three lists, and a
// development build asserts that a job runs in the pass its kind names. "A rect
// read after a style write" is the bug this file exists to make impossible: it is
// invisible in review and invisible in a browser until the page janks, so it
// becomes a thrown error in dev and a test in test/frame.test.ts.
//
// Demand is explicit. A settled page schedules nothing; request(), a held
// keepAlive() and registering a job are the only things that ask for a frame.
// The obvious implementation -- one permanent requestAnimationFrame chain -- spends
// a frame every 16 ms on every page that has ever created a stage.
//
// Time is an input. Both loops hand their jobs one timestamp and never ask what
// time it is themselves, which is what lets the manual loop produce the values a
// browser would.
//
// @stable — follows semver.

import type {
  Beat,
  FrameJob,
  FrameLoop,
  FrameStats,
  JobKind,
  ManualFrameLoop,
  Scheduler,
} from "./types";

/** Frame budget for 60fps: the cadence the manual loop imitates, and the fallback's period. */
const FRAME_MS = 16;

/**
 * The ordering scale for jobs of one kind. Beats are not phases of the frame: they
 * only order jobs *within* a kind, so this is a per-kind rank, not a global index.
 */
const BEATS: readonly Beat[] = ["measure", "input", "intent", "curve", "sample", "write", "commit"];

/** The passes in the order a frame runs them, each with the beat a job gets when it names none. */
const KINDS: readonly JobKind[] = ["read", "compute", "write"];
const DEFAULT_BEAT_RANK = [0, 4, 5] as const;

const NOOP = (): void => {};

/**
 * Assertions run while developing and in tests, and are dropped from a production
 * build. Rejected alternative: always assert -- the checks are two integer compares
 * per job, but a shipped page should not pay even that for a bug its own build cannot
 * contain. The property is read in place, not through an alias or a function: a bundler
 * rewrites `import.meta.env` statically, so only an inline read folds to a constant that
 * minification removes along with the assertion.
 */
const DEV = (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD !== true;

type JobRecord = readonly [beat: number, job: FrameJob];

/**
 * The index of `value` in `scale`. A kind or beat is not type-checked from JavaScript, so an
 * unknown one fails at registration and names the offender; accepting it would silently
 * order the job first.
 */
function rankIn<T>(scale: readonly T[], value: T): number {
  const rank = scale.indexOf(value);
  if (rank < 0) throw new TypeError("unknown frame " + value);
  return rank;
}

/**
 * The state both loops share: the job lists, the demand flags, the scheduler's
 * callback queue, and the ordered pipeline. The two public loops differ only in how
 * a frame is scheduled, so the pipeline lives here once rather than twice.
 */
type FrameCore = readonly [
  base: Pick<FrameLoop, "scheduler" | "job" | "request" | "keepAlive" | "dispose">,
  wantsFrame: () => boolean,
  runFrame: (now: number) => void,
  inFrame: () => boolean,
];

function createCore(readNow: () => number, onDemand: () => void = NOOP, onDispose: () => void = NOOP): FrameCore {
  /** One sorted job list per kind, in pass order: read, compute, write. */
  const lists: JobRecord[][] = [[], [], []];
  /** Scheduler callbacks not yet run, by handle, with the removal of the job that runs each. */
  const callbacks = new Map<number, () => void>();
  let nextHandle = 1;

  let keepAlives = 0;
  let requested = false;
  let inFrame = false;
  let disposed = false;

  function ask() {
    requested = true;
    onDemand();
  }

  /** Files a job under a kind and beat rank; returns its idempotent removal. */
  function add(kind: number, beat: number, definition: FrameJob) {
    const list = lists[kind]!;
    const record: JobRecord = [beat, definition];
    // Insertion keeps the list sorted, which keeps registration order inside a beat
    // for free. Rejected alternative: sort a copy per frame, which allocates and
    // re-sorts the same list sixty times a second.
    let index = list.length;
    while (index > 0 && list[index - 1]![0] > beat) index -= 1;
    list.splice(index, 0, record);
    ask();
    return () => {
      const at = list.indexOf(record);
      if (at >= 0) list.splice(at, 1);
    };
  }

  function job(definition: FrameJob) {
    if (disposed) return NOOP;
    const kind = rankIn(KINDS, definition.kind);
    return add(kind, definition.beat === undefined ? DEFAULT_BEAT_RANK[kind]! : rankIn(BEATS, definition.beat), definition);
  }

  function request() {
    if (!disposed) ask();
  }

  function keepAlive() {
    if (disposed) return NOOP;
    keepAlives += 1;
    onDemand();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      keepAlives -= 1;
    };
  }

  const wantsFrame = () => !disposed && (requested || keepAlives > 0);

  function runFrame(now: number) {
    if (disposed) return;
    requested = false;
    inFrame = true;
    const snapshot = lists.map((list) => list.slice());
    try {
      for (let i = 0; i < 3; i += 1) {
        for (const record of snapshot[i]!) {
          if (disposed) return;
          const current = record[1];
          if (DEV && current.kind !== KINDS[i]) {
            throw new Error(`frame job "${current.name}" of kind "${current.kind}" ran in the "${KINDS[i]}" pass`);
          }
          current.run(now);
        }
      }
    } finally {
      inFrame = false;
    }
  }

  const scheduler: Scheduler = {
    now: readNow,
    request(callback: (now: number) => void): number {
      const handle = nextHandle;
      nextHandle += 1;
      if (!disposed) {
        const stop = add(1, -1, {
          kind: "compute",
          name: "scheduler",
          run(now) {
            if (!callbacks.delete(handle)) return;
            stop();
            callback(now);
          },
        });
        callbacks.set(handle, stop);
      }
      return handle;
    },
    cancel(handle: number): void {
      callbacks.get(handle)?.();
      callbacks.delete(handle);
    },
  };

  function dispose() {
    if (disposed) return;
    disposed = true;
    requested = false;
    keepAlives = 0;
    for (const list of lists) list.length = 0;
    callbacks.clear();
    onDispose();
  }

  return [
    { scheduler, job, request, keepAlive, dispose },
    wantsFrame,
    runFrame,
    () => inFrame,
  ];
}

/** The bit of a Window the loop needs, so a test can pass a view with no DOM at all. */
interface FrameView {
  requestAnimationFrame?(callback: (time: number) => void): number;
  cancelAnimationFrame?(handle: number): void;
  setTimeout?(handler: () => void, milliseconds: number): number;
  clearTimeout?(handle: number): void;
  performance?: { now(): number };
}

/** Takes back a frame that is waiting to be delivered. */
type ScheduledFrame = () => void;

const viewNow = (view: FrameView | null) => view?.performance?.now() ?? Date.now();

/** Schedules one frame and returns how to take it back. */
function scheduleFrame(view: FrameView | null, callback: (time: number) => void): ScheduledFrame {
  if (view?.requestAnimationFrame && view.cancelAnimationFrame) {
    const handle = view.requestAnimationFrame(callback);
    return () => view.cancelAnimationFrame!(handle);
  }
  const timers = (view?.setTimeout && view.clearTimeout ? view : globalThis) as Required<Pick<FrameView, "setTimeout" | "clearTimeout">>;
  const handle = timers.setTimeout(() => callback(viewNow(view)), FRAME_MS);
  return () => timers.clearTimeout(handle);
}

/** Creates the browser frame loop. `doc` decides which window is watched. */
export function createFrameLoop(doc?: Document): FrameLoop {
  const view = (doc ? doc.defaultView : globalThis) as FrameView | null;
  const [base, wantsFrame, runFrame, inFrame] = createCore(
    () => viewNow(view),
    schedule,
    () => {
      pending?.();
      pending = null;
    },
  );
  let pending: ScheduledFrame | null = null;

  function schedule() {
    if (pending === null) pending = scheduleFrame(view, deliver);
  }

  function deliver(time: number) {
    pending = null;
    try {
      runFrame(time);
    } finally {
      if (wantsFrame()) schedule();
    }
  }

  return {
    ...base,
    get running(): boolean {
      return pending !== null || inFrame();
    },
  };
}

/**
 * Creates a loop a test drives by hand: no requestAnimationFrame, no real time.
 * `advance(ms)` delivers frames at a 16 ms cadence, the last one landing exactly
 * on the requested time.
 */
export function createManualFrameLoop(): ManualFrameLoop {
  let time = 0;
  let frames = 0;
  const [base, wantsFrame, runFrame, inFrame] = createCore(() => time);

  const stats: FrameStats = {
    get frames(): number {
      return frames;
    },
    get lastDurationMs(): number {
      return 0;
    },
  };

  return {
    ...base,
    get running(): boolean {
      return inFrame() || wantsFrame();
    },
    advance(ms: number): void {
      if (!Number.isFinite(ms) || ms < 0) {
        throw new RangeError("advance() needs a finite, non-negative duration, received " + ms);
      }
      const target = time + ms;
      while (time < target && wantsFrame()) {
        time = Math.min(time + FRAME_MS, target);
        frames += 1;
        runFrame(time);
      }
      time = target;
    },
    stats,
  };
}

/** The scheduler a frame loop exposes, for code that only needs the clock seam. */
export type { FrameLoop, ManualFrameLoop, Scheduler };
