import { describe, expect, it } from "vite-plus/test";
import { createUndoStack } from "../src/foundation/undo";

/** A clock the test winds by hand. */
function clock(start = 0): { now: () => number; tick: (ms: number) => void } {
  let t = start;
  return {
    now: () => t,
    tick: (ms: number) => {
      t += ms;
    },
  };
}

describe("createUndoStack", () => {
  it("walks back and forth through recorded states", () => {
    const stack = createUndoStack<string>();
    expect(stack.canUndo()).toBe(false);
    expect(stack.undo()).toBeUndefined();

    stack.record("a");
    stack.record("b");
    stack.record("c");
    expect(stack.canUndo()).toBe(true);
    expect(stack.undo()).toBe("b");
    expect(stack.canRedo()).toBe(true);
    expect(stack.undo()).toBe("a");
    expect(stack.undo()).toBeUndefined();
    expect(stack.canUndo()).toBe(false);

    expect(stack.redo()).toBe("b");
    expect(stack.redo()).toBe("c");
    expect(stack.redo()).toBeUndefined();
    expect(stack.canRedo()).toBe(false);
  });

  it("a record after undo discards the redo tail", () => {
    const stack = createUndoStack<number>();
    stack.record(1);
    stack.record(2);
    stack.record(3);
    stack.undo();
    stack.record(9);
    expect(stack.redo()).toBeUndefined();
    // The restored "2" is a real frame again: undoing the new edit lands on it.
    expect(stack.undo()).toBe(2);
    expect(stack.undo()).toBe(1);
    expect(stack.undo()).toBeUndefined();
  });

  it("same-group records inside the window merge into one undo step", () => {
    const { now, tick } = clock();
    const stack = createUndoStack<string>({ now, groupWindow: 500 });
    stack.record("");
    stack.record("h", "typing");
    tick(100);
    stack.record("he", "typing");
    tick(100);
    stack.record("hel", "typing");
    tick(600);
    stack.record("hello", "typing");

    // The 600ms gap broke the group: one undo reaches "hel", the next "".
    expect(stack.undo()).toBe("hel");
    expect(stack.undo()).toBe("");
    expect(stack.undo()).toBeUndefined();
  });

  it("the window extends with each record, so continuous typing stays grouped", () => {
    const { now, tick } = clock();
    const stack = createUndoStack<string>({ now, groupWindow: 500 });
    stack.record("");
    stack.record("a", "typing");
    tick(400);
    stack.record("ab", "typing");
    tick(400);
    stack.record("abc", "typing");
    tick(400);
    stack.record("abcd", "typing");
    // Each record sat within 500ms of the previous, so the whole run is one
    // frame: a single undo returns to the empty string.
    expect(stack.undo()).toBe("");
    expect(stack.undo()).toBeUndefined();
  });

  it("different groups and ungrouped records never merge", () => {
    const { now } = clock();
    const stack = createUndoStack<string>({ now, groupWindow: 60_000 });
    stack.record("base");
    stack.record("x", "a");
    stack.record("y", "b");
    stack.record("z");
    expect(stack.undo()).toBe("y");
    expect(stack.undo()).toBe("x");
    expect(stack.undo()).toBe("base");
  });

  it("drops the oldest frames beyond the limit", () => {
    const stack = createUndoStack<number>({ limit: 3 });
    for (let i = 0; i < 6; i += 1) {
      stack.record(i);
    }
    // Frames 0-2 were dropped: the oldest restorable state is 3.
    expect(stack.undo()).toBe(4);
    expect(stack.undo()).toBe(3);
    expect(stack.undo()).toBeUndefined();
  });

  it("clear empties the history and canUndo/canRedo follow", () => {
    const stack = createUndoStack<number>();
    stack.record(1);
    stack.record(2);
    stack.clear();
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(false);
    expect(stack.undo()).toBeUndefined();
    stack.record(5);
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(false);
  });
});
