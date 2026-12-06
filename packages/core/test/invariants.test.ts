import { describe, expect, it } from "vite-plus/test";
import { fuzzyMatch, fuzzyScore, rankFuzzy } from "../src/foundation/text-fuzzy";
import { atom, batch, computed, createScope, effect, flush } from "../src/signal";
import { forall, gen } from "../../../scripts/lib/verify-kit";

describe("core signal and fuzzy invariants", () => {
  it("signal DAGs match brute-force recomputation oracle with zero glitches", () => {
    type DagOp =
      | { readonly kind: "setA"; readonly v: number }
      | { readonly kind: "setB"; readonly v: number }
      | { readonly kind: "setCond"; readonly v: boolean }
      | { readonly kind: "detachEffect" }
      | { readonly kind: "reattachRead" };

    const opGen: ReturnType<typeof gen.oneOf> = gen.oneOf(
      gen.record({ kind: gen.constant("setA" as const), v: gen.int(-5, 5) }),
      gen.record({ kind: gen.constant("setB" as const), v: gen.int(-5, 5) }),
      gen.record({ kind: gen.constant("setCond" as const), v: gen.bool() }),
      gen.record({ kind: gen.constant("detachEffect" as const) }),
      gen.record({ kind: gen.constant("reattachRead" as const) }),
    );

    forall(gen.array(opGen, 1, 25), (ops) => {
      let modelA = 1;
      let modelB = 2;
      let modelCond = true;

      const a = atom(modelA);
      const b = atom(modelB);
      const cond = atom(modelCond);

      // Diamond + non-consecutive re-read (reads `a` before and after `left`) + dynamic branch
      const left = computed(() => a() * 3 + b());
      const right = computed(() => (cond() ? a() + 10 : b() * 2));
      const joined = computed(() => {
        const x = a();
        const l = left();
        const y = a(); // non-consecutive re-read of atom `a`
        const r = right();
        return x + l + y + r;
      });

      const oracle = (): number => {
        const l = modelA * 3 + modelB;
        const r = modelCond ? modelA + 10 : modelB * 2;
        return modelA + l + modelA + r;
      };

      let observed = 0;
      let glitchDetected = false;
      const scope = createScope();
      let stop = scope.effect(() => {
        observed = joined();
        if (observed !== oracle()) {
          glitchDetected = true;
        }
      });

      expect(observed).toBe(oracle());

      for (const raw of ops as readonly DagOp[]) {
        if (raw.kind === "setA") {
          modelA = raw.v;
          a.set(raw.v);
        } else if (raw.kind === "setB") {
          modelB = raw.v;
          b.set(raw.v);
        } else if (raw.kind === "setCond") {
          modelCond = raw.v;
          cond.set(raw.v);
        } else if (raw.kind === "detachEffect") {
          stop();
        } else if (raw.kind === "reattachRead") {
          // Reading detached computed, then attaching a fresh effect
          expect(joined()).toBe(oracle());
          stop();
          stop = effect(() => {
            observed = joined();
            if (observed !== oracle()) {
              glitchDetected = true;
            }
          });
        }
        flush();
        expect(glitchDetected).toBe(false);
        expect(joined()).toBe(oracle());
      }

      stop();
      scope.dispose();
    });
  });

  it("batched multi-write diamond settles once without transient intermediate reads", () => {
    forall(gen.record({ x: gen.int(-20, 20), y: gen.int(-20, 20) }), ({ x, y }) => {
      const a = atom(0);
      const b = atom(0);
      const sum = computed(() => a() + b());
      const seen: number[] = [];
      const stop = effect(() => {
        seen.push(sum());
      });
      batch(() => {
        a.set(x);
        b.set(y);
      });
      if (x + y !== 0) {
        expect(seen).toEqual([0, x + y]);
      } else {
        expect(seen).toEqual([0]);
      }
      stop();
    });
  });

  it("fuzzyScore, fuzzyMatch, and rankFuzzy preserve score bounds, sorted non-overlapping ranges, and limit invariants", () => {
    const textGen = gen.string("abcde ABCDE_-éè01", 0, 24);
    const queryGen = gen.string("abc ABCeé", 0, 6);

    forall(
      gen.record({
        texts: gen.array(textGen, 0, 12),
        query: queryGen,
        limit: gen.int(0, 8),
      }),
      ({ texts, query, limit }) => {
        for (const text of texts) {
          const hit = fuzzyMatch(text, query);
          expect(fuzzyScore(text, query)).toBe(hit.score);
          expect(hit.score).toBeGreaterThanOrEqual(0);
          expect(hit.score).toBeLessThanOrEqual(1);
          let prevEnd = -1;
          for (const span of hit.ranges) {
            expect(span.start).toBeGreaterThanOrEqual(0);
            expect(span.end).toBeGreaterThan(span.start);
            expect(span.end).toBeLessThanOrEqual(text.length);
            expect(span.start).toBeGreaterThan(prevEnd);
            prevEnd = span.end;
          }
          if (hit.score === 0) {
            expect(hit.ranges).toEqual([]);
          }
        }

        const ranked = rankFuzzy(texts, query, (s) => s, { limit });
        expect(ranked.length).toBeLessThanOrEqual(limit);
        for (let i = 1; i < ranked.length; i += 1) {
          expect(ranked[i - 1]!.score).toBeGreaterThanOrEqual(ranked[i]!.score);
        }
      },
    );
  });
});
