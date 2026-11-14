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
});
