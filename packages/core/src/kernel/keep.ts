// Unified instance lifecycle: separates creation (SSR-safe and StrictMode
// throwaway-safe) from browser keeping, release (e.g. React <Activity>), and
// final destruction.
//
// @stable

type Start = () => (() => void) | void;

interface Lifecycle {
  readonly starts: Start[];
  stops: (() => void)[] | undefined;
  readonly destroys: (() => void)[];
  destroyed: boolean;
}

const lifecycles = /* @__PURE__ */ new WeakMap<object, Lifecycle>();
let making: Lifecycle | undefined;
let deferring = false;
let destroying = 0;

/** Run `fn` inside a teardown guard so aborted gestures do not commit changes. */
export function whileDestroying(fn: () => void): void {
  destroying += 1;
  try {
    fn();
  } finally {
    destroying -= 1;
  }
}

/** Whether a lifecycle teardown (`destroyInstance`) is currently executing. */
export function isDestroying(): boolean {
  return destroying > 0;
}

/**
 * Create an instance with its own lifecycle record. In a browser (outside
 * `unwatched` or a nested `withLifecycle`), it is kept immediately; on a server
 * or inside `unwatched`, `whenKept` work waits until the adapter calls `keep`.
 */
export function withLifecycle<T extends object>(make: () => T): T {
  const outer = making;
  const lifecycle: Lifecycle = {
    starts: [],
    stops: undefined,
    destroys: [],
    destroyed: false,
  };
  making = lifecycle;
  let instance: T;
  try {
    instance = make();
  } finally {
    making = outer;
  }
  lifecycles.set(instance, lifecycle);
  if (outer !== undefined) {
    outer.starts.push(() => {
      keepInstance(instance);
      return () => releaseInstance(instance);
    });
  } else if (!deferring && typeof document !== "undefined") {
    keepInstance(instance);
  }
  return instance;
}

/** Whether execution is currently inside an `unwatched` block. */
export function isUnwatched(): boolean {
  return deferring;
}

/**
 * Execute `make` without automatically calling `keepInstance` in the browser.
 * Used by adapters like React where render may discard throwaway instances
 * under StrictMode or concurrent transitions.
 */
export function unwatched<T>(make: () => T): T {
  const outer = deferring;
  deferring = true;
  try {
    return make();
  } finally {
    deferring = outer;
  }
}

/**
 * Register work that runs while the instance is kept by a host (and stops when
 * released or destroyed). Must be called synchronously inside `withLifecycle`.
 */
export function whenKept(start: Start): void {
  if (making === undefined) {
    return;
  }
  making.starts.push(start);
}

/**
 * Register cleanup that runs once when the instance is permanently destroyed.
 * If called outside `withLifecycle`, returns a no-op registration.
 */
export function onLifecycleDestroy(cleanup: () => void): void {
  if (making === undefined) {
    return;
  }
  making.destroys.push(cleanup);
}

/** Start all `whenKept` hooks for `instance` if not already kept or destroyed. */
export function keepInstance(instance: object): void {
  const lifecycle = lifecycles.get(instance);
  if (lifecycle === undefined || lifecycle.destroyed || lifecycle.stops !== undefined) {
    return;
  }
  const stops: (() => void)[] = [];
  lifecycle.stops = stops;
  for (const start of lifecycle.starts) {
    const stop = start();
    if (typeof stop === "function") {
      stops.push(stop);
    }
  }
}

/** Stop all active `whenKept` hooks without destroying instance state. */
export function releaseInstance(instance: object): void {
  const lifecycle = lifecycles.get(instance);
  if (lifecycle === undefined || lifecycle.stops === undefined) {
    return;
  }
  const stops = lifecycle.stops;
  lifecycle.stops = undefined;
  for (let index = stops.length - 1; index >= 0; index -= 1) {
    stops[index]?.();
  }
}

/** Permanently release `whenKept` hooks and run `onLifecycleDestroy` callbacks. */
export function destroyInstance(instance: object): void {
  const lifecycle = lifecycles.get(instance);
  if (lifecycle === undefined || lifecycle.destroyed) {
    return;
  }
  lifecycle.destroyed = true;
  releaseInstance(instance);
  whileDestroying(() => {
    for (let index = lifecycle.destroys.length - 1; index >= 0; index -= 1) {
      lifecycle.destroys[index]?.();
    }
  });
}
