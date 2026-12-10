// A/B query benchmarks: the same cache, observer, hashing and update work through
// @bevelo/query and @tanstack/query-core, interleaved in one Node process.

import {
  QueryClient as BeveloQueryClient,
  QueryObserver as BeveloQueryObserver,
  QueriesObserver as BeveloQueriesObserver,
  createManualClock,
  createManualSignal,
  keepEqual,
  serializeKey,
} from "@bevelo/query";
import type { QueryKey } from "@bevelo/query";
import {
  QueryClient as TanQueryClient,
  QueryObserver as TanQueryObserver,
  QueriesObserver as TanQueriesObserver,
  hashKey,
  replaceEqualDeep,
} from "@tanstack/query-core";

export interface QueryCompareCase {
  readonly name: string;
  readonly loops: number;
  readonly ours: () => (i: number) => number;
  readonly tanstack: () => (i: number) => number;
}

const KEYS: readonly QueryKey[] = Array.from({ length: 16 }, (_, idx) =>
  idx % 2 === 0
    ? ["users", idx, true]
    : ["posts", { page: idx, sort: "asc", filter: idx & 3 }],
);

const OBSERVER_OPTIONS = () => ({
  queryKey: ["item", 1] as const,
  queryFn: () => ({ count: 42 }),
  staleTime: Infinity,
});

const ROW_SPECS = () =>
  Array.from({ length: 50 }, (_, k) => ({
    queryKey: ["row", k] as const,
    queryFn: () => ({ value: 1 }),
    staleTime: Infinity,
  }));

function beveloClient(): BeveloQueryClient {
  return new BeveloQueryClient({
    clock: createManualClock(1_000),
    online: createManualSignal(true),
    focus: createManualSignal(true),
  });
}

const cases: readonly QueryCompareCase[] = [
  {
    name: "serialize/hash key (16 mixed keys)",
    loops: 40_000,
    ours: () => (i) => serializeKey(KEYS[i & 15]!).length,
    tanstack: () => (i) => hashKey(KEYS[i & 15]!).length,
  },
  {
    name: "observer setOptions + current result (no-op)",
    loops: 20_000,
    ours: () => {
      const client = beveloClient();
      client.setQueryData(["item", 1], { count: 42 }, { updatedAt: 1_000 });
      const observer = new BeveloQueryObserver(client, OBSERVER_OPTIONS());
      observer.subscribe(() => undefined);
      return (i) => {
        observer.setOptions(OBSERVER_OPTIONS());
        const result = observer.getCurrentResult();
        return (result.data as { readonly count: number }).count + (i & 1);
      };
    },
    tanstack: () => {
      const client = new TanQueryClient();
      client.setQueryData(["item", 1], { count: 42 });
      const observer = new TanQueryObserver(client, OBSERVER_OPTIONS());
      observer.subscribe(() => undefined);
      return (i) => {
        observer.setOptions(OBSERVER_OPTIONS());
        const result = observer.getCurrentResult();
        return (result.data as { readonly count: number }).count + (i & 1);
      };
    },
  },
  {
    name: "50-query observer setQueries + current result",
    loops: 400,
    ours: () => {
      const client = beveloClient();
      for (let k = 0; k < 50; k += 1) client.setQueryData(["row", k], { value: k + 1 }, { updatedAt: 1_000 });
      const observer = new BeveloQueriesObserver(client, ROW_SPECS());
      observer.subscribe(() => undefined);
      return () => {
        observer.setQueries(ROW_SPECS());
        const result = observer.getCurrentResult();
        return result.length + ((result[49]?.data as { readonly value: number } | undefined)?.value ?? 0);
      };
    },
    tanstack: () => {
      const client = new TanQueryClient();
      for (let k = 0; k < 50; k += 1) client.setQueryData(["row", k], { value: k + 1 });
      const observer = new TanQueriesObserver(client, ROW_SPECS());
      observer.subscribe(() => undefined);
      return () => {
        observer.setQueries(ROW_SPECS());
        const result = observer.getCurrentResult();
        return result.length + ((result[49]?.data as { readonly value: number } | undefined)?.value ?? 0);
      };
    },
  },
  {
    name: "cache find 1,000 entries (20 hits)",
    loops: 2_000,
    ours: () => {
      const client = beveloClient();
      for (let g = 0; g < 50; g += 1) {
        for (let m = 0; m < 20; m += 1) client.setQueryData([`group-${g}`, m], m + 1, { updatedAt: 1_000 });
      }
      return (i) => client.getQueryCache().findAll({ queryKey: [`group-${i % 50}`] }).length;
    },
    tanstack: () => {
      const client = new TanQueryClient();
      for (let g = 0; g < 50; g += 1) {
        for (let m = 0; m < 20; m += 1) client.setQueryData([`group-${g}`, m], m + 1);
      }
      return (i) => client.getQueryCache().findAll({ queryKey: [`group-${i % 50}`] }).length;
    },
  },
  {
    name: "cache set/get one of 1,000 entries",
    loops: 10_000,
    ours: () => {
      const client = beveloClient();
      for (let k = 0; k < 1_000; k += 1) client.setQueryData(["item", k], k, { updatedAt: 1_000 });
      return (i) => {
        const key = ["item", i % 1_000];
        client.setQueryData(key, i, { updatedAt: 1_000 });
        return (client.getQueryData(key) as number | undefined) ?? 0;
      };
    },
    tanstack: () => {
      const client = new TanQueryClient();
      for (let k = 0; k < 1_000; k += 1) client.setQueryData(["item", k], k);
      return (i) => {
        const key = ["item", i % 1_000];
        client.setQueryData(key, i);
        return (client.getQueryData(key) as number | undefined) ?? 0;
      };
    },
  },
  {
    name: "structural sharing (50-item payload)",
    loops: 4_000,
    ours: () => {
      const prev = {
        items: Array.from({ length: 50 }, (_, idx) => ({ id: idx, name: `n${idx}`, active: (idx & 1) === 0 })),
        meta: { page: 1, total: 50 },
      };
      const next = {
        items: [
          { id: 0, name: "changed", active: true },
          ...Array.from({ length: 49 }, (_, idx) => ({ id: idx + 1, name: `n${idx + 1}`, active: ((idx + 1) & 1) === 0 })),
        ],
        meta: { page: 1, total: 50 },
      };
      return () => (keepEqual(prev, next) === prev ? 1 : 0);
    },
    tanstack: () => {
      const prev = {
        items: Array.from({ length: 50 }, (_, idx) => ({ id: idx, name: `n${idx}`, active: (idx & 1) === 0 })),
        meta: { page: 1, total: 50 },
      };
      const next = {
        items: [
          { id: 0, name: "changed", active: true },
          ...Array.from({ length: 49 }, (_, idx) => ({ id: idx + 1, name: `n${idx + 1}`, active: ((idx + 1) & 1) === 0 })),
        ],
        meta: { page: 1, total: 50 },
      };
      return () => (replaceEqualDeep(prev, next) === prev ? 1 : 0);
    },
  },
];

function measure(setup: () => (i: number) => number, loops: number): { median: number; checksum: number } {
  const fn = setup();
  const samples: number[] = [];
  let checksum = 0;
  for (let run = 0; run < 17; run += 1) {
    const start = performance.now();
    for (let i = 0; i < loops; i += 1) checksum += fn(i);
    const elapsed = performance.now() - start;
    if (run >= 2) samples.push((elapsed * 1_000_000) / loops);
  }
  samples.sort((a, b) => a - b);
  return { median: samples[Math.floor(samples.length / 2)]!, checksum };
}

export function runQueryComparison(): readonly {
  readonly name: string;
  readonly loops: number;
  readonly ours: number;
  readonly tanstack: number;
  readonly oursChecksum: number;
  readonly tanstackChecksum: number;
}[] {
  return cases.map((entry) => {
    const ours = measure(entry.ours, entry.loops);
    const tanstack = measure(entry.tanstack, entry.loops);
    return {
      name: entry.name,
      loops: entry.loops,
      ours: Math.round(ours.median * 100) / 100,
      tanstack: Math.round(tanstack.median * 100) / 100,
      oursChecksum: ours.checksum,
      tanstackChecksum: tanstack.checksum,
    };
  });
}
