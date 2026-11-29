// Why and how a change happened: the details every cancellable callback
// receives, and the source of a change no event explains.
//
// A primitive's api builds the object where the reason and event are known,
// passes it through `emit` after the value, and reads `canceled` back: the
// host's `details.cancel()` is what keeps the current state. The kernel's own
// emit path stays argument-shaped — the details object is just another
// argument — so nothing about `definePrimitive` changes.
//
// @stable — follows semver.

/** How the user caused a change. */
export type ChangeSource =
  | "mouse"
  | "touch"
  | "pen"
  | "keyboard"
  | "virtual"
  | "programmatic"
  | "agent";

/**
 * What every `on<Key>Change` callback receives after the new value: why, the
 * event behind it, and `cancel()`/`canceled` to refuse it.
 */
export type ChangeDetails<Reason extends string = string> = {
  /** Why it changed, like `"escape-key"`. */
  readonly reason: Reason;
  /** The DOM event behind it, when one caused the change. */
  readonly event?: unknown;
  /** How the user caused it, for analytics and focus choices. */
  readonly source: ChangeSource;
  /** Stops the change. A controlled component ignores it. */
  readonly cancel: () => void;
  /** Whether `cancel()` was called. */
  readonly canceled: boolean;
};

/** What `onDismissAttempt` receives when `dismissible` refused a dismissal. */
export type DismissAttemptDetails<Reason extends string = string> = {
  readonly reason: Reason;
  readonly event?: unknown;
  readonly source: ChangeSource;
};

/**
 * How a change came about, for a callback's `source` field. A DOM event names
 * its input family; programmatic and cascade changes report themselves.
 */
export function resolveSource(event: unknown): ChangeSource {
  if (event === undefined) {
    return "programmatic";
  }
  const type = (event as { type?: unknown } | null)?.type;
  if (typeof type !== "string") {
    return "virtual";
  }
  if (type.startsWith("key")) {
    return "keyboard";
  }
  if (type.startsWith("touch")) {
    return "touch";
  }
  const pointerType = (event as { pointerType?: unknown } | null)?.pointerType;
  if (typeof pointerType === "string") {
    if (pointerType === "pen") {
      return "pen";
    }
    if (pointerType === "touch") {
      return "touch";
    }
    return "mouse";
  }
  if (type.startsWith("pointer") || type === "click" || type === "dblclick" || type.startsWith("mouse")) {
    return "mouse";
  }
  return "virtual";
}

/**
 * The details a callback receives: `reason`, `event` and `source`, plus
 * `cancel()`/`canceled` to stop the change.
 */
export function createDetails<Reason extends string>(given: {
  readonly reason: Reason;
  readonly event?: unknown;
  readonly source?: ChangeSource | undefined;
}): ChangeDetails<Reason> {
  let canceled = false;
  return {
    reason: given.reason,
    ...(given.event === undefined ? {} : { event: given.event }),
    source: given.source ?? resolveSource(given.event),
    cancel: () => {
      canceled = true;
    },
    get canceled() {
      return canceled;
    },
  };
}

/** The same object without cancel: a dismissal attempt's report. */
export function createDismissAttempt<Reason extends string>(given: {
  readonly reason: Reason;
  readonly event?: unknown;
  readonly source?: ChangeSource | undefined;
}): DismissAttemptDetails<Reason> {
  return {
    reason: given.reason,
    ...(given.event === undefined ? {} : { event: given.event }),
    source: given.source ?? resolveSource(given.event),
  };
}

/** Reasons that mean the user dismissed a layer rather than chose in it. */
const DISMISS_REASONS: ReadonlySet<string> = new Set([
  "escape-key",
  "outside-press",
  "focus-out",
  "window-blur",
  "back",
  "swipe",
]);

/** Whether a reason dismissed a layer. */
export function isDismissal(reason: string): boolean {
  return DISMISS_REASONS.has(reason);
}
