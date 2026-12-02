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
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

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
const BEAT_RANK: Readonly<Record<string, number>> = {
  measure: 0,
  input: 1,
  intent: 2,
  curve: 3,
  sample: 4,
  write: 5,
  commit: 6,
};

/** The kind order the frame guarantees, as ranks. */
const READ_RANK = 0;
const COMPUTE_RANK = 1;
const WRITE_RANK = 2;

const NOOP = (): void => {};

/**
 * Assertions run while developing and in tests, and are dropped from a production
 * build. Rejected alternative: always assert -- the checks are two integer compares
 * per job, but a shipped page should not pay even that for a bug its own build cannot
 * contain.
 */
function isDevelopment(): boolean {
  // The property is read in place, not through an alias: a bundler rewrites `import.meta.env`
  // statically, and an alias makes it a dynamic access that the dev runner rejects outright.
  return (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD !== true;
}

const DEV = isDevelopment();

/** One registered job. The beat rank is resolved at registration so the frame path does no string work. */
interface JobRecord {
  readonly job: FrameJob;
  /** Rank of the job's beat. */
  readonly beat: number;
}

/** Where a kind's jobs live, and the beat a job of that kind gets when it names none. */
interface JobSlot {
  readonly kind: JobKind;
  readonly rank: number;
  readonly list: JobRecord[];
  readonly defaultBeat: Beat;
}

function beatRank(beat: Beat): number {
  const rank = BEAT_RANK[beat];
  if (rank === undefined) {
    // Reachable from JavaScript, where a caller's beat is not type-checked. Failing at
    // registration names the offender; accepting it would silently order the job first.
    throw new TypeError("frame job has an unknown beat: " + String(beat));
  }
  return rank;
}

/**
 * The state both loops share: the job lists, the demand flags, the scheduler's
 * callback queue, and the ordered pipeline. The two public loops differ only in how
 * a frame is scheduled, so the pipeline lives here once rather than twice.
 */
interface FrameCore {
  readonly scheduler: Scheduler;
  job(job: FrameJob): () => void;
  request(): void;
  keepAlive(): () => void;
  /** Whether the loop owes another frame. */
  wantsFrame(): boolean;
  readonly inFrame: boolean;
  readonly disposed: boolean;
  /** Runs one frame. Throws whatever a job throws. */
  runFrame(now: number): void;
  /** The loop installs its scheduling hook here; it is called whenever demand appears. */
  onDemand(listener: () => void): void;
  dispose(): void;
}

function createCore(readNow: () => number): FrameCore {
  const reads: JobRecord[] = [];
  const computes: JobRecord[] = [];
  const writes: JobRecord[] = [];

  // Scheduler callbacks due next frame, and the batch the current frame is draining.
  // Two maps, not one, so a callback that asks for another frame cannot also run in
  // this one: "the next frame" means the next frame for every caller.
  let pending = new Map<number, (now: number) => void>();
  let due: Map<number, (now: number) => void> | null = null;
  let nextHandle = 1;

  let keepAlives = 0;
  let requested = false;
  let inFrame = false;
  let disposed = false;
  let demandListener: () => void = NOOP;
  /** Rank of the last pass that ran in this frame; only the dev assertion reads it. */
  let lastRank = -1;

  function ask(): void {
    requested = true;
    demandListener();
  }

  function slotFor(kind: JobKind): JobSlot {
    switch (kind) {
      case "read":
        return { kind, rank: READ_RANK, list: reads, defaultBeat: "measure" };
      case "compute":
        return { kind, rank: COMPUTE_RANK, list: computes, defaultBeat: "sample" };
      case "write":
        return { kind, rank: WRITE_RANK, list: writes, defaultBeat: "write" };
      default:
        throw new TypeError("frame job has an unknown kind: " + String(kind));
    }
  }

  function insert(list: JobRecord[], record: JobRecord): void {
    // Insertion keeps the list sorted, which keeps registration order inside a beat
    // for free. Rejected alternative: sort a copy per frame, which allocates and
    // re-sorts the same list sixty times a second.
    let index = list.length;
    while (index > 0) {
      const previous = list[index - 1];
      if (previous === undefined || previous.beat <= record.beat) break;
      index -= 1;
    }
    list.splice(index, 0, record);
  }

  function job(definition: FrameJob): () => void {
    if (disposed) return NOOP;
    const slot = slotFor(definition.kind);
    const record: JobRecord = {
      job: definition,
      beat: beatRank(definition.beat ?? slot.defaultBeat),
    };
    insert(slot.list, record);
    // Registering is itself a request: a job added while the loop sleeps, or from
    // inside a frame, must get one frame to run in. It is *not* a standing demand --
    // that is what keepAlive is for. Rejected alternative: a registered job keeps the
    // loop awake, which makes an idle page with a settled stage spend a frame every
    // 16 ms forever and makes keepAlive meaningless.
    ask();
    let live = true;
    return () => {
      if (!live) return;
      live = false;
      const index = slot.list.indexOf(record);
      if (index >= 0) slot.list.splice(index, 1);
    };
  }

  function request(): void {
    if (disposed) return;
    ask();
  }

  function keepAlive(): () => void {
    if (disposed) return NOOP;
    keepAlives += 1;
    // A held loop never runs out of demand, but it still has to start.
    demandListener();
    let released = false;
    return () => {
      // Idempotent: releasing twice must not cancel a second caller's hold.
      if (released) return;
      released = true;
      keepAlives -= 1;
    };
  }

  function wantsFrame(): boolean {
    return !disposed && (requested || keepAlives > 0);
  }

  function assertPass(record: JobRecord, kind: JobKind, rank: number): void {
    if (!DEV) return;
    if (record.job.kind !== kind) {
      const name = record.job.name === undefined ? "" : " (job \"" + record.job.name + "\")";
      throw new Error(
        "frame ordering violated: a job registered as \"" +
          record.job.kind +
          "\" ran in the \"" +
          kind +
          "\" pass" +
          name +
          ". A job belongs in the pass its kind names: read measures, compute calculates, write mutates.",
      );
    }
    if (rank < lastRank) {
      throw new Error(
        "frame ordering violated: the \"" +
          kind +
          "\" pass ran after a later pass. The frame runs every read job, then every compute job, " +
          "then every write job; an interleaved pass would let a write precede a read.",
      );
    }
    lastRank = rank;
  }

  function runPass(records: readonly JobRecord[], now: number, kind: JobKind, rank: number): void {
    for (const record of records) {
      // A job may throw: it propagates, because swallowing it would hide a broken
      // animation behind a loop that looks healthy. A job may dispose the loop: the
      // rest of the frame is abandoned rather than half-run.
      if (disposed) return;
      assertPass(record, kind, rank);
      record.job.run(now);
    }
  }

  function runCallbacks(batch: Map<number, (now: number) => void>, now: number): void {
    for (const [handle, callback] of batch) {
      if (disposed) return;
      // Delete before invoking: a callback that cancels itself must not run twice.
      batch.delete(handle);
      callback(now);
    }
  }

  function runFrame(now: number): void {
    if (disposed) return;
    // Consume the demand this frame is paying for *before* any job runs: a job that
    // asks during the frame is asking for the next one, which is what lets a settled
    // loop go back to sleep instead of spinning.
    requested = false;
    inFrame = true;
    lastRank = -1;
    // One snapshot of all three lists at frame start: a job registered mid-frame
    // belongs to the next frame, and a job unsubscribed mid-frame still runs the frame
    // it was registered for -- its owner cannot make another job skip by unsubscribing.
    const frameReads = reads.slice();
    const frameComputes = computes.slice();
    const frameWrites = writes.slice();
    // Callbacks requested before this frame ran are the ones this frame delivers; a
    // request made while the frame runs waits for the next one.
    const batch = pending;
    pending = new Map();
    due = batch;
    try {
      runPass(frameReads, now, "read", READ_RANK);
      // Scheduler callbacks sit between the reads and the computes. They are code that
      // only knows the clock seam, so they could write; running them after every read
      // means such a write cannot force a reflow inside the pass built to prevent one,
      // and running them before the computes means a compute sees what they produced.
      // Rejected alternative: run them first -- simpler, and it would let a clock
      // callback's DOM write precede every read of the frame.
      runCallbacks(batch, now);
      runPass(frameComputes, now, "compute", COMPUTE_RANK);
      runPass(frameWrites, now, "write", WRITE_RANK);
    } finally {
      due = null;
      inFrame = false;
    }
  }

  const scheduler: Scheduler = {
    now: readNow,
    request(callback: (now: number) => void): number {
      const handle = nextHandle;
      nextHandle += 1;
      if (!disposed) {
        pending.set(handle, callback);
        ask();
      }
      return handle;
    },
    cancel(handle: number): void {
      // The loop's own frame request is a private handle that never enters these maps,
      // so a cancel can only ever reach a callback a caller scheduled. Rejected
      // alternative: hand the raw requestAnimationFrame id out -- it shares an id space
      // with the loop's request, so a cancel could kill the loop itself.
      pending.delete(handle);
      due?.delete(handle);
    },
  };

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    requested = false;
    keepAlives = 0;
    demandListener = NOOP;
    reads.length = 0;
    computes.length = 0;
    writes.length = 0;
    pending.clear();
    due = null;
  }

  return {
    scheduler,
    job,
    request,
    keepAlive,
    wantsFrame,
    runFrame,
    dispose,
    onDemand(listener: () => void): void {
      demandListener = listener;
    },
    get inFrame(): boolean {
      return inFrame;
    },
    get disposed(): boolean {
      return disposed;
    },
  };
}

/** The bit of a Window the loop needs, so a test can pass a view with no DOM at all. */
interface FrameView {
  requestAnimationFrame?(callback: (time: number) => void): number;
  cancelAnimationFrame?(handle: number): void;
  setTimeout?(handler: () => void, milliseconds: number): number;
  clearTimeout?(handle: number): void;
  performance?: { now(): number };
}

/** A frame that is waiting to be delivered, and how to take it back. */
interface ScheduledFrame {
  cancel(): void;
}

function resolveView(doc?: Document): FrameView | null {
  if (doc) return doc.defaultView as FrameView | null;
  // No document: a test or a worker. The global object is the view the caller means.
  return globalThis as FrameView;
}

/**
 * The loop's clock. performance.now() is the only clock requestAnimationFrame also
 * uses, so mixing Date.now() into the same loop would produce negative deltas on a
 * long frame. Date.now() is the fallback for a view that has no clock at all.
 */
function viewNow(view: FrameView | null): number {
  const clock = view?.performance;
  if (clock) return clock.now();
  return Date.now();
}

function timerSource(view: FrameView | null): {
  set(handler: () => void, milliseconds: number): number;
  clear(handle: number): void;
} {
  if (view?.setTimeout && view.clearTimeout) {
    return { set: view.setTimeout.bind(view), clear: view.clearTimeout.bind(view) };
  }
  return {
    set: globalThis.setTimeout.bind(globalThis),
    clear: globalThis.clearTimeout.bind(globalThis),
  };
}

function scheduleFrame(view: FrameView | null, callback: (time: number) => void): ScheduledFrame {
  const requestFrame = view?.requestAnimationFrame;
  const cancelFrame = view?.cancelAnimationFrame;
  if (requestFrame && cancelFrame) {
    const handle = requestFrame.call(view, callback);
    return { cancel: () => cancelFrame.call(view, handle) };
  }
  // No requestAnimationFrame: a 16 ms timer is the same cadence one tick late, which is
  // the best a worker or a test double can promise. The timestamp is read from the view
  // so the job still receives a monotonic clock.
  const timers = timerSource(view);
  const handle = timers.set(() => callback(viewNow(view)), FRAME_MS);
  return { cancel: () => timers.clear(handle) };
}

/** Creates the browser frame loop. `doc` decides which window is watched. */
export function createFrameLoop(doc?: Document): FrameLoop {
  const view = resolveView(doc);
  const core = createCore(() => viewNow(view));
  let pending: ScheduledFrame | null = null;

  function schedule(): void {
    if (core.disposed || pending !== null) return;
    pending = scheduleFrame(view, deliver);
  }

  function deliver(time: number): void {
    pending = null;
    try {
      core.runFrame(time);
    } finally {
      // Re-arm only on demand: a settled page runs zero frames, which is the whole
      // difference between this loop and a permanent requestAnimationFrame chain. A
      // throwing job still gets here, so the loop is never left stuck "running".
      if (!core.disposed && core.wantsFrame()) schedule();
    }
  }

  core.onDemand(schedule);

  return {
    scheduler: core.scheduler,
    job: core.job,
    request: core.request,
    keepAlive: core.keepAlive,
    get running(): boolean {
      return pending !== null || core.inFrame;
    },
    dispose(): void {
      core.dispose();
      pending?.cancel();
      pending = null;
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
  const core = createCore(() => time);

  const stats: FrameStats = {
    get frames(): number {
      return frames;
    },
    // There is no wall clock on a manual loop. Reporting a real duration would make a
    // test compare two unrelated clocks; the timestamp the jobs receive is the number
    // that matters here.
    get lastDurationMs(): number {
      return 0;
    },
  };

  return {
    scheduler: core.scheduler,
    job: core.job,
    request: core.request,
    keepAlive: core.keepAlive,
    get running(): boolean {
      // Nothing is ever "scheduled" without advance() to deliver it, so demand counts
      // as running: a frame is owed and the next advance will pay it.
      return core.inFrame || core.wantsFrame();
    },
    dispose(): void {
      core.dispose();
    },
    advance(ms: number): void {
      // Rejected alternative: silently ignore a nonsense duration. A clock that
      // swallows it hides the caller bug for the rest of the test.
      if (!Number.isFinite(ms) || ms < 0) {
        throw new RangeError("advance() needs a finite, non-negative duration, received " + ms);
      }
      const target = time + ms;
      while (time < target && core.wantsFrame()) {
        time = Math.min(time + FRAME_MS, target);
        frames += 1;
        core.runFrame(time);
      }
      // Time lands on the target even when nothing was delivered: the next request
      // must start from the timestamp its caller asked for, not from the last frame.
      time = target;
    },
    stats: stats,
  };
}

/** The scheduler a frame loop exposes, for code that only needs the clock seam. */
export type { FrameLoop, ManualFrameLoop, Scheduler };
