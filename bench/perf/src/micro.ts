// Engine micro-benchmarks, in Node: the pure drag reducer and the Fenwick size index, with no
// DOM and no framework, so an algorithmic regression shows up here even when a browser run is
// too noisy to see it. Each case runs its op in batches, times each batch with
// performance.now(), and reports ns per op over the measured batches after warmup batches.
// Every op returns a number folded into a checksum, and a second, untimed instance of the
// case replays the same ops: equal checksums prove the timed loop did the work.

import { trackFromRects } from "@bevelo/runtime/geometry";
import { axisOverlap } from "@bevelo/dnd/axis-overlap";
import { editorBlocks } from "@bevelo/dnd/editor-blocks";
import { entityZones } from "@bevelo/dnd/entities";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import { boardZones, dragReducer, idle, noModifiers } from "@bevelo/dnd/state";
import type { DragInput, DragLayout, DragPlugin, DragState, EntityIdentity, ListZone, TreeZone } from "@bevelo/dnd/state";
import { outline } from "@bevelo/dnd/tree";
import { createSizeIndex } from "@bevelo/virtual/core";

export interface MicroCase {
  readonly name: string;
  readonly bound: Bound;
  /** ns per op of each measured batch. */
  readonly samples: number[];
  /** ms of the calibration unit timed right after each measured batch. */
  readonly units: number[];
  readonly checksum: number;
  /** The untimed replay's checksum; equal to `checksum` when the timed ops all ran. */
  readonly expected: number;
}

export interface MicroOptions {
  readonly warmup: number;
  readonly samples: number;
}

/** A fresh instance of a case: op `i` of the sequence, returning a number that depends on its work. */
type Case = () => (i: number) => number;

const ROW = 20;
const MOD = 1_000_000_007;

function listLayout(count: number): DragLayout {
  const keys = Array.from({ length: count }, (_, i) => `k${i}`);
  const at = new Map(keys.map((key, i) => [key, i]));
  const zone: ListZone = {
    kind: "list",
    id: "list",
    axis: "y",
    frame: { x: 0, y: 0, width: 100, height: count * ROW },
    origin: { x: 0, y: 0 },
    track: trackFromRects(keys, (key) => ({ x: 0, y: at.get(key)! * ROW, width: 100, height: ROW }), "y", 1),
  };
  return { zones: [zone] };
}

/** xorshift32, so every run draws the same sequence. */
function draws(seed: number, n: number, scale: number): Int32Array {
  let x = seed;
  return Int32Array.from({ length: n }, () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return Math.floor(((x >>> 0) / 4294967296) * scale);
  });
}

const gapIndex = (state: DragState<"move">): number => (state.phase === "dragging" && state.target?.kind === "gap" ? state.target.index : -1);

function editorLayout(count: number): DragLayout {
  const keys = Array.from({ length: count }, (_, i) => `k${i}`);
  const depthOf = (key: string): number => {
    const at = Number(key.slice(1));
    return at % 10 > 0 && at % 10 < 5 ? 1 : 0;
  };
  const at = new Map(keys.map((key, i) => [key, i]));
  const zone: TreeZone = {
    kind: "tree",
    id: "document",
    axis: "y",
    frame: { x: 0, y: 0, width: 300, height: count * ROW },
    origin: { x: 0, y: 0 },
    track: trackFromRects(
      keys,
      (key) => {
        const depth = depthOf(key);
        return { x: depth * 24, y: at.get(key)! * ROW, width: 300 - depth * 24, height: ROW };
      },
      "y",
      1,
    ),
    indent: 24,
    outline,
    depthOf,
  };
  return { zones: [zone] };
}

function overlappingLayout(count: number): DragLayout {
  const zones: ListZone[] = Array.from({ length: count }, (_, z) => {
    const keys = Array.from({ length: 100 }, (_, i) => `z${z}-k${i}`);
    const at = new Map(keys.map((key, i) => [key, i]));
    return {
      kind: "list",
      id: `z${z}`,
      axis: "y",
      frame: { x: 0, y: 0, width: 300 - z * 5, height: 100 * ROW },
      origin: { x: 0, y: 0 },
      track: trackFromRects(keys, (key) => ({ x: 0, y: at.get(key)! * ROW, width: 100, height: ROW }), "y", 1),
      entity: { type: z % 2 === 0 ? "document" : "board", scope: z % 2 === 0 ? "page" : "board" },
    };
  });
  return { zones };
}

const overlap = overlappingLayout(12);
const overlapEntity: EntityIdentity = { type: "block", scope: "page" };
const overlapRank: EntityZoneRank = (source, target) => {
  if (source?.entity?.type === "block" && target?.type === "board") return 0;
  if (source?.entity?.type === "block" && target?.type === "document") return 1;
  return null;
};

function dragCase(
  input: "pointer" | "keyboard",
  path: (i: number) => DragInput,
  plugins: readonly DragPlugin<"move">[] = [],
  layout: DragLayout = listLayout(1000),
  primary = "k10",
  entity?: EntityIdentity,
): Case {
  const lift: DragInput = {
    type: "start",
    ids: [primary],
    primary,
    input,
    pointer: { x: 50, y: 10 * ROW + 10 },
    layout,
    modifiers: noModifiers,
    ...(entity === undefined ? {} : { entity }),
  };
  return () => {
    const reduce = dragReducer<"move">({ plugins });
    let state: DragState<"move"> = reduce(idle, lift);
    return (i) => {
      state = reduce(state, path(i));
      return gapIndex(state);
    };
  };
}

const COUNT = 100_000;
const rows = draws(7, 1 << 16, COUNT);
const sizes = draws(11, 1 << 16, 97);

/** A 100k-row index with half its rows measured off the estimate. */
function measuredIndex(): ReturnType<typeof createSizeIndex> {
  const index = createSizeIndex({ count: COUNT, estimate: () => 32 });
  for (let i = 0; i < COUNT / 2; i += 1) index.set(rows[i & 0xffff]!, 24 + sizes[i & 0xffff]!);
  return index;
}

const sweep = Array.from({ length: 2000 }, (_, i): DragInput => {
  const t = i < 1000 ? i : 1999 - i;
  return { type: "move", pointer: { x: 50, y: t * ROW + ROW / 2 + (i % 7) } };
});
const next: DragInput = { type: "step", direction: "next" };
const prev: DragInput = { type: "step", direction: "prev" };

/**
 * What a case's time is bound by. A memory-bound op of tens of ns moves with cache contention
 * from other processes far more than the CPU-bound calibration does, so the gate allows it more.
 */
export type Bound = "cpu" | "memory";

const cases: readonly (readonly [name: string, batch: number, make: Case, bound?: Bound])[] = [
  ["dragReducer pointer move, 1,000-row list", 10_000, dragCase("pointer", (i) => sweep[i % sweep.length]!)],
  ["dragReducer axis overlap move, 1,000-row list", 10_000, dragCase("pointer", (i) => sweep[i % sweep.length]!, [axisOverlap()])],
  ["dragReducer board overlap move, 12 overlapping zones", 10_000, dragCase("pointer", (i) => sweep[i % sweep.length]!, [boardZones()], overlap, "z0-k10", overlapEntity)],
  [
    "dragReducer entity overlap move, 12 overlapping zones",
    10_000,
    dragCase("pointer", (i) => sweep[i % sweep.length]!, [entityZones({ rank: overlapRank })], overlap, "z0-k10", overlapEntity),
  ],
  [
    "dragReducer editor blocks move, 1,000-row tree",
    10_000,
    dragCase("pointer", (i) => sweep[i % sweep.length]!, [editorBlocks({ acceptsInterior: (key) => Number(key.slice(1)) % 10 === 0 })], editorLayout(1000)),
  ],
  ["dragReducer keyboard step, 1,000-row list", 9000, dragCase("keyboard", (i) => (i % 1800 < 900 ? next : prev))],
  [
    "Fenwick set (measure), 100k rows",
    200_000,
    () => {
      const index = createSizeIndex({ count: COUNT, estimate: () => 32 });
      return (i) => {
        index.set(rows[i & 0xffff]!, 24 + sizes[i & 0xffff]!);
        return index.sizeOf(rows[(i * 31) & 0xffff]!);
      };
    },
    "memory",
  ],
  [
    "Fenwick offsetOf, 100k rows",
    200_000,
    () => {
      const index = measuredIndex();
      return (i) => index.offsetOf(rows[i & 0xffff]!) % MOD;
    },
    "memory",
  ],
  [
    "Fenwick indexAt (range start), 100k rows",
    200_000,
    () => {
      const index = measuredIndex();
      return (i) => index.indexAt(rows[i & 0xffff]! * 33);
    },
    "memory",
  ],
];

/** A fixed pure-JS workload (sort and Map churn) that fits in cache, in ms. */
function cpuUnit(): number {
  const t0 = performance.now();
  let sink = 0;
  for (let round = 0; round < 2; round += 1) {
    const numbers = Array.from({ length: 20000 }, (_, i) => (i * 7919 + round) % 10007);
    numbers.sort((a, b) => a - b);
    const map = new Map<number, number>();
    for (const n of numbers) map.set(n, (map.get(n) ?? 0) + 1);
    sink += map.size + numbers[round]!;
  }
  if (sink < 0) throw new Error("unreachable");
  return performance.now() - t0;
}

/**
 * Each case's ns per op over its measured batches, and a calibration unit timed right after
 * each batch, so the caller can divide the case's fastest batch by the fastest unit: load on
 * the machine only ever adds time, and the fastest of many short batches is the one it
 * touched least.
 */
export function runMicro({ warmup, samples }: MicroOptions): MicroCase[] {
  return cases.map(([name, batch, make, bound = "cpu"]) => {
    const op = make();
    const measured: number[] = [];
    const units: number[] = [];
    let checksum = 0;
    let i = 0;
    for (let b = 0; b < warmup + samples; b += 1) {
      const t0 = performance.now();
      for (let n = 0; n < batch; n += 1) checksum = (checksum + op(i++)) % MOD;
      const ms = performance.now() - t0;
      const unit = cpuUnit();
      if (b >= warmup) {
        measured.push((ms * 1e6) / batch);
        units.push(unit);
      }
    }
    const replay = make();
    let expected = 0;
    for (let k = 0; k < i; k += 1) expected = (expected + replay(k)) % MOD;
    return { name, bound, samples: measured, units, checksum, expected };
  });
}
