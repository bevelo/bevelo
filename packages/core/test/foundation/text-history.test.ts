import { describe, expect, it } from "vite-plus/test";
import { createInputHistory } from "../../src/foundation/text-history";

describe("createInputHistory", () => {
  it("answers an empty history without moving", () => {
    const history = createInputHistory<string>();
    expect(history.entries).toEqual([]);
    expect(history.older("draft")).toEqual({ value: "draft", moved: false });
    expect(history.newer("draft")).toEqual({ value: "draft", moved: false });
    expect(history.index).toBeNull();
  });

  it("walks back through the values and stops at the oldest", () => {
    const history = createInputHistory<string>({ limit: 10 });
    history.record("one");
    history.record("two");
    expect(history.older("draft")).toEqual({ value: "two", moved: true });
    expect(history.index).toBe(1);
    expect(history.older("two")).toEqual({ value: "one", moved: true });
    expect(history.older("one")).toEqual({ value: "one", moved: false });
  });

  it("keeps the draft at the end and restores it on the way back", () => {
    const history = createInputHistory<string>();
    history.record("one");
    history.record("two");
    expect(history.older("half typed").value).toBe("two");
    expect(history.newer("two")).toEqual({ value: "half typed", moved: true });
    expect(history.index).toBeNull();
    expect(history.newer("half typed")).toEqual({ value: "half typed", moved: false });
  });

  it("remembers an edit to a recalled entry across a round trip", () => {
    const history = createInputHistory<string>();
    history.record("one");
    history.record("two");
    expect(history.older("draft").value).toBe("two");
    expect(history.older("two edited").value).toBe("one");
    expect(history.newer("one").value).toBe("two edited");
    expect(history.newer("two edited").value).toBe("draft");
    // The edit survives another walk back down, until the entries change.
    expect(history.older("draft").value).toBe("two edited");
  });

  it("keeps the draft out of the edits, so recalling cannot overwrite it", () => {
    const history = createInputHistory<string>();
    history.record("one");
    expect(history.older("draft").value).toBe("one");
    expect(history.older("edited one").moved).toBe(false);
    expect(history.newer("edited one").value).toBe("draft");
    expect(history.newer("draft").moved).toBe(false);
  });

  it("collapses a consecutive repeat and keeps the rest", () => {
    const history = createInputHistory<string>();
    history.record("one");
    history.record("one");
    history.record("two");
    history.record("one");
    expect(history.entries).toEqual(["one", "two", "one"]);
  });

  it("keeps the newest values up to the cap", () => {
    const history = createInputHistory<string>({ limit: 2 });
    history.record("one");
    history.record("two");
    history.record("three");
    expect(history.entries).toEqual(["two", "three"]);
  });

  it("floors a cap of nothing at one value", () => {
    const history = createInputHistory<string>({ limit: 0 });
    history.record("one");
    history.record("two");
    expect(history.entries).toEqual(["two"]);
    expect(history.older("draft").value).toBe("two");
    expect(history.older("two").moved).toBe(false);
  });

  it("returns to the draft position when a value is recorded", () => {
    const history = createInputHistory<string>();
    history.record("one");
    history.record("two");
    history.older("draft");
    history.record("three");
    expect(history.index).toBeNull();
    expect(history.older("").value).toBe("three");
  });

  it("does not store a send that repeats the newest entry", () => {
    const history = createInputHistory<string>();
    history.record("one");
    history.record("two");
    history.older("draft");
    history.record("two");
    expect(history.entries).toEqual(["one", "two"]);
  });

  it("replaces a host-owned history, normalised the same way", () => {
    const history = createInputHistory<string>({ limit: 2 });
    history.record("mine");
    history.replace(["a", "a", "b", "c"]);
    expect(history.entries).toEqual(["b", "c"]);
    expect(history.older("draft").value).toBe("c");
  });

  it("forgets the position and the edits on reset, keeping the entries", () => {
    const history = createInputHistory<string>();
    history.record("one");
    history.record("two");
    history.older("draft");
    history.older("two edited");
    history.reset();
    expect(history.index).toBeNull();
    expect(history.entries).toEqual(["one", "two"]);
    expect(history.older("draft").value).toBe("two");
  });

  it("works over objects when the host says what equal means", () => {
    interface Prompt {
      readonly text: string;
      readonly images: number;
    }
    const history = createInputHistory<Prompt>({
      equal: (a, b) => a.text === b.text,
    });
    history.record({ text: "hello", images: 0 });
    history.record({ text: "hello", images: 2 });
    expect(history.entries.length).toBe(1);
    const step = history.older({ text: "", images: 0 });
    expect(step.value).toEqual({ text: "hello", images: 0 });
  });

  it("never reads a length, a clock or an element", () => {
    const history = createInputHistory<number>();
    history.record(1);
    history.record(2);
    expect(history.older(0).value).toBe(2);
    expect(history.newer(2).value).toBe(0);
  });
});
