import { describe, expect, it } from "vite-plus/test";
import { rectContains } from "@bevelo/runtime";
import type { Rect } from "@bevelo/runtime/geometry";
import { boardZones } from "../src/pure/plugins";
import type { ZoneCollision } from "../src/pure/plugins";
import { dragReducer, hitTest, idle, noModifiers } from "../src/pure/state";
import type { DragInput, Hit, ListZone } from "../src/pure/state";
import { layoutOf, listZone } from "./drag-fixtures";

function sizedZone(id: string, keys: readonly string[], frame: Rect): ListZone {
  return { ...listZone(id, keys, frame.x), frame, origin: { x: frame.x, y: frame.y } };
}

function zoneAt(options?: Parameters<typeof boardZones>[0]) {
  const hook = boardZones(options).zoneAt;
  if (hook === undefined) throw new Error("boardZones did not install zoneAt");
  return hook;
}

function hit(layout: ReturnType<typeof layoutOf>, x: number, previous: Hit | null = null, options?: Parameters<typeof boardZones>[0]) {
  return hitTest(layout, { x, y: 10 }, previous, 8, new Set(), zoneAt(options));
}

describe("boardZones target resolution", () => {
  const outer = sizedZone("outer", ["A"], { x: 0, y: 0, width: 100, height: 100 });
  const inner = sizedZone("inner", ["I"], { x: 10, y: 0, width: 40, height: 100 });

  it("chooses the smallest containing overlapping zone by default", () => {
    const layout = layoutOf(outer, inner);
    expect(hit(layout, 12)?.zoneId).toBe("inner");
    expect(hit(layout, 12, null, { overlap: "registration" })?.zoneId).toBe("outer");
  });

  it("lets a smaller containing zone break stickiness at once", () => {
    const layout = layoutOf(outer, inner);
    const previous: Hit = { zoneId: "outer", gap: 0, item: null };
    expect(hit(layout, 12, previous)?.zoneId).toBe("inner");
  });

  it("leaves a nested zone for its parent only past the hysteresis", () => {
    const layout = layoutOf(outer, inner);
    const previous: Hit = { zoneId: "inner", gap: 0, item: null };
    expect(hit(layout, 55, previous)?.zoneId).toBe("inner");
    expect(hit(layout, 60, previous)?.zoneId).toBe("outer");
  });

  it("keeps the previous adjacent zone through hysteresis unless sticky is off", () => {
    const left = sizedZone("left", ["A"], { x: 0, y: 0, width: 100, height: 100 });
    const right = sizedZone("right", ["B"], { x: 104, y: 0, width: 100, height: 100 });
    const layout = layoutOf(left, right);
    const previous: Hit = { zoneId: "left", gap: 0, item: null };
    expect(hit(layout, 106, previous)?.zoneId).toBe("left");
    expect(hit(layout, 120, previous)?.zoneId).toBe("right");
    expect(hit(layout, 106, previous, { sticky: false })?.zoneId).toBe("right");
  });

  it("uses nearest outside only when enabled, breaking distance ties by smaller area", () => {
    const large = sizedZone("large", ["A"], { x: 0, y: 0, width: 100, height: 100 });
    const small = sizedZone("small", ["B"], { x: 200, y: 0, width: 50, height: 100 });
    const layout = layoutOf(large, small);
    expect(hit(layout, 150)).toBeNull();
    expect(hit(layout, 150, null, { outside: "nearest" })?.zoneId).toBe("small");
  });

  it("gives a custom collision the zones, point and drag source", () => {
    const layout = layoutOf(outer, inner);
    let seenPrimary: string | undefined;
    let innerArea = 0;
    let outerContains = false;
    const collision: ZoneCollision = (zones, point, _previous, source) => {
      seenPrimary = source?.primary;
      const inner = zones.find((zone) => zone.id === "inner");
      innerArea = inner === undefined ? 0 : Math.abs(inner.frame.width * inner.frame.height);
      outerContains = zones.some((zone) => zone.id === "outer" && rectContains(zone.frame, point));
      return zones.find((zone) => zone.id === "outer");
    };
    const reduce = dragReducer({ plugins: [boardZones({ collision })] });
    const start: DragInput = {
      type: "start",
      ids: ["I"],
      primary: "I",
      input: "pointer",
      pointer: { x: 12, y: 10 },
      layout,
      modifiers: noModifiers,
    };
    const state = reduce(idle, start);
    expect(state).toMatchObject({ phase: "dragging", hit: { zoneId: "outer" } });
    expect(seenPrimary).toBe("I");
    expect(innerArea).toBe(4000);
    expect(outerContains).toBe(true);
  });
});
