import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { useInputHistory } from "../src/use-input-history";
import type { InputHistoryHandle, UseInputHistoryOptions } from "../src/use-input-history";

let root: Root | undefined;
afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

/** Mounts a component that uses the hook and records what it returned. */
function mount<T>(options: UseInputHistoryOptions<T> = {}): {
  handle: InputHistoryHandle<T>;
  renders: () => number;
  rerender: () => void;
} {
  const seen: InputHistoryHandle<T>[] = [];
  let renders = 0;
  let setTick: ((value: (value: number) => number) => void) | undefined;

  function Harness(): null {
    const [, set] = useStateTick();
    setTick = set;
    renders += 1;
    const handle = useInputHistory<T>(options);
    seen.push(handle);
    return null;
  }

  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(createElement(Harness));
  });

  const first = seen[0];
  if (first === undefined) throw new Error("the hook did not run");
  return {
    handle: first,
    renders: () => renders,
    rerender: () => {
      act(() => {
        setTick?.((value) => value + 1);
      });
    },
  };
}

/** A local `useState` so the harness can force a render without a second import. */
function useStateTick(): [number, (value: (previous: number) => number) => void] {
  const state = reactUseState(0);
  return state;
}

// Imported lazily so the harness above reads as one idea.
import { useState as reactUseState } from "react";

describe("useInputHistory", () => {
  it("recalls older values and returns to the draft", () => {
    const { handle } = mount<string>();
    act(() => {
      handle.record("first");
      handle.record("second");
    });

    let one: unknown;
    let two: unknown;
    let past: unknown;
    let backOne: unknown;
    let backTwo: unknown;
    act(() => {
      one = handle.older("typing");
      two = handle.older("second");
      past = handle.older("first");
      backOne = handle.newer("first");
      backTwo = handle.newer("second");
    });
    expect(one).toEqual({ value: "second", moved: true });
    expect(two).toEqual({ value: "first", moved: true });
    // One step past the oldest is not consumed: the field keeps the key.
    expect(past).toEqual({ value: "first", moved: false });
    // Back down: the draft the reader was typing is restored.
    expect(backOne).toEqual({ value: "second", moved: true });
    expect(backTwo).toEqual({ value: "typing", moved: true });
  });

  it("reports the position as null while the draft is shown", () => {
    const { handle } = mount<string>();
    expect(handle.position).toBeNull();
    act(() => {
      handle.record("a");
    });
    expect(handle.position).toBeNull();
    act(() => {
      handle.older("draft");
    });
    expect(handle.position).toBe(0);
    act(() => {
      handle.newer("a");
    });
    expect(handle.position).toBeNull();
  });

  it("keeps an edit made to a recalled entry", () => {
    const { handle } = mount<string>();
    act(() => {
      handle.record("original");
      handle.older("draft");
    });
    // The reader edits the recalled value and walks away from it.
    act(() => {
      handle.newer("edited");
    });
    // Coming back down to the draft and up again returns the edit, not the entry.
    let back: unknown;
    act(() => {
      back = handle.older("draft");
    });
    expect(back).toEqual({ value: "edited", moved: true });
  });

  it("collapses a consecutive repeat", () => {
    const { handle } = mount<string>();
    act(() => {
      handle.record("same");
      handle.record("same");
    });
    expect(handle.entries).toEqual(["same"]);
  });

  it("caps the list at the limit, newest kept", () => {
    const { handle } = mount<string>({ limit: 3 });
    act(() => {
      for (const value of ["a", "b", "c", "d"]) handle.record(value);
    });
    expect(handle.entries).toEqual(["b", "c", "d"]);
  });

  it("starts from the entries the host passed", () => {
    const { handle } = mount<string>({ entries: ["old", "older"] });
    expect(handle.entries).toEqual(["old", "older"]);
    let step: unknown;
    act(() => {
      step = handle.older("draft");
    });
    expect(step).toEqual({ value: "older", moved: true });
  });

  it("a replace adopts a whole list and returns to the draft", () => {
    const { handle } = mount<string>();
    act(() => {
      handle.record("a");
      handle.older("draft");
      handle.replace(["x", "y"]);
    });
    expect(handle.entries).toEqual(["x", "y"]);
    expect(handle.position).toBeNull();
  });

  it("reset forgets the position and the edits but keeps the entries", () => {
    const { handle } = mount<string>();
    act(() => {
      handle.record("a");
      handle.older("draft");
      handle.newer("edited");
    });
    act(() => {
      handle.reset();
    });
    expect(handle.entries).toEqual(["a"]);
    expect(handle.position).toBeNull();
    // The edit was forgotten with the position.
    let step: unknown;
    act(() => {
      step = handle.older("draft");
    });
    expect(step).toEqual({ value: "a", moved: true });
  });

  it("re-renders when the position changes, and not when a key is not consumed", () => {
    const { handle, renders } = mount<string>();
    act(() => {
      handle.record("a");
    });
    const afterRecord = renders();

    // Nothing to walk back to beyond the oldest: the field keeps the key, and nothing React
    // draws depends on a step that did not happen, so there is no re-render.
    const before = renders();
    act(() => {
      expect(handle.newer("a").moved).toBe(false);
    });
    expect(renders()).toBe(before);

    act(() => {
      handle.older("draft");
    });
    expect(renders()).toBeGreaterThan(afterRecord);
  });

  it("is one object across renders", () => {
    // The same rule as the virtualizer's handle: a keydown handler bound once must read the
    // current position, not the position from the render it was bound in.
    const { handle, rerender } = mount<string>();
    const before = handle;
    rerender();
    rerender();
    expect(handle).toBe(before);
  });

  it("a getter answers with the machine's current state, not a copy", () => {
    const { handle } = mount<string>();
    act(() => {
      handle.record("a");
    });
    expect(handle.entries).toEqual(["a"]);
    act(() => {
      handle.record("b");
    });
    // The same handle, read again: no new object was needed for this to be current.
    expect(handle.entries).toEqual(["a", "b"]);
  });

  it("works over objects with a custom comparison", () => {
    interface Prompt {
      readonly text: string;
      readonly attachment?: string;
    }
    const { handle } = mount<Prompt>({
      equal: (a, b) => a.text === b.text,
    });
    // The mount itself settles before any assertion touches state.
    act(() => undefined);
    act(() => {
      handle.record({ text: "hi", attachment: "a.png" });
      handle.record({ text: "hi", attachment: "b.png" });
    });
    // Same text, so the consecutive-repeat rule collapses them.
    expect(handle.entries).toHaveLength(1);

    let step: unknown;
    act(() => {
      handle.record({ text: "hello" });
      step = handle.older({ text: "" });
    });
    expect(step).toEqual({ value: { text: "hello" }, moved: true });
  });
});
