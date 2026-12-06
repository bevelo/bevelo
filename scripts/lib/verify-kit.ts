// Deterministic PRNG, shrinking property generators, and bounded BFS model checking.
// Used directly by workspace test files with zero third-party dependencies.

import { expect } from "vite-plus/test";

/**
 * With VERIFY_KIT_REPORT set to a file path, every forall and exploreModel call
 * appends one JSON line naming the running test and its outcome, so a run can
 * list which invariants were checked exhaustively and which only by sampling.
 */
function reportRun(entry: Record<string, unknown>): void {
  // Reached through globalThis so the kit type-checks in packages without Node types.
  const host = (globalThis as {
    process?: {
      env: Record<string, string | undefined>;
      getBuiltinModule?: (id: string) => unknown;
    };
  }).process;
  const target = host?.env.VERIFY_KIT_REPORT;
  const fs = target ? (host?.getBuiltinModule?.("node:fs") as { appendFileSync(path: string, data: string): void } | undefined) : undefined;
  if (!target || fs === undefined) return;
  let test: string | undefined;
  let file: string | undefined;
  try {
    const state = expect.getState();
    test = state.currentTestName;
    file = state.testPath;
  } catch {
    // Outside a running test there is no name to attach.
  }
  fs.appendFileSync(target, JSON.stringify({ file, test, ...entry }) + "\n");
}

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  /** Float in [min, max). */
  float(min: number, max: number): number;
  /** Boolean with probability p (default 0.5). */
  bool(p?: number): boolean;
  /** Picks one element from a non-empty array. */
  pick<T>(items: readonly T[]): T;
}

/** Creates a deterministic PRNG using mulberry32. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min: number, max: number): number {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    float(min: number, max: number): number {
      return min + next() * (max - min);
    },
    bool(p = 0.5): boolean {
      return next() < p;
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) {
        throw new RangeError("Cannot pick from an empty array");
      }
      return items[Math.floor(next() * items.length)]!;
    },
  };
}

export interface ShrinkCandidate<T> {
  readonly value: T;
  readonly shrink: () => Iterable<ShrinkCandidate<T>>;
}

export interface Arbitrary<T> {
  generate(rng: Rng): ShrinkCandidate<T>;
}

function candidate<T>(value: T, shrink: () => Iterable<ShrinkCandidate<T>>): ShrinkCandidate<T> {
  return { value, shrink };
}

function constant<T>(value: T): Arbitrary<T> {
  return {
    generate: () => candidate(value, function* () {}),
  };
}

function shrinkInt(value: number, target = 0): number[] {
  if (value === target) return [];
  const results: number[] = [target];
  let diff = value - target;
  while (Math.abs(diff) > 1) {
    diff = diff > 0 ? Math.floor(diff / 2) : Math.ceil(diff / 2);
    const step = value - diff;
    if (step !== value && step !== target) {
      results.push(step);
    }
  }
  const oneCloser = value > target ? value - 1 : value + 1;
  if (oneCloser !== target && oneCloser !== value) {
    results.push(oneCloser);
  }
  return [...new Set(results)];
}

function intNode(value: number, min: number, max: number): ShrinkCandidate<number> {
  const clampTarget = min <= 0 && max >= 0 ? 0 : min > 0 ? min : max;
  return candidate(value, function* () {
    for (const next of shrinkInt(value, clampTarget)) {
      if (next >= min && next <= max) {
        yield intNode(next, min, max);
      }
    }
  });
}

function int(min: number, max: number): Arbitrary<number> {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return {
    generate: (rng) => intNode(rng.int(lo, hi), lo, hi),
  };
}

function floatNode(value: number, min: number, max: number): ShrinkCandidate<number> {
  const clampTarget = min <= 0 && max >= 0 ? 0 : min > 0 ? min : max;
  return candidate(value, function* () {
    if (value === clampTarget) return;
    yield floatNode(clampTarget, min, max);
    const rounded = Math.trunc(value);
    if (rounded !== value && rounded >= min && rounded <= max) {
      yield floatNode(rounded, min, max);
    }
    const half = clampTarget + (value - clampTarget) / 2;
    if (half !== value && Math.abs(half - value) > 1e-9 && half >= min && half <= max) {
      yield floatNode(half, min, max);
    }
  });
}

function float(min: number, max: number): Arbitrary<number> {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return {
    generate: (rng) => floatNode(rng.float(lo, hi), lo, hi),
  };
}

function bool(p = 0.5): Arbitrary<boolean> {
  return {
    generate: (rng) => {
      const value = rng.bool(p);
      return candidate(value, function* () {
        if (value) yield candidate(false, function* () {});
      });
    },
  };
}

function oneOf<const T extends readonly Arbitrary<unknown>[]>(
  ...arbs: T
): Arbitrary<T[number] extends Arbitrary<infer U> ? U : never> {
  if (arbs.length === 0) {
    throw new RangeError("gen.oneOf requires at least one arbitrary");
  }
  type Out = T[number] extends Arbitrary<infer U> ? U : never;
  return {
    generate: (rng) => rng.pick(arbs).generate(rng) as ShrinkCandidate<Out>,
  };
}

function pickValue<const T>(values: readonly T[]): Arbitrary<T> {
  if (values.length === 0) {
    throw new RangeError("gen.pick requires at least one value");
  }
  return {
    generate: (rng) => {
      const idx = rng.int(0, values.length - 1);
      const node = (index: number): ShrinkCandidate<T> =>
        candidate(values[index]!, function* () {
          if (index > 0) yield node(0);
          if (index > 1) yield node(index - 1);
        });
      return node(idx);
    },
  };
}

function arrayNode<T>(nodes: readonly ShrinkCandidate<T>[], minLen: number): ShrinkCandidate<T[]> {
  const value = nodes.map((n) => n.value);
  return candidate(value, function* () {
    if (nodes.length > minLen) {
      if (minLen === 0 && nodes.length > 1) {
        yield arrayNode([], minLen);
      }
      const mid = Math.floor(nodes.length / 2);
      if (nodes.length - mid >= minLen && mid > 0) {
        yield arrayNode(nodes.slice(mid), minLen);
        yield arrayNode(nodes.slice(0, nodes.length - mid), minLen);
      }
      for (let i = 0; i < nodes.length; i += 1) {
        const without = [...nodes.slice(0, i), ...nodes.slice(i + 1)];
        if (without.length >= minLen) {
          yield arrayNode(without, minLen);
        }
      }
    }
    for (let i = 0; i < nodes.length; i += 1) {
      for (const shrunkItem of nodes[i]!.shrink()) {
        const replaced = nodes.slice();
        replaced[i] = shrunkItem;
        yield arrayNode(replaced, minLen);
      }
    }
  });
}

function array<T>(item: Arbitrary<T>, minLen = 0, maxLen = 20): Arbitrary<T[]> {
  const lo = Math.max(0, Math.floor(minLen));
  const hi = Math.max(lo, Math.floor(maxLen));
  return {
    generate: (rng) => {
      const len = rng.int(lo, hi);
      const nodes: ShrinkCandidate<T>[] = [];
      for (let i = 0; i < len; i += 1) {
        nodes.push(item.generate(rng));
      }
      return arrayNode(nodes, lo);
    },
  };
}

function string(alphabet: string, minLen = 0, maxLen = 24): Arbitrary<string> {
  if (alphabet.length === 0) {
    throw new RangeError("gen.string requires a non-empty alphabet");
  }
  const chars = [...alphabet];
  return map(array(pickValue(chars), minLen, maxLen), (parts) => parts.join(""));
}

type RecordArbitraries<T extends Record<string, unknown>> = {
  [K in keyof T]: Arbitrary<T[K]>;
};

function recordNode<T extends Record<string, unknown>>(
  keys: readonly (keyof T)[],
  nodes: { [K in keyof T]: ShrinkCandidate<T[K]> },
): ShrinkCandidate<T> {
  const value = {} as T;
  for (const k of keys) {
    value[k] = nodes[k].value;
  }
  return candidate(value, function* () {
    for (const k of keys) {
      for (const shrunkField of nodes[k].shrink()) {
        const nextNodes = { ...nodes, [k]: shrunkField };
        yield recordNode(keys, nextNodes);
      }
    }
  });
}

function record<T extends Record<string, unknown>>(shape: RecordArbitraries<T>): Arbitrary<T> {
  const keys = Object.keys(shape) as (keyof T)[];
  return {
    generate: (rng) => {
      const nodes = {} as { [K in keyof T]: ShrinkCandidate<T[K]> };
      for (const k of keys) {
        nodes[k] = shape[k].generate(rng);
      }
      return recordNode(keys, nodes);
    },
  };
}

function mapNode<A, B>(node: ShrinkCandidate<A>, fn: (value: A) => B): ShrinkCandidate<B> {
  return candidate(fn(node.value), function* () {
    for (const child of node.shrink()) {
      yield mapNode(child, fn);
    }
  });
}

function map<A, B>(arb: Arbitrary<A>, fn: (value: A) => B): Arbitrary<B> {
  return {
    generate: (rng) => mapNode(arb.generate(rng), fn),
  };
}

export const gen = {
  constant,
  int,
  float,
  bool,
  oneOf,
  pick: pickValue,
  array,
  string,
  record,
  map,
};

export interface ForallOptions {
  readonly runs?: number;
  readonly seed?: number;
  readonly maxShrinks?: number;
}

function safeFormat(value: unknown): string {
  try {
    return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? `${v}n` : v));
  } catch {
    return String(value);
  }
}

/**
 * Runs deterministic randomized trials and shrinks any failure to a minimal counterexample.
 * Throw or return false in `predicate` to fail a trial.
 */
export function forall<T>(
  arb: Arbitrary<T>,
  predicate: (value: T) => boolean | void,
  options: ForallOptions = {},
): void {
  const runs = options.runs ?? 200;
  const seed = options.seed ?? 0x5eed1234;
  const maxShrinks = options.maxShrinks ?? 200;
  const rng = createRng(seed);

  const testValue = (value: T): { ok: true } | { ok: false; reason: string } => {
    try {
      const out = predicate(value);
      if (out === false) {
        return { ok: false, reason: "predicate returned false" };
      }
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  };

  for (let run = 0; run < runs; run += 1) {
    const initial = arb.generate(rng);
    const verdict = testValue(initial.value);
    if (verdict.ok) continue;

    let current = initial;
    let currentReason = verdict.reason;
    let shrinks = 0;
    while (shrinks < maxShrinks) {
      let improved = false;
      for (const next of current.shrink()) {
        shrinks += 1;
        const nextVerdict = testValue(next.value);
        if (!nextVerdict.ok) {
          current = next;
          currentReason = nextVerdict.reason;
          improved = true;
          break;
        }
        if (shrinks >= maxShrinks) break;
      }
      if (!improved) break;
    }

    reportRun({ kind: "forall", ok: false, runs: run + 1 });
    throw new Error(
      `Property failed after ${run + 1} run(s) (seed=${seed}, shrinks=${shrinks}). ` +
        `Minimal counterexample: ${safeFormat(current.value)}. Reason: ${currentReason}`,
    );
  }
  reportRun({ kind: "forall", ok: true, runs });
}

export interface StateInvariant<S, A> {
  readonly name: string;
  readonly check: (state: S, prev?: S, action?: A) => boolean | string;
}

export interface ModelSpec<S, A> {
  readonly initial: () => S;
  readonly key: (state: S) => string;
  readonly actions: (state: S) => readonly A[];
  readonly step: (state: S, action: A) => S;
  readonly invariants: readonly StateInvariant<S, A>[];
  readonly maxDepth?: number;
  readonly maxStates?: number;
}

export type ModelCheckResult<A> =
  | {
      readonly ok: true;
      readonly statesExplored: number;
      readonly transitionsChecked: number;
      readonly maxDepthReached: number;
      /**
       * True when the bounds cut nothing off: no state at `maxDepth` had a move left
       * and `maxStates` never dropped a new state. An exhaustive pass is a proof of
       * the invariants over the model; a non-exhaustive pass only covers traces up
       * to the bound.
       */
      readonly exhaustive: boolean;
    }
  | {
      readonly ok: false;
      readonly statesExplored: number;
      readonly transitionsChecked: number;
      readonly violation: string;
      readonly detail: string;
      readonly trace: readonly A[];
    };

/**
 * Exhaustive bounded breadth-first state-space exploration.
 * Returns the shortest action trace violating any invariant, or proves invariants within bounds.
 * `exhaustive` on a passing result says whether the bounds cut anything off.
 */
export function exploreModel<S, A>(spec: ModelSpec<S, A>): ModelCheckResult<A> {
  const result = explore(spec);
  reportRun({
    kind: "model",
    ok: result.ok,
    states: result.statesExplored,
    transitions: result.transitionsChecked,
    exhaustive: result.ok ? result.exhaustive : undefined,
    invariants: spec.invariants.map((inv) => inv.name),
    ...(result.ok ? {} : { violation: result.violation }),
  });
  return result;
}

function explore<S, A>(spec: ModelSpec<S, A>): ModelCheckResult<A> {
  const maxDepth = spec.maxDepth ?? 6;
  const maxStates = spec.maxStates ?? 5000;

  interface QueueEntry {
    readonly state: S;
    readonly depth: number;
    readonly trace: readonly A[];
  }

  const visited = new Set<string>();
  const initialState = spec.initial();
  let statesExplored = 1;
  let transitionsChecked = 0;
  let maxDepthReached = 0;
  let truncated = false;

  for (const inv of spec.invariants) {
    const res = inv.check(initialState);
    if (res !== true) {
      return {
        ok: false,
        statesExplored,
        transitionsChecked,
        violation: inv.name,
        detail: typeof res === "string" ? res : "invariant failed on initial state",
        trace: [],
      };
    }
  }

  visited.add(spec.key(initialState));
  const queue: QueueEntry[] = [{ state: initialState, depth: 0, trace: [] }];
  let head = 0;

  while (head < queue.length) {
    const entry = queue[head]!;
    head += 1;
    if (entry.depth > maxDepthReached) {
      maxDepthReached = entry.depth;
    }
    const actions = spec.actions(entry.state);
    if (entry.depth >= maxDepth) {
      // A state at the depth bound with moves left means the bound may have cut the
      // state space off; the pass then only covers traces up to the bound.
      if (actions.length > 0) truncated = true;
      continue;
    }
    for (const action of actions) {
      const next = spec.step(entry.state, action);
      transitionsChecked += 1;
      const nextTrace = [...entry.trace, action];

      for (const inv of spec.invariants) {
        const res = inv.check(next, entry.state, action);
        if (res !== true) {
          return {
            ok: false,
            statesExplored,
            transitionsChecked,
            violation: inv.name,
            detail: typeof res === "string" ? res : `invariant failed after action ${safeFormat(action)}`,
            trace: nextTrace,
          };
        }
      }

      const nextKey = spec.key(next);
      if (!visited.has(nextKey)) {
        if (visited.size >= maxStates) {
          truncated = true;
          continue;
        }
        visited.add(nextKey);
        statesExplored += 1;
        queue.push({ state: next, depth: entry.depth + 1, trace: nextTrace });
      }
    }
  }

  return {
    ok: true,
    statesExplored,
    transitionsChecked,
    maxDepthReached,
    exhaustive: !truncated,
  };
}
