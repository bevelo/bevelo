// The engine store: a reducer behind get/subscribe that notifies only on a new state reference.

import { describe, expect, it, vi } from "vite-plus/test";
import { createStore, notifyEach, notifyListeners } from "../src/pure/store";

type Event = { type: "add"; by: number } | { type: "noop" } | { type: "same-shape" };

function counter() {
  return createStore<{ count: number }, Event>((state, event) => {
    if (event.type === "add") return { count: state.count + event.by };
    if (event.type === "same-shape") return { count: state.count };
    return state;
  }, { count: 0 });
}

describe("createStore", () => {
  it("notifies synchronously on a new reference and keeps get() identity otherwise", () => {
    const store = counter();
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.get();

    store.dispatch({ type: "noop" });
    expect(listener).not.toHaveBeenCalled();
    expect(store.get()).toBe(before);

    store.dispatch({ type: "add", by: 2 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ count: 2 });
  });

  it("notifies for a new reference even when the value is equal", () => {
    const store = counter();
    const listener = vi.fn();
    store.subscribe(listener);
    store.dispatch({ type: "same-shape" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("stops notifying after unsubscribe, which is idempotent", () => {
    const store = counter();
    const kept = vi.fn();
    const dropped = vi.fn();
    store.subscribe(kept);
    const unsubscribe = store.subscribe(dropped);
    unsubscribe();
    unsubscribe();
    store.dispatch({ type: "add", by: 1 });
    expect(dropped).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("treats the same function subscribed twice as two subscriptions", () => {
    const store = counter();
    const listener = vi.fn();
    const first = store.subscribe(listener);
    store.subscribe(listener);
    first();
    store.dispatch({ type: "add", by: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("lets a listener dispatch and see the latest state", () => {
    const store = counter();
    const seen: number[] = [];
    store.subscribe(() => {
      seen.push(store.get().count);
      if (store.get().count < 3) store.dispatch({ type: "add", by: 1 });
    });
    store.dispatch({ type: "add", by: 1 });
    expect(store.get().count).toBe(3);
    expect(seen).toContain(3);
  });
});

describe("notifyListeners", () => {
  it("notifies 0, 1, and N listeners with arguments", () => {
    const empty = new Set<(value: number) => void>();
    expect(() => notifyListeners(empty, 1)).not.toThrow();

    const first = vi.fn<(value: number) => void>();
    const single = new Set([first]);
    notifyListeners(single, 42);
    expect(first).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledWith(42);

    const second = vi.fn<(value: number) => void>();
    const many = new Set([first, second]);
    notifyListeners(many, 99);
    expect(first).toHaveBeenLastCalledWith(99);
    expect(second).toHaveBeenLastCalledWith(99);
  });

  it("ignores listeners added mid-notify and skips listeners removed mid-notify", () => {
    const calls: string[] = [];
    const listeners = new Set<() => void>();
    const late = (): void => {
      calls.push("late");
    };
    const removed = (): void => {
      calls.push("removed");
    };
    const first = (): void => {
      calls.push("first");
      listeners.add(late);
      listeners.delete(removed);
    };

    listeners.add(first);
    listeners.add(removed);
    notifyListeners(listeners);
    expect(calls).toEqual(["first"]);

    const singleSet = new Set<() => void>();
    singleSet.add(() => {
      calls.push("solo");
      singleSet.add(late);
    });
    notifyListeners(singleSet);
    expect(calls).toEqual(["first", "solo"]);
  });
});

describe("notifyEach", () => {
  it("visits 0, 1, and N items safely across mid-iteration mutations", () => {
    const empty = new Set<number>();
    const visited: number[] = [];
    notifyEach(empty, (n) => visited.push(n));
    expect(visited).toEqual([]);

    notifyEach(new Set([7]), (n) => visited.push(n));
    expect(visited).toEqual([7]);

    const items = new Set([1, 2, 3]);
    notifyEach(items, (n) => {
      visited.push(n);
      if (n === 1) {
        items.delete(2);
        items.add(4);
      }
    });
    expect(visited).toEqual([7, 1, 3]);
  });
});
