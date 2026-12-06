import { describe, expect, it } from "vite-plus/test";
import { fuzzyMatch, fuzzyScore, rankFuzzy } from "../src/foundation/text-fuzzy";
import { unwatched } from "../src/kernel/keep";
import { definePrimitive } from "../src/primitive";
import { inputPrimitive } from "../src/primitives/input";
import { atom, batch, computed, createScope, effect, flush } from "../src/signal";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";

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

  it("model-checks definePrimitive controlled-field latching and live-key version isolation exhaustively", () => {
    type Action = "update1" | "update2" | "updateUndef" | "set3" | "live0" | "live1";
    const ACTIONS: readonly Action[] = ["update1", "update2", "updateUndef", "set3", "live0", "live1"];
    const probe = definePrimitive<
      { val?: number; wakeTrigger?: boolean },
      { val: number; live: number },
      { setVal(v: number): void; setLive(v: number): void }
    >({
      name: "formal-controlled-probe",
      defaults: { val: 0 },
      controlled: ["val"],
      live: ["live"],
      state: (o) => ({ val: o.val ?? 0, live: 0 }),
      api: ({ set }) => ({
        setVal: (val) => set({ val }),
        setLive: (live) => set({ live }),
      }),
      slots: () => ({}),
    });

    interface ModelState {
      readonly trace: readonly Action[];
      readonly val: number;
      readonly live: number;
      readonly version: number;
      readonly latched: boolean;
      readonly hostVal: number | undefined;
    }

    const replay = (trace: readonly Action[]): ModelState => {
      const inst = probe({});
      let latched = false;
      let hostVal: number | undefined;
      for (const act of trace) {
        if (act === "update1") {
          inst.update({ val: 1 });
          latched = true;
          hostVal = 1;
        } else if (act === "update2") {
          inst.update({ val: 2 });
          latched = true;
          hostVal = 2;
        } else if (act === "updateUndef") {
          inst.update({ val: undefined });
          hostVal = undefined;
        } else if (act === "set3") {
          inst.api.setVal(3);
        } else if (act === "live0") {
          inst.api.setLive(0);
        } else {
          inst.api.setLive(1);
        }
      }
      const snapshot: ModelState = {
        trace,
        val: inst.get().val,
        live: inst.get().live,
        version: inst.version(),
        latched,
        hostVal,
      };
      inst.dispose();
      return snapshot;
    };

    const result = exploreModel<ModelState, Action>({
      maxDepth: 5,
      maxStates: 2000,
      initial: () => replay([]),
      key: (s) => `${s.val}:${s.live}:${s.latched}:${s.hostVal ?? "u"}`,
      actions: () => ACTIONS,
      step: (s, a) => replay([...s.trace, a]),
      invariants: [
        {
          name: "host-controlled-value-wins",
          check: (s) => s.hostVal === undefined || s.val === s.hostVal,
        },
        {
          name: "controlled-latch-never-unlatches-on-undefined",
          check: (next, prev) => {
            if (!prev || !prev.latched) return true;
            return next.latched && next.val !== 3;
          },
        },
        {
          name: "live-key-never-bumps-render-version",
          check: (next, prev, act) => {
            if (!prev || (act !== "live0" && act !== "live1")) return true;
            return next.version === prev.version;
          },
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.statesExplored).toBeGreaterThanOrEqual(10);
      expect(result.exhaustive).toBe(true);
    }
  });

  it("model-checks definePrimitive asleep/wake/keep/release/dispose lifecycle invariants exhaustively", () => {
    type Action = "keep" | "release" | "wake" | "updateOpen" | "dispose";
    const ACTIONS: readonly Action[] = ["keep", "release", "wake", "updateOpen", "dispose"];

    interface LifeState {
      readonly trace: readonly Action[];
      readonly awake: boolean;
      readonly kept: boolean;
      readonly disposed: boolean;
      readonly activeHooks: number;
      readonly count: number;
    }

    const replay = (trace: readonly Action[]): LifeState => {
      let activeHooks = 0;
      const hookProbe = definePrimitive<
        { open?: boolean },
        { count: number },
        { bump(): void }
      >({
        name: "formal-lifecycle-hook-probe",
        defaults: { open: false },
        asleep: (o) => o.open !== true,
        state: () => ({ count: 0 }),
        api: ({ get, set, whenKept }) => {
          whenKept(() => {
            activeHooks += 1;
            return () => {
              activeHooks -= 1;
            };
          });
          return { bump: () => set({ count: get().count + 1 }) };
        },
        slots: () => ({}),
      });
      const inst = unwatched(() => hookProbe({}));
      inst.api.bump();
      let kept = false;
      let disposed = false;
      for (const act of trace) {
        if (act === "keep") {
          inst.keep();
          kept = true;
        } else if (act === "release") {
          inst.release();
          kept = false;
        } else if (act === "wake") {
          inst.wake();
        } else if (act === "updateOpen") {
          inst.update({ open: true });
        } else {
          inst.dispose();
          kept = false;
          disposed = true;
        }
      }
      const state: LifeState = {
        trace,
        awake: inst.isAwake(),
        kept,
        disposed,
        activeHooks,
        count: inst.get().count,
      };
      if (!disposed) inst.dispose();
      return state;
    };

    const result = exploreModel<LifeState, Action>({
      maxDepth: 6,
      maxStates: 2000,
      initial: () => replay([]),
      key: (s) => `${s.awake}:${s.kept}:${s.disposed}:${s.activeHooks}:${s.count}`,
      actions: (s) => (s.disposed ? [] : ACTIONS),
      step: (s, a) => replay([...s.trace, a]),
      invariants: [
        {
          name: "hooks-active-iff-kept-and-awake-and-live",
          check: (s) => s.activeHooks === (s.kept && s.awake && !s.disposed ? 1 : 0),
        },
        {
          name: "strictmode-release-preserves-state",
          check: (s) => s.count === 1,
        },
        {
          name: "disposed-tears-down-hooks",
          check: (s) => !s.disposed || s.activeHooks === 0,
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.exhaustive).toBe(true);
    }
  });

  it("model-checks inputPrimitive IME composition gating and cancelable onChange invariants exhaustively", () => {
    type Action = "compStart" | "inputX" | "enter" | "escape" | "compEndY" | "setAcceptZ" | "setCancelW";
    const ACTIONS: readonly Action[] = ["compStart", "inputX", "enter", "escape", "compEndY", "setAcceptZ", "setCancelW"];
    const fakeTarget = { value: "" };

    interface InputModelState {
      readonly trace: readonly Action[];
      readonly value: string;
      readonly composing: boolean;
      readonly enteredWhileComposing: number;
      readonly clearedWhileComposing: number;
      readonly leakedCanceledValue: boolean;
    }

    const replay = (trace: readonly Action[]): InputModelState => {
      fakeTarget.value = "";
      let composing = false;
      let enteredWhileComposing = 0;
      let clearedWhileComposing = 0;
      let leakedCanceledValue = false;
      let denyNext = false;

      const inst = inputPrimitive({
        defaultValue: "init",
        clearable: true,
        onChange: (_v, details) => {
          if (denyNext) {
            denyNext = false;
            details.cancel();
          }
        },
        onEnter: () => {
          if (composing) enteredWhileComposing += 1;
        },
        onClear: () => {
          if (composing) clearedWhileComposing += 1;
        },
      });
      const on = inst.part("control")!.on;

      for (const act of trace) {
        if (act === "compStart") {
          composing = true;
          on["compositionstart"]?.({ target: fakeTarget } as unknown as Event);
        } else if (act === "inputX") {
          fakeTarget.value = "x";
          on["input"]?.({ target: fakeTarget, isComposing: composing } as unknown as Event);
        } else if (act === "enter") {
          on["keydown"]?.({ key: "Enter", isComposing: composing, keyCode: composing ? 229 : 13, preventDefault: () => {} } as unknown as Event);
        } else if (act === "escape") {
          on["keydown"]?.({ key: "Escape", isComposing: composing, keyCode: composing ? 229 : 27, preventDefault: () => {} } as unknown as Event);
        } else if (act === "compEndY") {
          composing = false;
          fakeTarget.value = "y";
          on["compositionend"]?.({ target: fakeTarget } as unknown as Event);
        } else if (act === "setAcceptZ") {
          inst.api.setValue("z");
        } else if (act === "setCancelW") {
          const before = inst.api.value();
          denyNext = true;
          inst.api.setValue("w");
          if (inst.api.value() !== before) leakedCanceledValue = true;
        }
      }
      const value = inst.api.value();
      inst.dispose();
      return {
        trace,
        value,
        composing,
        enteredWhileComposing,
        clearedWhileComposing,
        leakedCanceledValue,
      };
    };

    const result = exploreModel<InputModelState, Action>({
      maxDepth: 5,
      maxStates: 2000,
      initial: () => replay([]),
      key: (s) => `${s.value}:${s.composing}:${s.enteredWhileComposing}:${s.clearedWhileComposing}:${s.leakedCanceledValue}`,
      actions: () => ACTIONS,
      step: (s, a) => replay([...s.trace, a]),
      invariants: [
        {
          name: "ime-composition-blocks-enter",
          check: (s) => s.enteredWhileComposing === 0,
        },
        {
          name: "ime-composition-blocks-escape-clear",
          check: (s) => s.clearedWhileComposing === 0,
        },
        {
          name: "canceled-change-preserves-value",
          check: (s) => !s.leakedCanceledValue,
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.exhaustive).toBe(true);
    }
  });
});
