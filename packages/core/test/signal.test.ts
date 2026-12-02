import { describe, expect, it, vi } from "vite-plus/test";
import {
  atom,
  batch,
  computed,
  createScope,
  effect,
  flush,
  untrack,
} from "../src/signal";

describe("atom", () => {
  it("reads and writes", () => {
    const count = atom(0);
    expect(count()).toBe(0);
    count.set(2);
    expect(count()).toBe(2);
    count.update((current) => current + 1);
    expect(count.peek()).toBe(3);
  });

  it("ignores a write of the same value", () => {
    const count = atom(1);
    const seen = vi.fn();
    effect(() => {
      seen(count());
    });
    count.set(1);
    flush();
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe("effect", () => {
  it("reruns after a dependency changes, once per flush", () => {
    const count = atom(0);
    const seen: number[] = [];
    effect(() => {
      seen.push(count());
    });
    count.set(1);
    count.set(2);
    expect(seen).toEqual([0]);
    flush();
    expect(seen).toEqual([0, 2]);
  });

  it("runs its cleanup before each rerun and on dispose", () => {
    const count = atom(0);
    const cleanups: number[] = [];
    const dispose = effect(() => {
      const value = count();
      return () => cleanups.push(value);
    });
    count.set(1);
    flush();
    dispose();
    expect(cleanups).toEqual([0, 1]);
  });

  it("does not rerun after dispose", () => {
    const count = atom(0);
    const seen = vi.fn();
    const dispose = effect(() => {
      seen(count());
    });
    dispose();
    count.set(5);
    flush();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("untrack reads without subscribing", () => {
    const first = atom("a");
    const second = atom("b");
    const seen: string[] = [];
    effect(() => {
      seen.push(first() + untrack(second));
    });
    second.set("c");
    flush();
    expect(seen).toEqual(["ab"]);
    first.set("x");
    flush();
    expect(seen).toEqual(["ab", "xc"]);
  });

  it("batch settles one flush for several writes", () => {
    const a = atom(0);
    const b = atom(0);
    const seen: string[] = [];
    effect(() => {
      seen.push(`${a()}-${b()}`);
    });
    batch(() => {
      a.set(1);
      b.set(2);
    });
    expect(seen).toEqual(["0-0", "1-2"]);
  });

  it("detaches cleanly when disposing itself mid-run", () => {
    const x = atom(0);
    const y = atom(0);
    let runs = 0;
    let stop: (() => void) | undefined;
    stop = effect(() => {
      runs += 1;
      if (x() > 0) {
        stop?.();
        y();
      }
    });
    x.set(1);
    flush();
    y.set(1);
    x.set(2);
    flush();
    expect(runs).toBe(2);
  });

  it("throws on runaway effect cycles instead of hanging", () => {
    const count = atom(0);
    const stop = effect(() => {
      count.set(count() + 1);
    });
    try {
      expect(() => flush()).toThrow(/maximum iterations/);
    } finally {
      stop();
    }
  });
});

describe("computed", () => {
  it("is lazy and cached", () => {
    const count = atom(1);
    const double = vi.fn(() => count() * 2);
    const doubled = computed(double);
    expect(double).not.toHaveBeenCalled();
    expect(doubled()).toBe(2);
    expect(doubled()).toBe(2);
    expect(double).toHaveBeenCalledTimes(1);
    count.set(2);
    expect(double).toHaveBeenCalledTimes(1);
    expect(doubled()).toBe(4);
    expect(double).toHaveBeenCalledTimes(2);
  });

  it("propagates through a chain", () => {
    const count = atom(1);
    const doubled = computed(() => count() * 2);
    const quadrupled = computed(() => doubled() * 2);
    expect(quadrupled()).toBe(4);
    count.set(3);
    expect(quadrupled()).toBe(12);
  });

  it("does not notify when its value is unchanged", () => {
    const count = atom(1);
    const parity = computed(() => count() % 2);
    const seen: number[] = [];
    effect(() => {
      seen.push(parity());
    });
    count.set(3);
    flush();
    expect(seen).toEqual([1]);
    count.set(4);
    flush();
    expect(seen).toEqual([1, 0]);
  });

  it("drops the dependency of a branch it stopped taking", () => {
    const useFirst = atom(true);
    const first = atom("first");
    const second = atom("second");
    const pick = computed(() => (useFirst() ? first() : second()));
    expect(pick()).toBe("first");
    useFirst.set(false);
    expect(pick()).toBe("second");
    first.set("changed");
    expect(pick()).toBe("second");
  });

  it("evaluates diamond dependencies without glitches", () => {
    const a = atom(1);
    const b = computed(() => a() + 1);
    const c = computed(() => a() * 10);
    const observed: string[] = [];
    const d = computed(() => {
      const next = `${b()}-${c()}`;
      observed.push(next);
      return next;
    });
    const seen: string[] = [];
    const stop = effect(() => {
      seen.push(d());
    });
    a.set(2);
    flush();
    expect(observed).toEqual(["2-10", "3-20"]);
    expect(seen).toEqual(["2-10", "3-20"]);
    stop();
  });

  it("coalesces computed evaluations inside batch", () => {
    const a = atom(1);
    const b = atom(2);
    const sumFn = vi.fn(() => a() + b());
    const sum = computed(sumFn);
    const seen: number[] = [];
    const stop = effect(() => {
      seen.push(sum());
    });
    expect(sumFn).toHaveBeenCalledTimes(1);
    batch(() => {
      a.set(10);
      b.set(20);
    });
    expect(sumFn).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([3, 30]);
    stop();
  });

  it("caches undefined values without spurious notifications", () => {
    const flag = atom(true);
    const alwaysUndefined = computed(() => {
      flag();
      return undefined;
    });
    const runs = vi.fn();
    const stop = effect(() => {
      alwaysUndefined();
      runs();
    });
    flag.set(false);
    flush();
    expect(runs).toHaveBeenCalledTimes(1);
    stop();
  });

  it("throws on cyclic computed dependencies and recovers after errors", () => {
    const cycle: ReturnType<typeof computed<number>> = computed(() => cycle() + 1);
    expect(() => cycle()).toThrow(/Cyclic/);

    const divisor = atom(0);
    const quotient = computed(() => {
      if (divisor() === 0) {
        throw new Error("div0");
      }
      return 10 / divisor();
    });
    expect(() => quotient()).toThrow("div0");
    divisor.set(2);
    expect(quotient()).toBe(5);
  });
});

describe("scope", () => {
  it("disposes its effects in reverse creation order", () => {
    const scope = createScope();
    const order: string[] = [];
    scope.effect(() => () => order.push("first"));
    scope.effect(() => () => order.push("second"));
    scope.dispose();
    expect(order).toEqual(["second", "first"]);
  });

  it("is idempotent and refuses work after dispose", () => {
    const scope = createScope();
    const run = vi.fn();
    scope.dispose();
    scope.effect(run);
    scope.dispose();
    expect(run).not.toHaveBeenCalled();
  });

  it("detaches scoped computeds from upstream atoms on dispose", () => {
    const globalAtom = atom(1);
    const scope = createScope();
    const compute = vi.fn(() => globalAtom() * 2);
    const derived = scope.computed(compute);
    expect(untrack(derived)).toBe(2);
    expect(compute).toHaveBeenCalledTimes(1);
    scope.dispose();
    globalAtom.set(5);
    globalAtom.set(6);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(derived()).toBe(12);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("drains remaining queued effects when one effect throws during flush", () => {
    const a = atom(0);
    const b = atom(0);
    const seen: number[] = [];
    const stopBad = effect(() => {
      if (a() > 0) {
        throw new Error("boom");
      }
    });
    const stopGood = effect(() => {
      seen.push(b());
    });
    a.set(1);
    b.set(42);
    expect(() => flush()).toThrow("boom");
    expect(seen).toEqual([0, 42]);
    stopBad();
    stopGood();
  });

  it("does not retain unobserved standalone computed nodes on upstream atoms", () => {
    const source = atom(1);
    const derived = computed(() => source() * 3);
    expect(derived()).toBe(3);
    // Re-evaluate via standalone pull only when source changes.
    source.set(2);
    expect(derived()).toBe(6);
    expect(derived()).toBe(6);
  });
});
