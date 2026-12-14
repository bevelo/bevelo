// Reactive core: values, derived values and effects, with explicit ownership.
//
// Decisions, in order of how much they shape the rest:
//
// 1. A signal is a function you call. No .value, no proxies, no decorators.
//    Reading is the dependency declaration, so nothing has to stay in sync
//    between a selector and the state it names.
// 2. Writes are synchronous and effects run after them, never during: a write
//    cannot be observed half-applied, and a batch settles once.
// 3. A computed is lazy, cached, and glitch-free (3-state push-pull). Writes
//    mark downstream state without eager recomputation; reads and effect
//    flushes pull only what actually changed, and unobserved computeds detach
//    from upstream sources.
// 4. Ownership is explicit. Effects and scoped computeds belong to a scope and
//    are disposed in reverse creation order. Components are built out of scopes
//    rather than host lifecycles, which is what lets one component run in
//    React, in a custom element, or in a test with no DOM at all.
//
// @stable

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

const enum State {
  CLEAN = 0,
  CHECK = 1,
  DIRTY = 2,
}

const UNSET = Symbol("unset");
const MAX_FLUSH_PASSES = 100;

interface Link {
  dep: SourceNode;
  sub: ObserverNode;
  nextDep: Link | null;
  prevSub: Link | null;
  nextSub: Link | null;
  gen: number;
  depVersion: number;
  subLinked: boolean;
}

interface AtomNode<T = unknown> {
  kind: "atom";
  value: T;
  version: number;
  subs: Link | null;
  subsTail: Link | null;
  lastSub: ObserverNode | null;
  lastGen: number;
}

interface ComputedNode<T = unknown> {
  kind: "computed";
  fn: () => T;
  value: T | typeof UNSET;
  version: number;
  state: State;
  computing: boolean;
  deps: Link | null;
  depsTail: Link | null;
  depGen: number;
  subs: Link | null;
  subsTail: Link | null;
  lastSub: ObserverNode | null;
  lastGen: number;
}

interface EffectNode {
  kind: "effect";
  fn: () => void | Cleanup;
  cleanup: Cleanup | undefined;
  disposed: boolean;
  state: State;
  deps: Link | null;
  depsTail: Link | null;
  depGen: number;
}

type SourceNode = AtomNode<any> | ComputedNode<any>;
type ObserverNode = ComputedNode<any> | EffectNode;

let active: ObserverNode | null = null;
let batchDepth = 0;
let flushScheduled = false;
const pending = /* @__PURE__ */ new Set<EffectNode>();

function attachSubEdge(dep: SourceNode, edge: Link): void {
  if (edge.subLinked) {
    return;
  }
  const prevSub = dep.subsTail;
  edge.prevSub = prevSub;
  edge.nextSub = null;
  edge.subLinked = true;
  dep.subsTail = edge;
  if (prevSub !== null) {
    prevSub.nextSub = edge;
  } else {
    const wasUnobserved = dep.subs === null;
    dep.subs = edge;
    if (wasUnobserved && dep.kind === "computed") {
      reattachUpstream(dep);
    }
  }
}

function detachSubEdge(edge: Link): void {
  if (!edge.subLinked) {
    return;
  }
  const { dep, prevSub, nextSub } = edge;
  if (nextSub !== null) {
    nextSub.prevSub = prevSub;
  } else {
    dep.subsTail = prevSub;
  }
  if (prevSub !== null) {
    prevSub.nextSub = nextSub;
  } else {
    dep.subs = nextSub;
    if (nextSub === null && dep.kind === "computed") {
      detachComputed(dep);
    }
  }
  edge.prevSub = null;
  edge.nextSub = null;
  edge.subLinked = false;
}

function reattachUpstream(node: ComputedNode<any>): void {
  for (let edge = node.deps; edge !== null; edge = edge.nextDep) {
    edge.depVersion = edge.dep.version;
    attachSubEdge(edge.dep, edge);
  }
}

function link(dep: SourceNode, sub: ObserverNode): void {
  const prevDep = sub.depsTail;
  if (prevDep !== null && prevDep.dep === dep) {
    prevDep.depVersion = dep.version;
    attachSubEdge(dep, prevDep);
    return;
  }

  if (dep.lastSub === sub && dep.lastGen === sub.depGen) {
    return;
  }

  const nextDep = prevDep !== null ? prevDep.nextDep : sub.deps;
  if (nextDep !== null && nextDep.dep === dep) {
    nextDep.gen = sub.depGen;
    nextDep.depVersion = dep.version;
    dep.lastSub = sub;
    dep.lastGen = sub.depGen;
    sub.depsTail = nextDep;
    attachSubEdge(dep, nextDep);
    return;
  }

  const prevSub = dep.subsTail;
  if (prevSub !== null && prevSub.sub === sub && prevSub.gen === sub.depGen) {
    prevSub.depVersion = dep.version;
    dep.lastSub = sub;
    dep.lastGen = sub.depGen;
    return;
  }

  // Prevent duplicate edges on non-consecutive re-reads when nested observers overwrote lastSub.
  for (let edge = sub.deps; edge !== nextDep; edge = edge!.nextDep) {
    if (edge!.dep === dep) {
      dep.lastSub = sub;
      dep.lastGen = sub.depGen;
      return;
    }
  }

  const edge: Link = {
    dep,
    sub,
    nextDep,
    prevSub: null,
    nextSub: null,
    gen: sub.depGen,
    depVersion: dep.version,
    subLinked: false,
  };

  dep.lastSub = sub;
  dep.lastGen = sub.depGen;
  sub.depsTail = edge;
  if (prevDep !== null) {
    prevDep.nextDep = edge;
  } else {
    sub.deps = edge;
  }

  attachSubEdge(dep, edge);
}

function unlinkSub(edge: Link): Link | null {
  const nextDep = edge.nextDep;
  detachSubEdge(edge);
  return nextDep;
}

function trimStaleDeps(sub: ObserverNode): void {
  const tail = sub.depsTail;
  let edge = tail !== null ? tail.nextDep : sub.deps;
  while (edge !== null) {
    edge = unlinkSub(edge);
  }
  if (tail !== null) {
    tail.nextDep = null;
  } else {
    sub.deps = null;
  }
}

function detachComputed(node: ComputedNode<any>): void {
  if (node.subs !== null || node.computing) {
    return;
  }
  for (let edge = node.deps; edge !== null; edge = edge.nextDep) {
    detachSubEdge(edge);
  }
}

function schedule(eff: EffectNode): void {
  pending.add(eff);
  if (batchDepth > 0 || flushScheduled) {
    return;
  }
  flushScheduled = true;
  queueMicrotask(flush);
}

function propagate(source: SourceNode, nextState: State): void {
  for (let edge = source.subs; edge !== null; edge = edge.nextSub) {
    const sub = edge.sub;
    if (sub.state >= nextState) {
      continue;
    }
    sub.state = nextState;
    if (sub.kind === "computed") {
      propagate(sub, State.CHECK);
    } else if (!sub.disposed) {
      schedule(sub);
    }
  }
}

function updateComputed(node: ComputedNode<any>): void {
  if (node.state === State.CLEAN) {
    for (let edge = node.deps; edge !== null; edge = edge.nextDep) {
      if (!edge.subLinked) {
        if (edge.dep.kind === "computed") {
          updateComputed(edge.dep);
        }
        if (edge.dep.version !== edge.depVersion) {
          node.state = State.DIRTY;
          break;
        }
      }
    }
    if (node.state === State.CLEAN) {
      return;
    }
  }
  if (node.state === State.CHECK) {
    for (let edge = node.deps; edge !== null; edge = edge.nextDep) {
      if (edge.dep.kind === "computed") {
        updateComputed(edge.dep);
        if ((node.state as State) === State.DIRTY) {
          break;
        }
      }
      if (!edge.subLinked && edge.dep.version !== edge.depVersion) {
        node.state = State.DIRTY;
        break;
      }
    }
  }
  if (node.state !== State.DIRTY) {
    node.state = State.CLEAN;
    return;
  }
  if (node.computing) {
    throw new Error("Cyclic computed dependency detected");
  }

  node.computing = true;
  node.depsTail = null;
  node.depGen += 1;
  const previous = active;
  active = node;
  try {
    const next = node.fn();
    const changed = node.value === UNSET || !Object.is(node.value, next);
    node.value = next;
    node.state = State.CLEAN;
    if (changed) {
      node.version += 1;
      for (let edge = node.subs; edge !== null; edge = edge.nextSub) {
        if (edge.sub.state === State.CHECK) {
          edge.sub.state = State.DIRTY;
        }
      }
    }
  } finally {
    active = previous;
    node.computing = false;
    trimStaleDeps(node);
  }
}

function runEffect(node: EffectNode): void {
  if (node.disposed || node.state === State.CLEAN) {
    return;
  }
  if (node.state === State.CHECK) {
    for (let edge = node.deps; edge !== null; edge = edge.nextDep) {
      if (edge.dep.kind === "computed") {
        updateComputed(edge.dep);
        if ((node.state as State) === State.DIRTY) {
          break;
        }
      }
    }
  }
  if (node.state !== State.DIRTY) {
    node.state = State.CLEAN;
    return;
  }

  if (node.cleanup !== undefined) {
    const previousCleanup = node.cleanup;
    node.cleanup = undefined;
    previousCleanup();
  }
  if (node.disposed) {
    return;
  }

  node.state = State.CLEAN;
  node.depsTail = null;
  node.depGen += 1;
  const previous = active;
  active = node;
  try {
    const result = node.fn();
    if (typeof result === "function") {
      node.cleanup = result;
    }
  } finally {
    active = previous;
    if (node.disposed) {
      node.depsTail = null;
    }
    trimStaleDeps(node);
  }
}

/** Runs every effect that a write marked stale. Effects may schedule more
 * effects; the queue drains until quiet. Exported for tests and for hosts
 * that want to settle before painting. */
export function flush(): void {
  flushScheduled = false;
  if (batchDepth > 0) {
    return;
  }
  let passes = 0;
  let firstError: unknown;
  let hasError = false;
  while (pending.size > 0) {
    passes += 1;
    if (passes > MAX_FLUSH_PASSES) {
      pending.clear();
      throw new Error("Effect flush exceeded maximum iterations");
    }
    if (pending.size === 1) {
      let only: EffectNode | undefined;
      for (const eff of pending) only = eff;
      pending.clear();
      try {
        if (only !== undefined) runEffect(only);
      } catch (error) {
        if (!hasError) {
          hasError = true;
          firstError = error;
        }
      }
      continue;
    }
    const batchList = [...pending];
    pending.clear();
    for (let i = 0; i < batchList.length; i += 1) {
      try {
        runEffect(batchList[i]!);
      } catch (error) {
        if (!hasError) {
          hasError = true;
          firstError = error;
        }
      }
    }
  }
  if (hasError) {
    throw firstError;
  }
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
  const node: AtomNode<T> = {
    kind: "atom",
    value: initial,
    version: 0,
    subs: null,
    subsTail: null,
    lastSub: null,
    lastGen: 0,
  };
  const read = (() => {
    if (active !== null) {
      link(node, active);
    }
    return node.value;
  }) as Atom<T>;
  read.peek = () => node.value;
  read.set = (next: T) => {
    if (Object.is(node.value, next)) {
      return;
    }
    node.value = next;
    node.version += 1;
    propagate(node, State.DIRTY);
  };
  read.update = (update: (current: T) => T) => read.set(update(node.value));
  return read;
}

function createComputedNode<T>(fn: () => T): {
  node: ComputedNode<T>;
  read: ReadonlySignal<T>;
} {
  const node: ComputedNode<T> = {
    kind: "computed",
    fn,
    value: UNSET,
    version: 0,
    state: State.DIRTY,
    computing: false,
    deps: null,
    depsTail: null,
    depGen: 0,
    subs: null,
    subsTail: null,
    lastSub: null,
    lastGen: 0,
  };
  const read = (() => {
    updateComputed(node);
    if (active !== null) {
      link(node, active);
    } else if (node.subs === null) {
      const value = node.value as T;
      detachComputed(node);
      return value;
    }
    return node.value as T;
  }) as ReadonlySignal<T>;
  read.peek = () => untrack(read);
  return { node, read };
}

/** Creates a lazy, glitch-free derived signal. */
export function computed<T>(fn: () => T): ReadonlySignal<T> {
  return createComputedNode(fn).read;
}

/** Runs fn now, then again after any signal it read changed. Returns a
 * dispose function; the cleanup fn returns runs before each rerun and on
 * dispose. */
export function effect(fn: () => void | Cleanup): Cleanup {
  const node: EffectNode = {
    kind: "effect",
    fn,
    cleanup: undefined,
    disposed: false,
    state: State.DIRTY,
    deps: null,
    depsTail: null,
    depGen: 0,
  };
  runEffect(node);
  return () => {
    if (node.disposed) {
      return;
    }
    node.disposed = true;
    pending.delete(node);
    node.depsTail = null;
    trimStaleDeps(node);
    if (node.cleanup !== undefined) {
      const previousCleanup = node.cleanup;
      node.cleanup = undefined;
      previousCleanup();
    }
  };
}

export interface Scope {
  /** An effect owned by this scope. */
  effect(fn: () => void | Cleanup): Cleanup;
  /** A computed signal detached from upstream sources when unobserved on dispose. */
  computed<T>(fn: () => T): ReadonlySignal<T>;
  /** Registers work to stop when the scope disposes. */
  add(cleanup: Cleanup): void;
  /** Disposes owned work in reverse creation order. Idempotent. */
  dispose(): void;
}

/** A lifecycle boundary for effects and scoped computeds. */
export function createScope(): Scope {
  const cleanups: Cleanup[] = [];
  let disposed = false;
  return {
    effect(fn) {
      if (disposed) {
        return () => {};
      }
      const dispose = effect(fn);
      cleanups.push(dispose);
      return dispose;
    },
    computed(fn) {
      const { node, read } = createComputedNode(fn);
      if (!disposed) {
        cleanups.push(() => detachComputed(node));
      }
      return read;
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
      for (let i = cleanups.length - 1; i >= 0; i -= 1) {
        cleanups[i]!();
      }
      cleanups.length = 0;
    },
  };
}
