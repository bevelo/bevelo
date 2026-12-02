// Equal order keys: two replicas that append at once both take `orderAfter` of the same last key.
// Every replica has to paint and hit-test the tied elements in the same order, whatever order
// they arrived in.

import { describe, expect, it } from "vite-plus/test";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { compareOrder, orderAfter } from "../src/order";

const box = { x: 0, y: 0, width: 10, height: 10 };

describe("canvas: equal order keys", () => {
  it("two peers appending after the same key get the same key", () => {
    expect(orderAfter("V")).toBe(orderAfter("V"));
  });

  it("compareOrder breaks a tie by id", () => {
    expect(compareOrder({ id: "a", order: "W" }, { id: "b", order: "W" })).toBeLessThan(0);
    expect(compareOrder({ id: "b", order: "W" }, { id: "a", order: "W" })).toBeGreaterThan(0);
    expect(compareOrder({ id: "z", order: "V" }, { id: "a", order: "W" })).toBeLessThan(0);
  });

  it("replicas that received tied elements in opposite orders list them the same way", () => {
    const a: MemoryElement = { id: "peer-a", order: orderAfter("V"), bounds: box };
    const b: MemoryElement = { id: "peer-b", order: orderAfter("V"), bounds: box };
    const one = memoryDocument<MemoryElement>({ elements: [a, b] });
    const two = memoryDocument<MemoryElement>({ elements: [b, a] });
    const ids = (doc: typeof one): string[] => doc.list(box).map((element) => element.id);
    expect(ids(one)).toEqual(["peer-a", "peer-b"]);
    expect(ids(two)).toEqual(ids(one));
    expect(two.ids()).toEqual(one.ids());
  });
});
