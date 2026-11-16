// Reactive core: values, derived values and effects, with explicit ownership.
//
// Decisions, in order of how much they shape the rest:
//
// 1. A signal is a function you call. No .value, no proxies, no decorators.
//    Reading is the dependency declaration, so nothing has to stay in sync
//    between a selector and the state it names.
// 2. Writes are synchronous and effects run after them, never during: a write
//    cannot be observed half-applied, and a batch settles once.
// 3. A computed is lazy and cached. It recomputes the next time it is read
//    after one of its sources changed; reading an unchanged graph costs one
//    boolean check.
// 4. Ownership is explicit. Effects belong to a scope and are disposed in
//    reverse creation order. Components are built out of scopes rather than
//    host lifecycles, which is what lets one component run in React, in a
//    custom element, or in a test with no DOM at all.
//
// @stable — follows semver.

export type Cleanup = () => void;

export interface ReadonlySignal<T> {
  (): T;
  /** Reads without subscribing the caller to this signal. */
  peek(): T;
}

export interface Atom<T> extends ReadonlySignal<T> {
  set(value: T): void;
  update(update: (current: T) => T): void;
}

interface Source {
  version: number;
  observers: Set<Observer>;
}

interface Observer {
  dirty: boolean;
  sources: Set<Source>;
  onDirty(): void;
}

let active: Observer | null = null;
let batchDepth = 0;
const pending = new Set<Observer>();
let flushScheduled = false;

function createSource(): Source {
  return { version: 0, observers: new Set() };
}

function markStale(source: Source): void {
  source.version += 1;
  for (const observer of [...source.observers]) {
    observer.onDirty();
  }
}

function depend(source: Source): void {
  if (active) {
    active.sources.add(source);
    source.observers.add(active);
  }
}

function forget(observer: Observer): void {
  for (const source of observer.sources) {
    source.observers.delete(observer);
  }
  observer.sources.clear();
}

function schedule(observer: Observer): void {
  pending.add(observer);
  if (flushScheduled) {
    return;
  }
  flushScheduled = true;
  queueMicrotask(() => {
    if (batchDepth > 0) {
      // An open batch owns the flush.
      flushScheduled = false;
      return;
    }
    flush();
  });
}

/** Runs every effect that a write marked stale. Effects may schedule more
 * effects; the queue drains until quiet. Exported for tests and for hosts
 * that want to settle before painting. */
export function flush(): void {
  flushScheduled = false;
  if (batchDepth > 0) {
    return;
  }
  while (pending.size > 0) {
    const observers = [...pending];
    pending.clear();
    for (const observer of observers) {
      if (observer.dirty) {
        runObserver(observer);
      }
    }
  }
}

function runObserver(observer: Observer): void {
  const effect = observer as EffectObserver;
  effect.dirty = false;
  effect.run();
}

/** Runs fn with writes coalesced into a single flush at the end. */
export function batch(fn: () => void): void {
  batchDepth += 1;
  try {
    fn();
  } finally {
    batchDepth -= 1;
    if (batchDepth === 0) {
      flush();
    }
  }
}

/** Reads fn without subscribing the current observer to what it reads. */
export function untrack<T>(fn: () => T): T {
  const previous = active;
  active = null;
  try {
    return fn();
  } finally {
    active = previous;
  }
}

/** Creates a writable signal. */
export function atom<T>(initial: T): Atom<T> {
  const source = createSource();
  let value = initial;
  const read = (() => {
    depend(source);
    return value;
  }) as Atom<T>;
  read.peek = () => value;
  read.set = (next: T) => {
    if (Object.is(value, next)) {
      return;
    }
    value = next;
    markStale(source);
  };
  read.update = (update: (current: T) => T) => read.set(update(value));
  return read;
}

interface EffectObserver extends Observer {
  run(): void;
}

/**
 * Creates a derived signal.
 *
 * Lazy before the first read — a computed nobody reads costs nothing — and
 * eager afterwards: once it has been read it stays subscribed, recomputes when
 * a source changes, and **only tells its consumers when the value actually
 * differs**. That equality check is what keeps an effect from re-rendering for
 * a change that cancels out (`count % 2` going 1 -> 3), which is the whole
 * reason to pay for eager recomputation.
 */
export function computed<T>(fn: () => T): ReadonlySignal<T> {
  const source = createSource();
  let value: T;
  let ready = false;
  let computing = false;
  let staleAgain = false;

  const observer: Observer = {
    dirty: true,
    sources: new Set(),
    onDirty() {
      if (!ready) {
        return;
      }
      if (computing) {
        staleAgain = true;
        return;
      }
      recompute();
    },
  };

  // A recompute can notify a consumer that writes a source of this same
  // computed, which asks for another recompute. One extra pass is legitimate
  // (the value really did change again); an unbounded one is a dependency cycle
  // and must not hang the tab, so the loop is bounded and the value is left for
  // the next read instead.
  let recomputes = 0;

  function recompute(): void {
    recomputes += 1;
    if (recomputes > 32) {
      staleAgain = false;
      return;
    }
    computing = true;
    staleAgain = false;
    try {
      forget(observer);
      const previous = active;
      active = observer;
      let next: T;
      try {
        next = fn();
      } finally {
        active = previous;
      }
      const changed = !ready || !Object.is(value, next);
      value = next;
      ready = true;
      observer.dirty = false;
      if (changed) {
        markStale(source);
      }
    } finally {
      computing = false;
      if (staleAgain) {
        recompute();
      } else {
        recomputes = 0;
      }
    }
  }

  const read = (() => {
    // Compute before subscribing: a first compute must not notify the reader
    // that caused it.
    if (!ready) {
      recompute();
    }
    depend(source);
    return value;
  }) as ReadonlySignal<T>;

  read.peek = () => {
    const previous = active;
    active = null;
    try {
      return untrack(read);
    } finally {
      active = previous;
    }
  };
  return read;
}

/** Runs fn now, then again after any signal it read changed. Returns a
 * dispose function; the cleanup fn returns runs before each rerun and on
 * dispose. */
export function effect(fn: () => void | Cleanup): Cleanup {
  let cleanup: Cleanup | undefined;
  let disposed = false;
  const observer: EffectObserver = {
    dirty: true,
    sources: new Set(),
    run() {
      if (disposed) {
        return;
      }
      // Cleared before the body reads, so anything the body reads and the
      // next write both see a clean slate; a rerun schedules itself again.
      observer.dirty = false;
      if (cleanup) {
        const previousCleanup = cleanup;
        cleanup = undefined;
        previousCleanup();
      }
      if (disposed) {
        return;
      }
      forget(observer);
      const previousActive = active;
      active = observer;
      try {
        const result = fn();
        if (typeof result === "function") {
          cleanup = result;
        }
      } finally {
        active = previousActive;
      }
    },
    onDirty() {
      if (observer.dirty) {
        return;
      }
      observer.dirty = true;
      schedule(observer);
    },
  };
  observer.run();
  return () => {
    if (disposed) {
      return;
    }
    disposed = true;
    forget(observer);
    pending.delete(observer);
    if (cleanup) {
      const previousCleanup = cleanup;
      cleanup = undefined;
      previousCleanup();
    }
  };
}

export interface Scope {
  /** An effect owned by this scope. */
  effect(fn: () => void | Cleanup): Cleanup;
  /** A computed signal; pure, so it needs no dispose. */
  computed<T>(fn: () => T): ReadonlySignal<T>;
  /** Registers work to stop when the scope disposes. */
  add(cleanup: Cleanup): void;
  /** Disposes owned work in reverse creation order. Idempotent. */
  dispose(): void;
}

/** A lifecycle boundary for effects. Components create one per instance
 * lifetime; adapters dispose it when the instance unmounts. */
export function createScope(): Scope {
  const cleanups: Cleanup[] = [];
  let disposed = false;
  const scope: Scope = {
    effect(fn) {
      if (disposed) {
        return () => {};
      }
      const dispose = effect(fn);
      cleanups.push(dispose);
      return dispose;
    },
    computed(fn) {
      return computed(fn);
    },
    add(cleanup) {
      if (disposed) {
        cleanup();
        return;
      }
      cleanups.push(cleanup);
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      for (let index = cleanups.length - 1; index >= 0; index -= 1) {
        const cleanup = cleanups[index];
        if (cleanup) {
          cleanup();
        }
      }
      cleanups.length = 0;
    },
  };
  return scope;
}
